'use strict';

const crypto = require('node:crypto');
const config = require('../config');
const { getDb } = require('../db/connection');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('../utils/crypto');
const { HttpError, sendJson, parseCookies, makeCookieHeader, readJsonBody } = require('../utils/http');
const { cleanString, isValidEmail, parsePositiveInt } = require('../utils/validate');
const { createNotification } = require('../utils/users');

const ADMIN_COOKIE = 'barter_admin_token';
const MIN_ADMIN_PASSWORD = 8;

function isHttpsRequest(req) {
  const proto = req.headers['x-forwarded-proto'] || '';
  return proto.split(',')[0].trim() === 'https' || Boolean(req.socket?.encrypted);
}

function timingSafeTextEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function utcCutoffSql(days) {
  const d = new Date(Date.now() - days * 86400_000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function utcTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

async function getMetaMap(db, keys) {
  const placeholders = keys.map(() => '?').join(', ');
  const rows = await db.all(`SELECT key, value FROM app_meta WHERE key IN (${placeholders})`, keys);
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

async function getAdminConfigState(db) {
  const meta = await getMetaMap(db, ['admin_email', 'admin_password_hash', 'admin_token_version']);
  const dbHash = meta.admin_password_hash || '';
  const envPass = config.adminPassword || '';
  const email = (meta.admin_email || config.adminEmail || 'admin@barter.app').toLowerCase();
  const tokenVersion = Number(meta.admin_token_version || 1);
  const configured = Boolean(dbHash || envPass);
  return { email, dbHash, envPass, tokenVersion, configured };
}

async function extractAdminSession(req) {
  let token = null;
  const xAdmin = req.headers['x-admin-token'];
  if (typeof xAdmin === 'string' && xAdmin.trim()) {
    token = xAdmin.trim();
  }
  if (!token) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const candidate = authHeader.slice(7).trim();
      const parsed = verifyToken(candidate, config.jwtSecret);
      if (parsed && parsed.role === 'admin') {
        token = candidate;
      }
    }
  }
  if (!token) {
    const cookies = parseCookies(req);
    token = cookies[ADMIN_COOKIE] || null;
  }
  if (!token) return null;

  const payload = verifyToken(token, config.jwtSecret);
  if (!payload || payload.role !== 'admin') return null;

  const db = getDb();
  const cfg = await getAdminConfigState(db);
  if (Number(payload.atv || 1) !== cfg.tokenVersion) return null;

  return {
    email: payload.email || cfg.email,
    name: payload.name || 'Barter Admin',
  };
}

async function requireAdmin(req) {
  const admin = await extractAdminSession(req);
  if (!admin) {
    throw new HttpError(401, 'Admin authentication required.');
  }
  req.admin = admin;
  return admin;
}

function issueAdminSession(req, res, adminInfo, tokenVersion, status = 200, extra = {}) {
  const token = signToken(
    { role: 'admin', email: adminInfo.email, name: adminInfo.name || 'Barter Admin', atv: tokenVersion },
    config.jwtSecret,
    config.tokenTtlSeconds
  );
  const cookie = makeCookieHeader(ADMIN_COOKIE, token, {
    maxAge: config.tokenTtlSeconds,
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttpsRequest(req),
  });
  sendJson(res, status, { token, admin: adminInfo, ...extra }, { 'Set-Cookie': cookie });
}

function clearAdminCookie(req) {
  return makeCookieHeader(ADMIN_COOKIE, '', {
    maxAge: 0,
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttpsRequest(req),
  });
}

async function handleAdminAuthStatus(req, res) {
  const db = getDb();
  const cfg = await getAdminConfigState(db);
  const session = await extractAdminSession(req);
  sendJson(res, 200, {
    authenticated: Boolean(session),
    needsSetup: !cfg.configured,
    admin: session,
    defaultEmail: cfg.email,
  });
}

async function handleAdminSetup(req, res) {
  const db = getDb();
  const cfg = await getAdminConfigState(db);
  if (cfg.configured) {
    throw new HttpError(409, 'Admin account is already configured. Please sign in.');
  }

  const body = await readJsonBody(req);
  const email = cleanString(body.email || cfg.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidEmail(email)) throw new HttpError(400, 'Please enter a valid admin email.');
  if (password.length < MIN_ADMIN_PASSWORD) {
    throw new HttpError(400, `Admin password must be at least ${MIN_ADMIN_PASSWORD} characters.`);
  }
  if (password.length > 128) throw new HttpError(400, 'Password must be 128 characters or fewer.');

  const hash = hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('admin_email', ?, datetime('now'))", [email]);
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('admin_password_hash', ?, datetime('now'))", [hash]);
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('admin_token_version', '1', datetime('now'))");
  });

  issueAdminSession(req, res, { email, name: 'Barter Admin' }, 1, 201, {
    message: 'Admin account configured! Welcome to Barter Admin Panel.',
  });
}

