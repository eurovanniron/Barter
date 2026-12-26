'use strict';

const { getDb } = require('../db/connection');
const { HttpError, sendJson, readJsonBody } = require('../utils/http');
const { cleanString, isValidEmail } = require('../utils/validate');
const { getClientIp, parseUserAgent, getClientGeo } = require('../utils/ip');

const ALLOWED_DOWNLOAD_EVENTS = new Set(['install', 'prompt_accepted', 'modal_open', 'manual_confirm', 'standalone_launch']);
const ALLOWED_PLATFORMS = new Set(['android', 'ios', 'desktop', 'mobile', 'unknown']);

async function handleTrackView(req, res) {
  const body = await readJsonBody(req, 32 * 1024);
  const rawPath = cleanString(body.path || '/', 200);
  const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

  // Never pollute public view analytics with admin panel paths
  if (path.startsWith('/admin')) {
    return sendJson(res, 200, { ok: true, skipped: true });
  }

  const visitorId = cleanString(body.visitorId || '', 80);
  const referrer = cleanString(body.referrer || req.headers.referer || '', 300);
  const ip = getClientIp(req);
  const ua = parseUserAgent(req.headers['user-agent'] || '');
  const geo = getClientGeo(req);
  const userId = req.authUserId || null;

  const db = getDb();
  const info = await db.run(
    `INSERT INTO page_views (
      ip_address, visitor_id, user_id, path, referrer, user_agent, device_type, os, browser, country, city
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [ip, visitorId, userId, path, referrer, ua.userAgent, ua.deviceType, ua.os, ua.browser, geo.country, geo.city]
  );

  if (userId) {
    await db.run("UPDATE users SET last_ip = ?, last_seen_at = datetime('now') WHERE id = ?", [ip, userId]);
  }

  sendJson(res, 201, { ok: true, id: Number(info.lastInsertRowid) });
}

async function handleTrackDownload(req, res) {
  const body = await readJsonBody(req, 32 * 1024);
  const visitorId = cleanString(body.visitorId || '', 80);
  const source = cleanString(body.source || 'web', 60);
  const rawEvent = cleanString(body.eventType || 'install', 40).toLowerCase();
  const eventType = ALLOWED_DOWNLOAD_EVENTS.has(rawEvent) ? rawEvent : 'install';

  const ip = getClientIp(req);
  const ua = parseUserAgent(req.headers['user-agent'] || '');
  const geo = getClientGeo(req);
  const rawPlatform = cleanString(body.platform || ua.platform || 'unknown', 30).toLowerCase();
  const platform = ALLOWED_PLATFORMS.has(rawPlatform) ? rawPlatform : ua.platform;
  const userId = req.authUserId || null;

  const db = getDb();
  const info = await db.run(
    `INSERT INTO app_downloads (
      ip_address, visitor_id, user_id, platform, event_type, source, user_agent, os, browser, country, city
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [ip, visitorId, userId, platform, eventType, source, ua.userAgent, ua.os, ua.browser, geo.country, geo.city]
  );

  sendJson(res, 201, { ok: true, id: Number(info.lastInsertRowid) });
}

async function handleListSiteReviews(req, res, url) {
  const limitParam = parseInt(url.searchParams.get('limit') || '50', 10);
  const limit = Number.isInteger(limitParam) ? Math.max(1, Math.min(100, limitParam)) : 50;

  const db = getDb();
  const [rows, summaryRow, breakdownRows] = await Promise.all([
    db.all(
      `SELECT r.id, r.user_id, r.reviewer_name, r.reviewer_role, r.rating, r.comment,
              r.admin_reply, r.admin_replied_at, r.admin_replied_by, r.created_at,
              u.avatar_url, u.avatar_color, u.university
       FROM site_reviews r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.status = 'published'
       ORDER BY r.id DESC
       LIMIT ?`,
      [limit]
    ),
    db.get(
      `SELECT COUNT(*) AS total, COALESCE(AVG(rating), 0) AS avg_rating,
              SUM(CASE WHEN admin_reply != '' THEN 1 ELSE 0 END) AS replied_count
       FROM site_reviews
       WHERE status = 'published'`
    ),
    db.all(
      `SELECT rating, COUNT(*) AS cnt
       FROM site_reviews
       WHERE status = 'published'
       GROUP BY rating`
    ),
  ]);

  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of breakdownRows) {
    const k = Number(r.rating);
    if (k >= 1 && k <= 5) breakdown[k] = Number(r.cnt || 0);
  }

  const total = Number(summaryRow?.total || 0);
  const avgRating = total > 0 ? Math.round(Number(summaryRow.avg_rating) * 10) / 10 : 0;

  sendJson(res, 200, {
    summary: {
      total,
      avgRating,
      repliedCount: Number(summaryRow?.replied_count || 0),
      breakdown,
    },
    reviews: rows.map((r) => ({
      id: Number(r.id),
      userId: r.user_id ? Number(r.user_id) : null,
      reviewerName: r.reviewer_name,
      reviewerRole: r.reviewer_role || r.university || '',
      avatarUrl: r.avatar_url || '',
      avatarColor: r.avatar_color || '#ea580c',
      rating: Number(r.rating),
      comment: r.comment,
      adminReply: r.admin_reply || '',
      adminRepliedAt: r.admin_replied_at || '',
      adminRepliedBy: r.admin_replied_by || '',
      createdAt: r.created_at,
    })),
  });
}

async function handleCreateSiteReview(req, res) {
  const body = await readJsonBody(req, 64 * 1024);
  const db = getDb();

  let userRow = null;
  if (req.authUserId) {
    userRow = await db.get('SELECT id, full_name, email, university, department FROM users WHERE id = ?', [req.authUserId]);
  }

  const reviewerName = cleanString(body.name || userRow?.full_name || '', 80);
  const reviewerEmail = cleanString(body.email || userRow?.email || '', 120).toLowerCase();
  const defaultRole = userRow ? [userRow.department, userRow.university].filter(Boolean).join(' • ') : '';
  const reviewerRole = cleanString(body.role || defaultRole, 100);
  const rating = parseInt(body.rating, 10);
  const comment = cleanString(body.comment, 1000);

  if (reviewerName.length < 2) {
    throw new HttpError(400, 'Please enter your name (at least 2 characters).');
  }
  if (reviewerEmail && !isValidEmail(reviewerEmail)) {
    throw new HttpError(400, 'Please enter a valid email address or leave it blank.');
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, 'Please select a star rating between 1 and 5.');
  }
  if (comment.length < 5) {
    throw new HttpError(400, 'Please write a short review (at least 5 characters).');
  }

  const ip = getClientIp(req);

  const info = await db.run(
    `INSERT INTO site_reviews (
      user_id, reviewer_name, reviewer_email, reviewer_role, rating, comment, ip_address, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'published')`,
    [userRow ? Number(userRow.id) : null, reviewerName, reviewerEmail, reviewerRole, rating, comment, ip]
  );

  const created = await db.get('SELECT * FROM site_reviews WHERE id = ?', [info.lastInsertRowid]);
  sendJson(res, 201, {
    review: {
      id: Number(created.id),
      userId: created.user_id ? Number(created.user_id) : null,
      reviewerName: created.reviewer_name,
      reviewerRole: created.reviewer_role,
      rating: Number(created.rating),
      comment: created.comment,
      adminReply: '',
      adminRepliedAt: '',
      adminRepliedBy: '',
      createdAt: created.created_at,
    },
    message: 'Thank you for your review! It is now live on Barter.',
  });
}

module.exports = {
  handleTrackView,
  handleTrackDownload,
  handleListSiteReviews,
  handleCreateSiteReview,
};
