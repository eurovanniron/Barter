'use strict';

const { getDb } = require('../db/connection');
const { HttpError, sendJson, readJsonBody } = require('../utils/http');
const { cleanString, normalizeSkillList, parsePositiveInt, safeJsonParse } = require('../utils/validate');
const { createNotification } = require('../utils/users');
const events = require('../utils/events');

async function hydrateTeams(db, teamRows, authUserId) {
  const meId = authUserId ? Number(authUserId) : null;
  const meRow = meId ? await db.get('SELECT teach_skills FROM users WHERE id = ?', [meId]) : null;
  const mySkills = meRow ? safeJsonParse(meRow.teach_skills, []).map((s) => s.toLowerCase()) : [];

  return Promise.all(
    teamRows.map(async (t) => {
      const memberRows = await db.all(
        `SELECT tm.role, tm.joined_at, u.id, u.full_name, u.university, u.avatar_url, u.avatar_color
         FROM team_members tm
         JOIN users u ON u.id = tm.user_id
         WHERE tm.team_id = ?
         ORDER BY tm.joined_at ASC`,
        [t.id]
      );
      const members = memberRows.map((m) => ({
        id: Number(m.id),
        fullName: m.full_name,
        university: m.university || '',
        avatarUrl: m.avatar_url || '',
        avatarColor: m.avatar_color || '#ea580c',
        role: m.role,
        joinedAt: m.joined_at,
      }));

      const isLeader = meId !== null && Number(t.created_by) === meId;
      const isMember = meId !== null && members.some((m) => m.id === meId);

      const myApp = meId
        ? await db.get('SELECT id, status, skill_role, pitch FROM team_applications WHERE team_id = ? AND user_id = ?', [
            t.id,
            meId,
          ])
        : null;

      let applications = [];
      if (isLeader) {
        const appRows = await db.all(
          `SELECT a.*, u.full_name, u.university, u.avatar_url, u.avatar_color, u.teach_skills
           FROM team_applications a
           JOIN users u ON u.id = a.user_id
           WHERE a.team_id = ? AND a.status = 'pending'
           ORDER BY a.created_at DESC`,
          [t.id]
        );
        applications = appRows.map((a) => ({
          id: Number(a.id),
          userId: Number(a.user_id),
          fullName: a.full_name,
          university: a.university || '',
          avatarUrl: a.avatar_url || '',
          avatarColor: a.avatar_color || '#ea580c',
          teachSkills: safeJsonParse(a.teach_skills, []),
          skillRole: a.skill_role,
          pitch: a.pitch,
          status: a.status,
          createdAt: a.created_at,
        }));
      }

      const skillsNeeded = safeJsonParse(t.skills_needed, []);
      const matchingSkills = skillsNeeded.filter((need) => {
        const n = need.toLowerCase();
        return mySkills.some((ms) => ms === n || ms.includes(n) || n.includes(ms));
      });

      return {
        id: Number(t.id),
        name: t.name,
        type: t.type,
        competitionId: t.competition_id ? Number(t.competition_id) : null,
        competitionName: t.competition_name || '',
        description: t.description,
        skillsNeeded,
        matchingSkills,
        maxSize: Number(t.max_size),
        memberCount: members.length,
        deadline: t.deadline || '',
        university: t.university || 'Any University',
        requirePortfolio: Boolean(t.require_portfolio),
        isPublic: Boolean(t.is_public),
        status: t.status,
        createdBy: Number(t.created_by),
        creatorName: t.creator_name || '',
        createdAt: t.created_at,
        members,
        isLeader,
        isMember,
        myApplication: myApp
          ? { id: Number(myApp.id), status: myApp.status, skillRole: myApp.skill_role, pitch: myApp.pitch }
          : null,
        applications,
      };
    })
  );
}