async function handleAdminLogin(req, res) {
  const db = getDb();
  const cfg = await getAdminConfigState(db);
  if (!cfg.configured) {
    throw new HttpError(400, 'Admin password is not configured yet. Complete first-time setup first.');
  }

  const body = await readJsonBody(req);
  const email = cleanString(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) {
    throw new HttpError(400, 'Please enter both admin email and password.');
  }

  let ok = false;
  let adminName = 'Barter Admin';

  if (email === cfg.email) {
    if (cfg.dbHash) {
      ok = verifyPassword(password, cfg.dbHash);
    } else if (cfg.envPass) {
      ok = timingSafeTextEqual(password, cfg.envPass);
    }
  }

  // Also allow any user explicitly flagged with is_admin = 1
  if (!ok) {
    const adminUser = await db.get('SELECT id, full_name, email, password_hash FROM users WHERE email = ? AND is_admin = 1', [email]);
    if (adminUser && verifyPassword(password, adminUser.password_hash)) {
      ok = true;
      adminName = adminUser.full_name;
    }
  }

  if (!ok) {
    throw new HttpError(401, 'Invalid admin credentials.');
  }

  issueAdminSession(req, res, { email, name: adminName }, cfg.tokenVersion, 200, {
    message: 'Signed in to Admin Panel.',
  });
}

function handleAdminLogout(req, res) {
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearAdminCookie(req) });
}

async function handleAdminChangePassword(req, res) {
  await requireAdmin(req);
  const body = await readJsonBody(req);
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  const newEmail = body.email ? cleanString(body.email, 120).toLowerCase() : '';

  if (newPassword.length < MIN_ADMIN_PASSWORD || newPassword.length > 128) {
    throw new HttpError(400, `New password must be between ${MIN_ADMIN_PASSWORD} and 128 characters.`);
  }
  if (newEmail && !isValidEmail(newEmail)) {
    throw new HttpError(400, 'Please provide a valid admin email.');
  }

  const db = getDb();
  const cfg = await getAdminConfigState(db);
  const curValid = cfg.dbHash
    ? verifyPassword(currentPassword, cfg.dbHash)
    : Boolean(cfg.envPass && timingSafeTextEqual(currentPassword, cfg.envPass));
  if (!curValid) {
    throw new HttpError(400, 'Current admin password is incorrect.');
  }

  const nextVersion = cfg.tokenVersion + 1;
  const emailToSave = newEmail || cfg.email;
  const hash = hashPassword(newPassword);

  await db.transaction(async (tx) => {
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('admin_email', ?, datetime('now'))", [emailToSave]);
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('admin_password_hash', ?, datetime('now'))", [hash]);
    await tx.run(
      "INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('admin_token_version', ?, datetime('now'))",
      [String(nextVersion)]
    );
  });

  issueAdminSession(req, res, { email: emailToSave, name: req.admin.name }, nextVersion, 200, {
    ok: true,
    message: 'Admin password updated. Older admin sessions have been signed out.',
  });
}

async function getBaselineStats(db) {
  const meta = await getMetaMap(db, ['baseline_views', 'baseline_downloads', 'baseline_note']);
  return {
    views: Math.max(0, parseInt(meta.baseline_views || '0', 10) || 0),
    downloads: Math.max(0, parseInt(meta.baseline_downloads || '0', 10) || 0),
    note: meta.baseline_note || '',
  };
}

async function handleUpdateBaseline(req, res) {
  await requireAdmin(req);
  const body = await readJsonBody(req);
  const views = parseInt(body.views ?? '0', 10);
  const downloads = parseInt(body.downloads ?? '0', 10);
  const note = cleanString(body.note || '', 200);

  if (!Number.isInteger(views) || views < 0 || views > 100_000_000) {
    throw new HttpError(400, 'Baseline views must be a non-negative integer.');
  }
  if (!Number.isInteger(downloads) || downloads < 0 || downloads > 100_000_000) {
    throw new HttpError(400, 'Baseline downloads must be a non-negative integer.');
  }

  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('baseline_views', ?, datetime('now'))", [String(views)]);
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('baseline_downloads', ?, datetime('now'))", [String(downloads)]);
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('baseline_note', ?, datetime('now'))", [note]);
  });

  sendJson(res, 200, {
    baseline: { views, downloads, note },
    message: 'Historical baseline updated!',
  });
}

