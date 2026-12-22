'use strict';

const { getDb } = require('../db/connection');
const { HttpError, sendJson, readJsonBody } = require('../utils/http');
const { cleanString, normalizeSkillList, parsePositiveInt } = require('../utils/validate');
const { serializeUser, computeSkillMatch } = require('../utils/users');

async function handlePublicStats(req, res) {
  const db = getDb();
  const [usersRow, swapsRow, teamsRow, compsRow, featuredRows, allUsers] = await Promise.all([
    db.get('SELECT COUNT(*) AS cnt FROM users'),
    db.get("SELECT COUNT(*) AS cnt FROM barter_requests WHERE status IN ('accepted', 'completed')"),
    db.get('SELECT COUNT(*) AS cnt FROM teams WHERE is_public = 1'),
    db.get('SELECT COUNT(*) AS cnt FROM competitions'),
    db.all('SELECT * FROM users ORDER BY id ASC LIMIT 8'),
    db.all('SELECT teach_skills, learn_skills FROM users'),
  ]);

  const featuredPeers = await Promise.all(featuredRows.map((row) => serializeUser(db, row)));

  const skillSet = new Set();
  const teachCounts = new Map();
  for (const row of allUsers) {
    for (const s of JSON.parse(row.teach_skills || '[]')) {
      skillSet.add(s.toLowerCase());
      teachCounts.set(s, (teachCounts.get(s) || 0) + 1);
    }
    for (const s of JSON.parse(row.learn_skills || '[]')) {
      skillSet.add(s.toLowerCase());
    }
  }
  const popularSkills = [...teachCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name]) => name);

  sendJson(res, 200, {
    stats: {
      students: Number(usersRow?.cnt || 0),
      skillsListed: skillSet.size,
      activeSwaps: Number(swapsRow?.cnt || 0),
      openTeams: Number(teamsRow?.cnt || 0),
      competitions: Number(compsRow?.cnt || 0),
    },
    featuredPeers,
    popularSkills,
  });
}

async function handleCampusPulse(req, res) {
  const db = getDb();
  const [allUsers, recentBarters, recentTeams, nextCompUpcoming, totalUsersRow, openTeamsRow] = await Promise.all([
    db.all('SELECT teach_skills, learn_skills FROM users'),
    db.all(`
      SELECT b.id, b.offered_skill, b.requested_skill, b.status, b.updated_at,
        u1.full_name AS req_name, u1.university AS req_uni,
        u2.full_name AS rec_name
      FROM barter_requests b
      JOIN users u1 ON u1.id = b.requester_id
      JOIN users u2 ON u2.id = b.recipient_id
      WHERE b.status IN ('accepted', 'completed', 'pending')
      ORDER BY b.updated_at DESC
      LIMIT 4
    `),
    db.all(`
      SELECT t.id, t.name, t.type, t.competition_name, t.created_at, u.full_name AS leader_name
      FROM teams t
      JOIN users u ON u.id = t.created_by
      WHERE t.is_public = 1
      ORDER BY t.created_at DESC
      LIMIT 3
    `),
    db.get(`
      SELECT id, title, category, deadline, prize, location
      FROM competitions
      WHERE deadline >= date('now')
      ORDER BY deadline ASC
      LIMIT 1
    `),
    db.get('SELECT COUNT(*) AS cnt FROM users'),
    db.get("SELECT COUNT(*) AS cnt FROM teams WHERE status = 'open' AND is_public = 1"),
  ]);

  const nextCompetition =
    nextCompUpcoming ||
    (await db.get('SELECT id, title, category, deadline, prize, location FROM competitions ORDER BY id DESC LIMIT 1'));

  const skillScores = new Map();
  for (const r of allUsers) {
    for (const s of JSON.parse(r.teach_skills || '[]')) {
      skillScores.set(s, (skillScores.get(s) || 0) + 1);
    }
    for (const s of JSON.parse(r.learn_skills || '[]')) {
      skillScores.set(s, (skillScores.get(s) || 0) + 1.2);
    }
  }
  const trendingSkills = [...skillScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, weight]) => ({ name, count: Math.round(weight) }));

  const feed = [
    ...recentBarters.map((b) => ({
      kind: 'barter',
      title: `${b.req_name.split(' ')[0]} & ${b.rec_name.split(' ')[0]}`,
      text:
        b.offered_skill === 'Barter Credits'
          ? `Swapping credits for ${b.requested_skill}`
          : `${b.offered_skill} ↔ ${b.requested_skill}`,
      tag: b.status,
      link: '/barters',
      createdAt: b.updated_at,
    })),
    ...recentTeams.map((t) => ({
      kind: 'team',
      title: t.name,
      text: `Recruiting for ${t.competition_name || t.type}`,
      tag: t.type,
      link: '/teams',
      createdAt: t.created_at,
    })),
  ]
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 5);

  sendJson(res, 200, {
    trendingSkills,
    feed,
    nextCompetition: nextCompetition
      ? {
          id: Number(nextCompetition.id),
          title: nextCompetition.title,
          category: nextCompetition.category,
          deadline: nextCompetition.deadline,
          prize: nextCompetition.prize,
          location: nextCompetition.location,
        }
      : null,
    summary: {
      totalMembers: Number(totalUsersRow?.cnt || 0),
      totalOpenTeams: Number(openTeamsRow?.cnt || 0),
    },
  });
}