async function handleListTeams(req, res, url) {
  const db = getDb();
  const type = (url.searchParams.get('type') || '').trim();
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const mine = url.searchParams.get('mine') === 'true';
  const competitionId = parsePositiveInt(url.searchParams.get('competitionId'));

  let sql = `
    SELECT t.*, u.full_name AS creator_name
    FROM teams t
    JOIN users u ON u.id = t.created_by
    WHERE 1=1
  `;
  const params = [];

  if (mine && req.authUserId) {
    sql += ` AND (t.created_by = ? OR EXISTS (SELECT 1 FROM team_members tm WHERE tm.team_id = t.id AND tm.user_id = ?))`;
    params.push(req.authUserId, req.authUserId);
  } else {
    sql += ' AND t.is_public = 1';
  }

  if (type && ['hackathon', 'startup', 'competition', 'project'].includes(type)) {
    sql += ' AND t.type = ?';
    params.push(type);
  }
  if (competitionId) {
    sql += ' AND t.competition_id = ?';
    params.push(competitionId);
  }

  sql += ' ORDER BY t.created_at DESC, t.id DESC';
  const rows = await db.all(sql, params);
  let teams = await hydrateTeams(db, rows, req.authUserId);

  if (q) {
    teams = teams.filter((t) => {
      const hay = [t.name, t.competitionName, t.description, t.university, ...t.skillsNeeded]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  sendJson(res, 200, { teams });
}

async function handleCreateTeam(req, res) {
  const body = await readJsonBody(req);
  const name = cleanString(body.name, 80);
  const type = ['hackathon', 'startup', 'competition', 'project'].includes(body.type)
    ? body.type
    : 'hackathon';
  const competitionId = parsePositiveInt(body.competitionId);
  let competitionName = cleanString(body.competitionName, 120);
  const description = cleanString(body.description, 800);
  const skillsNeeded = normalizeSkillList(body.skillsNeeded, 12);
  const maxSize = Math.min(12, Math.max(2, parseInt(body.maxSize, 10) || 4));
  const deadline = cleanString(body.deadline, 20);
  const university = cleanString(body.university, 80) || 'Any University';
  const requirePortfolio = body.requirePortfolio ? 1 : 0;
  const isPublic = body.isPublic === false ? 0 : 1;

  if (name.length < 2) throw new HttpError(400, 'Team name must be at least 2 characters.');
  if (description.length < 10) throw new HttpError(400, 'Please write a short description (at least 10 characters).');

  const db = getDb();
  if (competitionId && !competitionName) {
    const comp = await db.get('SELECT title FROM competitions WHERE id = ?', [competitionId]);
    if (comp) competitionName = comp.title;
  }

  const teamId = await db.transaction(async (tx) => {
    const info = await tx.run(
      `INSERT INTO teams (
        name, type, competition_id, competition_name, description, skills_needed,
        max_size, deadline, university, require_portfolio, is_public, status, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      [
        name,
        type,
        competitionId || null,
        competitionName,
        description,
        JSON.stringify(skillsNeeded),
        maxSize,
        deadline,
        university,
        requirePortfolio,
        isPublic,
        req.authUserId,
      ]
    );
    const id = Number(info.lastInsertRowid);
    await tx.run('INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)', [
      id,
      req.authUserId,
      'Leader',
    ]);
    return id;
  });

  const row = await db.get(
    `SELECT t.*, u.full_name AS creator_name
     FROM teams t JOIN users u ON u.id = t.created_by
     WHERE t.id = ?`,
    [teamId]
  );

  sendJson(res, 201, {
    team: (await hydrateTeams(db, [row], req.authUserId))[0],
    message: 'Team created and published!',
  });
}

async function handleApplyTeam(req, res, teamIdParam) {
  const teamId = parsePositiveInt(teamIdParam);
  if (!teamId) throw new HttpError(400, 'Invalid team ID.');
  const body = await readJsonBody(req);
  const skillRole = cleanString(body.skillRole, 60) || 'Contributor';
  const pitch = cleanString(body.pitch, 500);

  const db = getDb();
  const team = await db.get('SELECT * FROM teams WHERE id = ?', [teamId]);
  if (!team) throw new HttpError(404, 'Team not found.');
  if (team.status !== 'open') throw new HttpError(400, 'This team is no longer accepting applications.');

  const alreadyMember = await db.get('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?', [
    teamId,
    req.authUserId,
  ]);
  if (alreadyMember) throw new HttpError(409, 'You are already a member of this team.');

  const memberCount = Number(
    (await db.get('SELECT COUNT(*) AS cnt FROM team_members WHERE team_id = ?', [teamId]))?.cnt || 0
  );
  if (memberCount >= Number(team.max_size)) {
    throw new HttpError(400, 'This team is already full.');
  }

  const existing = await db.get('SELECT id, status FROM team_applications WHERE team_id = ? AND user_id = ?', [
    teamId,
    req.authUserId,
  ]);
  if (existing && existing.status === 'pending') {
    throw new HttpError(409, 'You already have a pending application for this team.');
  }

  if (existing) {
    await db.run(
      "UPDATE team_applications SET skill_role = ?, pitch = ?, status = 'pending', created_at = datetime('now') WHERE id = ?",
      [skillRole, pitch, existing.id]
    );
  } else {
    await db.run(
      `INSERT INTO team_applications (team_id, user_id, skill_role, pitch, status)
       VALUES (?, ?, ?, ?, 'pending')`,
      [teamId, req.authUserId, skillRole, pitch]
    );
  }

  const applicant = await db.get('SELECT full_name FROM users WHERE id = ?', [req.authUserId]);
  await createNotification(db, {
    userId: Number(team.created_by),
    type: 'team',
    title: `New Application — ${team.name}`,
    body: `${applicant.full_name} applied for ${skillRole}.`,
    link: '/teams',
  });
  events.emit(Number(team.created_by), 'team:updated', { teamId });

  sendJson(res, 201, { ok: true, message: `Application sent to ${team.name}!` });
}

async function handleReviewApplication(req, res, teamIdParam, appIdParam) {
  const teamId = parsePositiveInt(teamIdParam);
  const appId = parsePositiveInt(appIdParam);
  if (!teamId || !appId) throw new HttpError(400, 'Invalid ID.');

  const body = await readJsonBody(req);
  const decision = body.decision === 'approve' ? 'approved' : body.decision === 'reject' ? 'rejected' : null;
  if (!decision) throw new HttpError(400, 'Decision must be "approve" or "reject".');

  const db = getDb();
  const team = await db.get('SELECT * FROM teams WHERE id = ?', [teamId]);
  if (!team) throw new HttpError(404, 'Team not found.');
  if (Number(team.created_by) !== Number(req.authUserId)) {
    throw new HttpError(403, 'Only the team leader can review applications.');
  }

  const app = await db.get('SELECT * FROM team_applications WHERE id = ? AND team_id = ?', [appId, teamId]);
  if (!app) throw new HttpError(404, 'Application not found.');
  if (app.status !== 'pending') throw new HttpError(400, 'This application was already processed.');

  await db.transaction(async (tx) => {
    if (decision === 'approved') {
      const count = Number(
        (await tx.get('SELECT COUNT(*) AS cnt FROM team_members WHERE team_id = ?', [teamId]))?.cnt || 0
      );
      if (count >= Number(team.max_size)) {
        throw new HttpError(400, 'Team has already reached maximum size.');
      }
      await tx.run('INSERT OR IGNORE INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)', [
        teamId,
        app.user_id,
        app.skill_role || 'Member',
      ]);
      if (count + 1 >= Number(team.max_size)) {
        await tx.run("UPDATE teams SET status = 'full' WHERE id = ?", [teamId]);
      }
    }
    await tx.run('UPDATE team_applications SET status = ? WHERE id = ?', [decision, appId]);
  });

  await createNotification(db, {
    userId: Number(app.user_id),
    type: 'team',
    title: decision === 'approved' ? `Welcome to ${team.name}!` : `Application Update — ${team.name}`,
    body:
      decision === 'approved'
        ? `Your application for ${app.skill_role || 'Member'} was approved!`
        : `Your application to ${team.name} was not selected this time.`,
    link: '/teams',
  });
  events.emit(Number(app.user_id), 'team:updated', { teamId });

  sendJson(res, 200, { ok: true, decision });
}

async function handleLeaveTeam(req, res, teamIdParam) {
  const teamId = parsePositiveInt(teamIdParam);
  if (!teamId) throw new HttpError(400, 'Invalid team ID.');

  const db = getDb();
  const team = await db.get('SELECT * FROM teams WHERE id = ?', [teamId]);
  if (!team) throw new HttpError(404, 'Team not found.');
  if (Number(team.created_by) === Number(req.authUserId)) {
    throw new HttpError(400, 'Team leaders cannot leave; delete or close the team instead.');
  }

  await db.run('DELETE FROM team_members WHERE team_id = ? AND user_id = ?', [teamId, req.authUserId]);
  if (team.status === 'full') {
    await db.run("UPDATE teams SET status = 'open' WHERE id = ?", [teamId]);
  }
  sendJson(res, 200, { ok: true, message: `You left ${team.name}.` });
}

async function handleUpdateTeamStatus(req, res, teamIdParam) {
  const teamId = parsePositiveInt(teamIdParam);
  if (!teamId) throw new HttpError(400, 'Invalid team ID.');
  const body = await readJsonBody(req);
  const status = ['open', 'closed'].includes(body.status) ? body.status : null;
  if (!status) throw new HttpError(400, 'Status must be "open" or "closed".');

  const db = getDb();
  const team = await db.get('SELECT * FROM teams WHERE id = ?', [teamId]);
  if (!team) throw new HttpError(404, 'Team not found.');
  if (Number(team.created_by) !== Number(req.authUserId)) {
    throw new HttpError(403, 'Only the team leader can change team status.');
  }

  if (status === 'open') {
    const count = Number(
      (await db.get('SELECT COUNT(*) AS cnt FROM team_members WHERE team_id = ?', [teamId]))?.cnt || 0
    );
    if (count >= Number(team.max_size)) {
      throw new HttpError(400, 'Team is already at maximum capacity.');
    }
  }

  await db.run('UPDATE teams SET status = ? WHERE id = ?', [status, teamId]);
  sendJson(res, 200, { ok: true, status });
}

async function handleDeleteTeam(req, res, teamIdParam) {
  const teamId = parsePositiveInt(teamIdParam);
  if (!teamId) throw new HttpError(400, 'Invalid team ID.');
  const db = getDb();
  const team = await db.get('SELECT * FROM teams WHERE id = ?', [teamId]);
  if (!team) throw new HttpError(404, 'Team not found.');
  if (Number(team.created_by) !== Number(req.authUserId)) {
    throw new HttpError(403, 'Only the team creator can delete this team.');
  }
  await db.run('DELETE FROM teams WHERE id = ?', [teamId]);
  sendJson(res, 200, { ok: true, message: 'Team deleted.' });
}

module.exports = {
  handleListTeams,
  handleCreateTeam,
  handleApplyTeam,
  handleReviewApplication,
  handleLeaveTeam,
  handleUpdateTeamStatus,
  handleDeleteTeam,
};