async function handleAdminOverview(req, res, url) {
  await requireAdmin(req);
  const daysParam = parseInt(url.searchParams.get('days') || '14', 10);
  const days = [7, 14, 30, 90].includes(daysParam) ? daysParam : 14;
  const cutoff = utcCutoffSql(days);
  const today = utcTodayDate();
  const last7 = utcCutoffSql(7);
  const last30 = utcCutoffSql(30);

  const db = getDb();

  const [
    baseline,
    viewTotals,
    viewRanges,
    downloadTotals,
    userTotals,
    reviewTotals,
    barterTotals,
    dailyViewsRows,
    dailyDownloadsRows,
    dailyUsersRows,
    topPaths,
    deviceBreakdown,
    platformBreakdown,
    recentViews,
  ] = await Promise.all([
    getBaselineStats(db),
    db.get(`
      SELECT
        COUNT(*) AS total_views,
        COUNT(DISTINCT ip_address) AS unique_ips,
        COUNT(DISTINCT CASE WHEN visitor_id != '' THEN visitor_id ELSE ip_address END) AS unique_visitors
      FROM page_views
    `),
    db.get(
      `SELECT
        SUM(CASE WHEN date(created_at) = ? THEN 1 ELSE 0 END) AS today_views,
        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS week_views,
        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS month_views
      FROM page_views`,
      [today, last7, last30]
    ),
    db.get(
      `SELECT
        COUNT(*) AS total_events,
        SUM(CASE WHEN event_type IN ('install', 'prompt_accepted', 'standalone_launch', 'manual_confirm') THEN 1 ELSE 0 END) AS confirmed_installs,
        SUM(CASE WHEN event_type = 'modal_open' THEN 1 ELSE 0 END) AS download_clicks,
        COUNT(DISTINCT CASE WHEN event_type IN ('install', 'prompt_accepted', 'standalone_launch', 'manual_confirm')
          THEN (CASE WHEN visitor_id != '' THEN visitor_id ELSE ip_address END) END) AS unique_installers,
        SUM(CASE WHEN date(created_at) = ? AND event_type IN ('install', 'prompt_accepted', 'standalone_launch', 'manual_confirm') THEN 1 ELSE 0 END) AS today_installs
      FROM app_downloads`,
      [today]
    ),
    db.get(
      `SELECT
        COUNT(*) AS total_users,
        SUM(CASE WHEN date(created_at) = ? THEN 1 ELSE 0 END) AS today_users,
        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS week_users,
        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS month_users
      FROM users`,
      [today, last7, last30]
    ),
    db.get(`
      SELECT
        COUNT(*) AS total_reviews,
        COALESCE(AVG(rating), 0) AS avg_rating,
        SUM(CASE WHEN admin_reply = '' THEN 1 ELSE 0 END) AS unanswered_reviews,
        SUM(CASE WHEN admin_reply != '' THEN 1 ELSE 0 END) AS replied_reviews
      FROM site_reviews
    `),
    db.get(`
      SELECT
        COUNT(*) AS total_barters,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_barters
      FROM barter_requests
    `),
    db.all(
      `SELECT date(created_at) AS day, COUNT(*) AS views, COUNT(DISTINCT ip_address) AS unique_ips
       FROM page_views
       WHERE created_at >= ?
       GROUP BY date(created_at)
       ORDER BY day ASC`,
      [cutoff]
    ),
    db.all(
      `SELECT date(created_at) AS day,
              SUM(CASE WHEN event_type IN ('install', 'prompt_accepted', 'standalone_launch', 'manual_confirm') THEN 1 ELSE 0 END) AS installs,
              COUNT(*) AS events
       FROM app_downloads
       WHERE created_at >= ?
       GROUP BY date(created_at)
       ORDER BY day ASC`,
      [cutoff]
    ),
    db.all(
      `SELECT date(created_at) AS day, COUNT(*) AS signups
       FROM users
       WHERE created_at >= ?
       GROUP BY date(created_at)
       ORDER BY day ASC`,
      [cutoff]
    ),
    db.all(
      `SELECT path, COUNT(*) AS views, COUNT(DISTINCT ip_address) AS unique_ips
       FROM page_views
       GROUP BY path
       ORDER BY views DESC
       LIMIT 10`
    ),
    db.all(
      `SELECT device_type, COUNT(*) AS cnt
       FROM page_views
       GROUP BY device_type
       ORDER BY cnt DESC`
    ),
    db.all(
      `SELECT platform, COUNT(*) AS cnt
       FROM app_downloads
       WHERE event_type IN ('install', 'prompt_accepted', 'standalone_launch', 'manual_confirm')
       GROUP BY platform
       ORDER BY cnt DESC`
    ),
    db.all(
      `SELECT pv.id, pv.ip_address, pv.path, pv.device_type, pv.os, pv.browser, pv.country, pv.city, pv.created_at,
              u.full_name AS user_name
       FROM page_views pv
       LEFT JOIN users u ON u.id = pv.user_id
       ORDER BY pv.id DESC
       LIMIT 12`
    ),
  ]);

  // Build contiguous daily timeline for the last `days` days
  const viewByDay = new Map(dailyViewsRows.map((r) => [r.day, { views: Number(r.views || 0), uniqueIps: Number(r.unique_ips || 0) }]));
  const dlByDay = new Map(dailyDownloadsRows.map((r) => [r.day, { installs: Number(r.installs || 0), events: Number(r.events || 0) }]));
  const userByDay = new Map(dailyUsersRows.map((r) => [r.day, Number(r.signups || 0)]));

  const dailySeries = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
    const v = viewByDay.get(dt) || { views: 0, uniqueIps: 0 };
    const d = dlByDay.get(dt) || { installs: 0, events: 0 };
    const s = userByDay.get(dt) || 0;
    dailySeries.push({
      date: dt,
      views: v.views,
      uniqueIps: v.uniqueIps,
      installs: d.installs,
      downloadEvents: d.events,
      signups: s,
    });
  }

  const trackedViews = Number(viewTotals?.total_views || 0);
  const confirmedInstalls = Number(downloadTotals?.confirmed_installs || 0);
  const totalReviews = Number(reviewTotals?.total_reviews || 0);

  sendJson(res, 200, {
    kpis: {
      totalViews: trackedViews + baseline.views,
      trackedViews,
      baselineViews: baseline.views,
      uniqueVisitors: Number(viewTotals?.unique_visitors || 0),
      uniqueIps: Number(viewTotals?.unique_ips || 0),
      todayViews: Number(viewRanges?.today_views || 0),
      weekViews: Number(viewRanges?.week_views || 0),
      monthViews: Number(viewRanges?.month_views || 0),
      totalDownloads: confirmedInstalls + baseline.downloads,
      confirmedInstalls,
      baselineDownloads: baseline.downloads,
      uniqueInstallers: Number(downloadTotals?.unique_installers || 0),
      downloadClicks: Number(downloadTotals?.download_clicks || 0),
      todayInstalls: Number(downloadTotals?.today_installs || 0),
      totalProfiles: Number(userTotals?.total_users || 0),
      todayProfiles: Number(userTotals?.today_users || 0),
      weekProfiles: Number(userTotals?.week_users || 0),
      monthProfiles: Number(userTotals?.month_users || 0),
      totalReviews,
      avgRating: totalReviews > 0 ? Math.round(Number(reviewTotals.avg_rating) * 10) / 10 : 0,
      unansweredReviews: Number(reviewTotals?.unanswered_reviews || 0),
      repliedReviews: Number(reviewTotals?.replied_reviews || 0),
      totalBarters: Number(barterTotals?.total_barters || 0),
      completedBarters: Number(barterTotals?.completed_barters || 0),
    },
    baseline,
    days,
    dailySeries,
    topPaths: topPaths.map((p) => ({
      path: p.path,
      views: Number(p.views || 0),
      uniqueIps: Number(p.unique_ips || 0),
    })),
    deviceBreakdown: deviceBreakdown.map((d) => ({ device: d.device_type || 'unknown', count: Number(d.cnt || 0) })),
    platformBreakdown: platformBreakdown.map((p) => ({ platform: p.platform || 'unknown', count: Number(p.cnt || 0) })),
    recentViews: recentViews.map((v) => ({
      id: Number(v.id),
      ipAddress: v.ip_address,
      path: v.path,
      deviceType: v.device_type,
      os: v.os,
      browser: v.browser,
      country: v.country,
      city: v.city,
      userName: v.user_name || '',
      createdAt: v.created_at,
    })),
  });
}

