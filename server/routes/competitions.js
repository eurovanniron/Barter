'use strict';

const { getDb } = require('../db/connection');
const { HttpError, sendJson, readJsonBody } = require('../utils/http');
const { cleanString, normalizeSkillList, parsePositiveInt, safeJsonParse } = require('../utils/validate');

async function handleListCompetitions(req, res, url) {
  const db = getDb();
  const category = (url.searchParams.get('category') || '').trim();
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const bookmarkedOnly = url.searchParams.get('bookmarked') === 'true';

  let sql = `
    SELECT c.*,
      u.full_name AS creator_name,
      (SELECT COUNT(*) FROM teams t WHERE t.competition_id = c.id AND t.is_public = 1) AS team_count,
      (SELECT COUNT(*) FROM competition_bookmarks b WHERE b.competition_id = c.id) AS bookmark_count
    FROM competitions c
    LEFT JOIN users u ON u.id = c.created_by
    WHERE 1=1
  `;
  const params = [];

  if (category && ['hackathon', 'startup', 'competition', 'design', 'coding'].includes(category)) {
    sql += ' AND c.category = ?';
    params.push(category);
  }
  sql += ' ORDER BY c.deadline ASC, c.id DESC';

  const [rows, bookmarkRows] = await Promise.all([
    db.all(sql, params),
    req.authUserId
      ? db.all('SELECT competition_id FROM competition_bookmarks WHERE user_id = ?', [req.authUserId])
      : Promise.resolve([]),
  ]);
  const myBookmarks = new Set(bookmarkRows.map((r) => Number(r.competition_id)));

  let competitions = rows.map((r) => ({
    id: Number(r.id),
    title: r.title,
    organizer: r.organizer,
    category: r.category,
    description: r.description,
    prize: r.prize,
    location: r.location,
    deadline: r.deadline,
    eventDate: r.event_date,
    maxTeamSize: Number(r.max_team_size),
    tags: safeJsonParse(r.tags, []),
    externalUrl: r.external_url || '',
    creatorName: r.creator_name || 'Barter Community',
    teamCount: Number(r.team_count || 0),
    bookmarkCount: Number(r.bookmark_count || 0),
    isBookmarked: myBookmarks.has(Number(r.id)),
    isCreator: req.authUserId ? Number(r.created_by) === Number(req.authUserId) : false,
    createdAt: r.created_at,
  }));

  if (bookmarkedOnly) {
    competitions = competitions.filter((c) => c.isBookmarked);
  }
  if (q) {
    competitions = competitions.filter((c) => {
      const hay = [c.title, c.organizer, c.description, c.location, ...c.tags].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  sendJson(res, 200, { competitions });
}

async function handleCreateCompetition(req, res) {
  const body = await readJsonBody(req);
  const title = cleanString(body.title, 120);
  const organizer = cleanString(body.organizer, 100);
  const category = ['hackathon', 'startup', 'competition', 'design', 'coding'].includes(body.category)
    ? body.category
    : 'hackathon';
  const description = cleanString(body.description, 1000);
  const prize = cleanString(body.prize, 100) || 'Certificates & Recognition';
  const location = cleanString(body.location, 100) || 'Online';
  const deadline = cleanString(body.deadline, 20);
  const eventDate = cleanString(body.eventDate, 20);
  const maxTeamSize = Math.min(10, Math.max(1, parseInt(body.maxTeamSize, 10) || 4));
  const tags = normalizeSkillList(body.tags, 10);
  let externalUrl = cleanString(body.externalUrl, 250);
  if (externalUrl && !/^https?:\/\//i.test(externalUrl)) {
    externalUrl = `https://${externalUrl}`;
  }

  if (title.length < 3) throw new HttpError(400, 'Competition title must be at least 3 characters.');
  if (description.length < 10) throw new HttpError(400, 'Please add a description (at least 10 characters).');
  if (!deadline) throw new HttpError(400, 'Registration deadline is required.');

  const db = getDb();
  const info = await db.run(
    `INSERT INTO competitions (
      title, organizer, category, description, prize, location, deadline,
      event_date, max_team_size, tags, external_url, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      title,
      organizer,
      category,
      description,
      prize,
      location,
      deadline,
      eventDate,
      maxTeamSize,
      JSON.stringify(tags),
      externalUrl,
      req.authUserId,
    ]
  );

  sendJson(res, 201, {
    id: Number(info.lastInsertRowid),
    message: 'Competition posted to hub!',
  });
}

async function handleToggleBookmark(req, res, compIdParam) {
  const compId = parsePositiveInt(compIdParam);
  if (!compId) throw new HttpError(400, 'Invalid competition ID.');
  const db = getDb();
  const comp = await db.get('SELECT id FROM competitions WHERE id = ?', [compId]);
  if (!comp) throw new HttpError(404, 'Competition not found.');

  const existing = await db.get('SELECT 1 FROM competition_bookmarks WHERE user_id = ? AND competition_id = ?', [
    req.authUserId,
    compId,
  ]);
  if (existing) {
    await db.run('DELETE FROM competition_bookmarks WHERE user_id = ? AND competition_id = ?', [
      req.authUserId,
      compId,
    ]);
    sendJson(res, 200, { bookmarked: false });
  } else {
    await db.run('INSERT INTO competition_bookmarks (user_id, competition_id) VALUES (?, ?)', [req.authUserId, compId]);
    sendJson(res, 200, { bookmarked: true });
  }
}

async function handleDeleteCompetition(req, res, compIdParam) {
  const compId = parsePositiveInt(compIdParam);
  if (!compId) throw new HttpError(400, 'Invalid competition ID.');
  const db = getDb();
  const comp = await db.get('SELECT id, created_by FROM competitions WHERE id = ?', [compId]);
  if (!comp) throw new HttpError(404, 'Competition not found.');
  if (Number(comp.created_by) !== Number(req.authUserId)) {
    throw new HttpError(403, 'Only the person who posted this competition can delete it.');
  }
  await db.run('DELETE FROM competitions WHERE id = ?', [compId]);
  sendJson(res, 200, { ok: true, message: 'Competition deleted.' });
}

module.exports = {
  handleListCompetitions,
  handleCreateCompetition,
  handleToggleBookmark,
  handleDeleteCompetition,
};