async function handleGetMatches(req, res, url) {
  const db = getDb();
  const meRow = await db.get('SELECT * FROM users WHERE id = ?', [req.authUserId]);
  if (!meRow) throw new HttpError(401, 'User not found.');
  const me = await serializeUser(db, meRow, { includeEmail: true });

  const search = (url.searchParams.get('q') || '').trim().toLowerCase();
  const skillFilter = (url.searchParams.get('skill') || '').trim().toLowerCase();
  const universityFilter = (url.searchParams.get('university') || '').trim().toLowerCase();
  const mutualOnly = url.searchParams.get('mutual') === 'true';

  const others = await db.all('SELECT * FROM users WHERE id != ? ORDER BY id ASC', [req.authUserId]);

  let results = await Promise.all(
    others.map(async (row) => {
      const user = await serializeUser(db, row);
      const match = computeSkillMatch(me, user);
      return { ...user, match };
    })
  );

  if (search) {
    results = results.filter((u) => {
      const hay = [u.fullName, u.university, u.department, u.bio, ...u.teachSkills, ...u.learnSkills]
        .join(' ')
        .toLowerCase();
      return hay.includes(search);
    });
  }
  if (skillFilter) {
    results = results.filter((u) => u.teachSkills.some((s) => s.toLowerCase().includes(skillFilter)));
  }
  if (universityFilter) {
    results = results.filter((u) => u.university.toLowerCase().includes(universityFilter));
  }
  if (mutualOnly) {
    results = results.filter((u) => u.match.isMutual);
  }

  results.sort((a, b) => {
    if (b.match.isMutual !== a.match.isMutual) return Number(b.match.isMutual) - Number(a.match.isMutual);
    return b.match.score - a.match.score;
  });

  const universities = [...new Set(others.map((r) => r.university).filter(Boolean))].sort();
  const skillCounts = new Map();
  for (const r of others) {
    for (const s of JSON.parse(r.teach_skills || '[]')) {
      skillCounts.set(s, (skillCounts.get(s) || 0) + 1);
    }
  }
  const topSkills = [...skillCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([name]) => name);

  sendJson(res, 200, {
    peers: results,
    filters: { universities, topSkills },
  });
}