async function handleAdminViews(req, res, url) {
  await requireAdmin(req);
  const daysParam = url.searchParams.get('days') || 'all';
  const search = (url.searchParams.get('q') || '').trim().toLowerCase();
  const limitParam = parseInt(url.searchParams.get('limit') || '100', 10);
  const limit = Number.isInteger(limitParam) ? Math.max(10, Math.min(300, limitParam)) : 100;

  const where = [];
  const params = [];

  if (daysParam === 'today') {
    where.push('date(pv.created_at) = ?');
    params.push(utcTodayDate());
  } else if (/^\d+$/.test(daysParam)) {
    where.push('pv.created_at >= ?');
    params.push(utcCutoffSql(Math.min(365, Math.max(1, parseInt(daysParam, 10)))));
  }

  if (search) {
    where.push('(lower(pv.ip_address) LIKE ? OR lower(pv.path) LIKE ? OR lower(pv.os) LIKE ? OR lower(pv.browser) LIKE ? OR lower(COALESCE(u.full_name, \'\')) LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const db = getDb();

  const [rows, dailyRows, countRow] = await Promise.all([
    db.all(
      `SELECT pv.*, u.full_name AS user_name, u.email AS user_email
       FROM page_views pv
       LEFT JOIN users u ON u.id = pv.user_id
       ${whereSql}
       ORDER BY pv.id DESC
       LIMIT ?`,
      [...params, limit]
    ),
    db.all(
      `SELECT date(pv.created_at) AS day, COUNT(*) AS views,
              COUNT(DISTINCT pv.ip_address) AS unique_ips,
              COUNT(DISTINCT CASE WHEN pv.visitor_id != '' THEN pv.visitor_id ELSE pv.ip_address END) AS unique_visitors
       FROM page_views pv
       LEFT JOIN users u ON u.id = pv.user_id
       ${whereSql}
       GROUP BY date(pv.created_at)
       ORDER BY day DESC
       LIMIT 60`,
      params
    ),
    db.get(
      `SELECT COUNT(*) AS total
       FROM page_views pv
       LEFT JOIN users u ON u.id = pv.user_id
       ${whereSql}`,
      params
    ),
  ]);

  sendJson(res, 200, {
    total: Number(countRow?.total || 0),
    daily: dailyRows.map((d) => ({
      date: d.day,
      views: Number(d.views || 0),
      uniqueIps: Number(d.unique_ips || 0),
      uniqueVisitors: Number(d.unique_visitors || 0),
    })),
    views: rows.map((r) => ({
      id: Number(r.id),
      ipAddress: r.ip_address,
      visitorId: r.visitor_id,
      userId: r.user_id ? Number(r.user_id) : null,
      userName: r.user_name || '',
      userEmail: r.user_email || '',
      path: r.path,
      referrer: r.referrer,
      deviceType: r.device_type,
      os: r.os,
      browser: r.browser,
      country: r.country,
      city: r.city,
      createdAt: r.created_at,
    })),
  });
}

async function handleAdminDownloads(req, res, url) {
  await requireAdmin(req);
  const limitParam = parseInt(url.searchParams.get('limit') || '100', 10);
  const limit = Number.isInteger(limitParam) ? Math.max(10, Math.min(300, limitParam)) : 100;
  const db = getDb();

  const [rows, summary, platforms] = await Promise.all([
    db.all(
      `SELECT d.*, u.full_name AS user_name, u.email AS user_email
       FROM app_downloads d
       LEFT JOIN users u ON u.id = d.user_id
       ORDER BY d.id DESC
       LIMIT ?`,
      [limit]
    ),
    db.get(`
      SELECT
        COUNT(*) AS total_events,
        SUM(CASE WHEN event_type IN ('install', 'prompt_accepted', 'standalone_launch', 'manual_confirm') THEN 1 ELSE 0 END) AS confirmed_installs,
        SUM(CASE WHEN event_type = 'modal_open' THEN 1 ELSE 0 END) AS download_clicks,
        COUNT(DISTINCT ip_address) AS unique_ips
      FROM app_downloads
    `),
    db.all(`
      SELECT platform,
             COUNT(*) AS total,
             SUM(CASE WHEN event_type IN ('install', 'prompt_accepted', 'standalone_launch', 'manual_confirm') THEN 1 ELSE 0 END) AS installs
      FROM app_downloads
      GROUP BY platform
      ORDER BY total DESC
    `),
  ]);

  sendJson(res, 200, {
    summary: {
      totalEvents: Number(summary?.total_events || 0),
      confirmedInstalls: Number(summary?.confirmed_installs || 0),
      downloadClicks: Number(summary?.download_clicks || 0),
      uniqueIps: Number(summary?.unique_ips || 0),
    },
    platforms: platforms.map((p) => ({
      platform: p.platform || 'unknown',
      total: Number(p.total || 0),
      installs: Number(p.installs || 0),
    })),
    downloads: rows.map((r) => ({
      id: Number(r.id),
      ipAddress: r.ip_address,
      visitorId: r.visitor_id,
      userId: r.user_id ? Number(r.user_id) : null,
      userName: r.user_name || '',
      userEmail: r.user_email || '',
      platform: r.platform,
      eventType: r.event_type,
      source: r.source,
      os: r.os,
      browser: r.browser,
      country: r.country,
      city: r.city,
      createdAt: r.created_at,
    })),
  });
}

async function handleAdminUsers(req, res, url) {
  await requireAdmin(req);
  const search = (url.searchParams.get('q') || '').trim().toLowerCase();
  const db = getDb();

  const where = [];
  const params = [];
  if (search) {
    where.push('(lower(full_name) LIKE ? OR lower(email) LIKE ? OR lower(university) LIKE ? OR lower(signup_ip) LIKE ? OR lower(last_ip) LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rows = await db.all(
    `SELECT id, full_name, email, university, department, teach_skills, learn_skills,
            credits, is_verified, is_admin, signup_ip, last_ip, last_seen_at, created_at
     FROM users
     ${whereSql}
     ORDER BY id DESC
     LIMIT 250`,
    params
  );

  sendJson(res, 200, {
    total: rows.length,
    users: rows.map((u) => {
      let teach = [];
      let learn = [];
      try { teach = JSON.parse(u.teach_skills || '[]'); } catch { teach = []; }
      try { learn = JSON.parse(u.learn_skills || '[]'); } catch { learn = []; }
      return {
        id: Number(u.id),
        fullName: u.full_name,
        email: u.email,
        university: u.university || '',
        department: u.department || '',
        teachSkills: teach,
        learnSkills: learn,
        credits: Number(u.credits ?? 3),
        isAdmin: Boolean(u.is_admin),
        signupIp: u.signup_ip || '',
        lastIp: u.last_ip || '',
        lastSeenAt: u.last_seen_at,
        createdAt: u.created_at,
      };
    }),
  });
}

async function handleAdminIps(req, res, url) {
  await requireAdmin(req);
  const search = (url.searchParams.get('q') || '').trim().toLowerCase();
  const db = getDb();

  const [viewRows, dlRows, userRows, reviewRows] = await Promise.all([
    db.all(`
      SELECT ip_address,
             COUNT(*) AS views,
             COUNT(DISTINCT path) AS unique_paths,
             MIN(created_at) AS first_seen,
             MAX(created_at) AS last_seen,
             MAX(device_type) AS device_type,
             MAX(os) AS os,
             MAX(browser) AS browser,
             MAX(country) AS country,
             MAX(city) AS city
      FROM page_views
      GROUP BY ip_address
    `),
    db.all(`
      SELECT ip_address,
             COUNT(*) AS download_events,
             SUM(CASE WHEN event_type IN ('install', 'prompt_accepted', 'standalone_launch', 'manual_confirm') THEN 1 ELSE 0 END) AS installs,
             MIN(created_at) AS first_seen,
             MAX(created_at) AS last_seen,
             MAX(os) AS os,
             MAX(browser) AS browser,
             MAX(country) AS country,
             MAX(city) AS city
      FROM app_downloads
      GROUP BY ip_address
    `),
    db.all(`
      SELECT id, full_name, email, signup_ip, last_ip, created_at, last_seen_at
      FROM users
      WHERE signup_ip != '' OR last_ip != ''
    `),
    db.all(`
      SELECT ip_address, COUNT(*) AS reviews, MIN(created_at) AS first_seen, MAX(created_at) AS last_seen
      FROM site_reviews
      WHERE ip_address != ''
      GROUP BY ip_address
    `),
  ]);

  const ipMap = new Map();
  const ensure = (ip) => {
    if (!ipMap.has(ip)) {
      ipMap.set(ip, {
        ipAddress: ip,
        views: 0,
        uniquePaths: 0,
        installs: 0,
        downloadEvents: 0,
        reviews: 0,
        users: [],
        deviceType: '',
        os: '',
        browser: '',
        country: '',
        city: '',
        firstSeen: '',
        lastSeen: '',
      });
    }
    return ipMap.get(ip);
  };

  const mergeTime = (entry, first, last) => {
    if (first && (!entry.firstSeen || first < entry.firstSeen)) entry.firstSeen = first;
    if (last && (!entry.lastSeen || last > entry.lastSeen)) entry.lastSeen = last;
  };

  for (const r of viewRows) {
    const e = ensure(r.ip_address);
    e.views = Number(r.views || 0);
    e.uniquePaths = Number(r.unique_paths || 0);
    if (r.device_type) e.deviceType = r.device_type;
    if (r.os) e.os = r.os;
    if (r.browser) e.browser = r.browser;
    if (r.country) e.country = r.country;
    if (r.city) e.city = r.city;
    mergeTime(e, r.first_seen, r.last_seen);
  }

  for (const r of dlRows) {
    const e = ensure(r.ip_address);
    e.installs = Number(r.installs || 0);
    e.downloadEvents = Number(r.download_events || 0);
    if (!e.os && r.os) e.os = r.os;
    if (!e.browser && r.browser) e.browser = r.browser;
    if (!e.country && r.country) e.country = r.country;
    if (!e.city && r.city) e.city = r.city;
    mergeTime(e, r.first_seen, r.last_seen);
  }

  for (const r of reviewRows) {
    const e = ensure(r.ip_address);
    e.reviews = Number(r.reviews || 0);
    mergeTime(e, r.first_seen, r.last_seen);
  }

  for (const u of userRows) {
    const ips = new Set([u.signup_ip, u.last_ip].filter(Boolean));
    for (const ip of ips) {
      const e = ensure(ip);
      if (!e.users.some((x) => x.id === Number(u.id))) {
        e.users.push({ id: Number(u.id), fullName: u.full_name, email: u.email });
      }
      mergeTime(e, u.created_at, u.last_seen_at || u.created_at);
    }
  }

  let list = [...ipMap.values()];
  if (search) {
    list = list.filter((item) => {
      const hay = [
        item.ipAddress,
        item.country,
        item.city,
        item.os,
        item.browser,
        ...item.users.map((u) => `${u.fullName} ${u.email}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(search);
    });
  }

  list.sort((a, b) => String(b.lastSeen || '').localeCompare(String(a.lastSeen || '')));

  sendJson(res, 200, {
    totalIps: list.length,
    ips: list.slice(0, 250),
  });
}

async function handleAdminIpDetail(req, res, ipParam) {
  await requireAdmin(req);
  let decodedIp = '';
  try {
    decodedIp = decodeURIComponent(ipParam || '');
  } catch {
    throw new HttpError(400, 'Invalid IP address parameter.');
  }
  const ip = cleanString(decodedIp, 64);
  if (!ip) throw new HttpError(400, 'IP address is required.');

  const db = getDb();
  const [views, downloads, users, reviews] = await Promise.all([
    db.all(
      `SELECT pv.*, u.full_name AS user_name
       FROM page_views pv
       LEFT JOIN users u ON u.id = pv.user_id
       WHERE pv.ip_address = ?
       ORDER BY pv.id DESC
       LIMIT 100`,
      [ip]
    ),
    db.all(
      `SELECT d.*, u.full_name AS user_name
       FROM app_downloads d
       LEFT JOIN users u ON u.id = d.user_id
       WHERE d.ip_address = ?
       ORDER BY d.id DESC
       LIMIT 50`,
      [ip]
    ),
    db.all(
      `SELECT id, full_name, email, university, signup_ip, last_ip, created_at, last_seen_at
       FROM users
       WHERE signup_ip = ? OR last_ip = ?`,
      [ip, ip]
    ),
    db.all(
      `SELECT id, reviewer_name, rating, comment, admin_reply, created_at
       FROM site_reviews
       WHERE ip_address = ?
       ORDER BY id DESC`,
      [ip]
    ),
  ]);

  sendJson(res, 200, {
    ipAddress: ip,
    views: views.map((v) => ({
      id: Number(v.id),
      path: v.path,
      referrer: v.referrer,
      deviceType: v.device_type,
      os: v.os,
      browser: v.browser,
      country: v.country,
      city: v.city,
      userName: v.user_name || '',
      createdAt: v.created_at,
    })),
    downloads: downloads.map((d) => ({
      id: Number(d.id),
      platform: d.platform,
      eventType: d.event_type,
      source: d.source,
      os: d.os,
      browser: d.browser,
      userName: d.user_name || '',
      createdAt: d.created_at,
    })),
    users: users.map((u) => ({
      id: Number(u.id),
      fullName: u.full_name,
      email: u.email,
      university: u.university || '',
      signupIp: u.signup_ip || '',
      lastIp: u.last_ip || '',
      createdAt: u.created_at,
      lastSeenAt: u.last_seen_at,
    })),
    reviews: reviews.map((r) => ({
      id: Number(r.id),
      reviewerName: r.reviewer_name,
      rating: Number(r.rating),
      comment: r.comment,
      adminReply: r.admin_reply || '',
      createdAt: r.created_at,
    })),
  });
}

async function handleAdminListReviews(req, res, url) {
  await requireAdmin(req);
  const filter = (url.searchParams.get('filter') || 'all').toLowerCase();
  const db = getDb();

  let whereSql = '';
  if (filter === 'unanswered') whereSql = "WHERE r.admin_reply = ''";
  else if (filter === 'replied') whereSql = "WHERE r.admin_reply != ''";
  else if (filter === 'hidden') whereSql = "WHERE r.status = 'hidden'";

  const [rows, counts] = await Promise.all([
    db.all(`
      SELECT r.*, u.full_name AS account_name, u.university AS account_uni
      FROM site_reviews r
      LEFT JOIN users u ON u.id = r.user_id
      ${whereSql}
      ORDER BY r.id DESC
      LIMIT 200
    `),
    db.get(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN admin_reply = '' THEN 1 ELSE 0 END) AS unanswered,
             SUM(CASE WHEN admin_reply != '' THEN 1 ELSE 0 END) AS replied,
             SUM(CASE WHEN status = 'hidden' THEN 1 ELSE 0 END) AS hidden
      FROM site_reviews
    `),
  ]);

  sendJson(res, 200, {
    counts: {
      total: Number(counts?.total || 0),
      unanswered: Number(counts?.unanswered || 0),
      replied: Number(counts?.replied || 0),
      hidden: Number(counts?.hidden || 0),
    },
    reviews: rows.map((r) => ({
      id: Number(r.id),
      userId: r.user_id ? Number(r.user_id) : null,
      reviewerName: r.reviewer_name,
      reviewerEmail: r.reviewer_email || '',
      reviewerRole: r.reviewer_role || r.account_uni || '',
      rating: Number(r.rating),
      comment: r.comment,
      ipAddress: r.ip_address || '',
      adminReply: r.admin_reply || '',
      adminRepliedAt: r.admin_replied_at || '',
      adminRepliedBy: r.admin_replied_by || '',
      status: r.status,
      createdAt: r.created_at,
    })),
  });
}

async function handleAdminReplyReview(req, res, reviewIdParam) {
  const admin = await requireAdmin(req);
  const reviewId = parsePositiveInt(reviewIdParam);
  if (!reviewId) throw new HttpError(400, 'Invalid review ID.');

  const body = await readJsonBody(req);
  const reply = cleanString(body.reply, 1000);
  if (reply.length < 2) {
    throw new HttpError(400, 'Please enter a reply message (at least 2 characters).');
  }

  const db = getDb();
  const review = await db.get('SELECT * FROM site_reviews WHERE id = ?', [reviewId]);
  if (!review) throw new HttpError(404, 'Review not found.');

  const repliedBy = cleanString(body.repliedBy || admin.name || 'Barter Admin', 60);
  await db.run(
    `UPDATE site_reviews
     SET admin_reply = ?, admin_replied_at = datetime('now'), admin_replied_by = ?
     WHERE id = ?`,
    [reply, repliedBy, reviewId]
  );

  if (review.user_id) {
    await createNotification(db, {
      userId: Number(review.user_id),
      type: 'review_reply',
      title: 'Barter Admin replied to your review',
      body: reply.slice(0, 160),
      link: '/reviews',
    });
  }

  const updated = await db.get('SELECT * FROM site_reviews WHERE id = ?', [reviewId]);
  sendJson(res, 200, {
    review: {
      id: Number(updated.id),
      adminReply: updated.admin_reply,
      adminRepliedAt: updated.admin_replied_at,
      adminRepliedBy: updated.admin_replied_by,
    },
    message: 'Admin reply published!',
  });
}

async function handleAdminReviewStatus(req, res, reviewIdParam) {
  await requireAdmin(req);
  const reviewId = parsePositiveInt(reviewIdParam);
  if (!reviewId) throw new HttpError(400, 'Invalid review ID.');

  const body = await readJsonBody(req);
  const status = body.status === 'hidden' ? 'hidden' : 'published';

  const db = getDb();
  const info = await db.run('UPDATE site_reviews SET status = ? WHERE id = ?', [status, reviewId]);
  if (!info.changes) throw new HttpError(404, 'Review not found.');

  sendJson(res, 200, { ok: true, id: reviewId, status, message: `Review marked as ${status}.` });
}

async function handleAdminDeleteReview(req, res, reviewIdParam) {
  await requireAdmin(req);
  const reviewId = parsePositiveInt(reviewIdParam);
  if (!reviewId) throw new HttpError(400, 'Invalid review ID.');

  const db = getDb();
  const info = await db.run('DELETE FROM site_reviews WHERE id = ?', [reviewId]);
  if (!info.changes) throw new HttpError(404, 'Review not found.');

  sendJson(res, 200, { ok: true, id: reviewId, message: 'Review deleted.' });
}

module.exports = {
  extractAdminSession,
  handleAdminAuthStatus,
  handleAdminSetup,
  handleAdminLogin,
  handleAdminLogout,
  handleAdminChangePassword,
  handleUpdateBaseline,
  handleAdminOverview,
  handleAdminViews,
  handleAdminDownloads,
  handleAdminUsers,
  handleAdminIps,
  handleAdminIpDetail,
  handleAdminListReviews,
  handleAdminReplyReview,
  handleAdminReviewStatus,
  handleAdminDeleteReview,
};