async function handleGetUserProfile(req, res, userIdParam) {
  const userId = parsePositiveInt(userIdParam);
  if (!userId) throw new HttpError(400, 'Invalid user ID.');
  const db = getDb();
  const row = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!row) throw new HttpError(404, 'User not found.');

  const isSelf = Number(userId) === Number(req.authUserId);
  const [user, reviewRows] = await Promise.all([
    serializeUser(db, row, { includeEmail: isSelf }),
    db.all(
      `SELECT r.*, u.full_name AS reviewer_name, u.avatar_url AS reviewer_avatar, u.avatar_color AS reviewer_color, u.university AS reviewer_university
       FROM reviews r
       JOIN users u ON u.id = r.reviewer_id
       WHERE r.reviewee_id = ?
       ORDER BY r.created_at DESC
       LIMIT 20`,
      [userId]
    ),
  ]);

  const reviews = reviewRows.map((r) => ({
    id: Number(r.id),
    barterId: r.barter_id ? Number(r.barter_id) : null,
    rating: Number(r.rating),
    skillTag: r.skill_tag,
    comment: r.comment,
    createdAt: r.created_at,
    reviewer: {
      id: Number(r.reviewer_id),
      fullName: r.reviewer_name,
      avatarUrl: r.reviewer_avatar || '',
      avatarColor: r.reviewer_color || '#ea580c',
      university: r.reviewer_university || '',
    },
  }));

  let match = null;
  if (!isSelf && req.authUserId) {
    const meRow = await db.get('SELECT * FROM users WHERE id = ?', [req.authUserId]);
    if (meRow) {
      match = computeSkillMatch(await serializeUser(db, meRow), user);
    }
  }

  let ledger = [];
  if (isSelf) {
    const txRows = await db.all(
      `SELECT id, barter_id, amount, reason, created_at
       FROM credit_transactions
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 30`,
      [userId]
    );
    ledger = txRows.map((tx) => ({
      id: Number(tx.id),
      barterId: tx.barter_id ? Number(tx.barter_id) : null,
      amount: Number(tx.amount),
      reason: tx.reason,
      createdAt: tx.created_at,
    }));
  }

  sendJson(res, 200, { user, match, reviews, ledger });
}

async function handleUpdateProfile(req, res) {
  const body = await readJsonBody(req, 3 * 1024 * 1024);
  const db = getDb();
  const current = await db.get('SELECT * FROM users WHERE id = ?', [req.authUserId]);
  if (!current) throw new HttpError(404, 'User not found.');

  const fullName = body.fullName !== undefined ? cleanString(body.fullName, 80) : current.full_name;
  if (fullName.length < 2) throw new HttpError(400, 'Full name must be at least 2 characters.');

  const university = body.university !== undefined ? cleanString(body.university, 100) : current.university;
  const department = body.department !== undefined ? cleanString(body.department, 80) : current.department;
  const bio = body.bio !== undefined ? cleanString(body.bio, 600) : current.bio;
  const availability = body.availability !== undefined ? cleanString(body.availability, 120) : current.availability;
  const teachSkills = body.teachSkills !== undefined ? normalizeSkillList(body.teachSkills) : JSON.parse(current.teach_skills || '[]');
  const learnSkills = body.learnSkills !== undefined ? normalizeSkillList(body.learnSkills) : JSON.parse(current.learn_skills || '[]');

  let avatarColor = current.avatar_color;
  if (typeof body.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.avatarColor.trim())) {
    avatarColor = body.avatarColor.trim();
  }

  let avatarUrl = current.avatar_url;
  if (typeof body.avatarUrl === 'string') {
    const trimmed = body.avatarUrl.trim();
    if (trimmed === '' || trimmed.startsWith('/assets/')) {
      avatarUrl = trimmed;
    } else if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
      if (trimmed.length > 1_500_000) {
        throw new HttpError(400, 'Avatar image is too large (max ~1MB).');
      }
      avatarUrl = trimmed;
    } else {
      throw new HttpError(400, 'Invalid avatar format.');
    }
  }

  await db.run(
    `UPDATE users
     SET full_name = ?, university = ?, department = ?, bio = ?, availability = ?,
         avatar_url = ?, avatar_color = ?, teach_skills = ?, learn_skills = ?
     WHERE id = ?`,
    [
      fullName,
      university,
      department,
      bio,
      availability,
      avatarUrl,
      avatarColor,
      JSON.stringify(teachSkills),
      JSON.stringify(learnSkills),
      req.authUserId,
    ]
  );

  const updated = await db.get('SELECT * FROM users WHERE id = ?', [req.authUserId]);
  sendJson(res, 200, {
    user: await serializeUser(db, updated, { includeEmail: true }),
    message: 'Profile updated successfully.',
  });
}

module.exports = {
  handlePublicStats,
  handleCampusPulse,
  handleGetMatches,
  handleGetUserProfile,
  handleUpdateProfile,
};
