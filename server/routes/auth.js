'use strict';

const config = require('../config');
const { getDb } = require('../db/connection');
const { hashPassword, verifyPassword, signToken } = require('../utils/crypto');
const { HttpError, sendJson, makeCookieHeader, readJsonBody } = require('../utils/http');
const { cleanString, normalizeSkillList, isValidEmail } = require('../utils/validate');
const { serializeUser } = require('../utils/users');
const { getClientIp } = require('../utils/ip');
const rateLimit = require('../utils/rateLimit');

const AVATAR_COLORS = ['#ea580c', '#18181b', '#2e7d63', '#3a648c', '#b3761b', '#7a528a', '#c4454d'];
const MIN_PASSWORD_LENGTH = 8;

function isHttpsRequest(req) {
  const proto = req.headers['x-forwarded-proto'] || '';
  return proto.split(',')[0].trim() === 'https' || Boolean(req.socket?.encrypted);
}

async function issueSession(req, res, db, userRow, status = 200, extraBody = {}) {
  const tv = Number(userRow.token_version || 1);
  const token = signToken({ userId: Number(userRow.id), tv }, config.jwtSecret, config.tokenTtlSeconds);
  const cookie = makeCookieHeader('barter_token', token, {
    maxAge: config.tokenTtlSeconds,
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttpsRequest(req),
  });
  sendJson(
    res,
    status,
    {
      token,
      user: await serializeUser(db, userRow, { includeEmail: true }),
      ...extraBody,
    },
    { 'Set-Cookie': cookie }
  );
}

function clearSessionCookie(req) {
  return makeCookieHeader('barter_token', '', {
    maxAge: 0,
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttpsRequest(req),
  });
}

async function handleRegister(req, res) {
  const body = await readJsonBody(req);
  const fullName = cleanString(body.fullName, 80);
  const email = cleanString(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const university = cleanString(body.university, 100);
  const department = cleanString(body.department, 80);
  const teachSkills = normalizeSkillList(body.teachSkills);
  const learnSkills = normalizeSkillList(body.learnSkills);

  if (fullName.length < 2) throw new HttpError(400, 'Full name must be at least 2 characters.');
  if (!isValidEmail(email)) throw new HttpError(400, 'Please provide a valid email address.');
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (password.length > 128) {
    throw new HttpError(400, 'Password must be 128 characters or fewer.');
  }

  const db = getDb();
  const existing = await db.get('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) throw new HttpError(409, 'An account with this email already exists.');

  const passwordHash = hashPassword(password);
  const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  const clientIp = getClientIp(req);
  const isAdmin = email === config.adminEmail ? 1 : 0;

  const userId = await db.transaction(async (tx) => {
    const info = await tx.run(
      `INSERT INTO users (
        full_name, email, password_hash, university, department,
        avatar_color, teach_skills, learn_skills, credits, is_verified, is_admin, token_version, signup_ip, last_ip
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 3, 1, ?, 1, ?, ?)`,
      [
        fullName,
        email,
        passwordHash,
        university,
        department,
        avatarColor,
        JSON.stringify(teachSkills),
        JSON.stringify(learnSkills),
        isAdmin,
        clientIp,
        clientIp,
      ]
    );
    const id = Number(info.lastInsertRowid);
    await tx.run(
      'INSERT INTO credit_transactions (user_id, barter_id, amount, reason) VALUES (?, NULL, 3, ?)',
      [id, 'Welcome bonus — Cashless Barter starter credits']
    );
    await tx.run(
      `INSERT INTO notifications (user_id, type, title, body, link, is_read)
       VALUES (?, 'system', 'Welcome to Barter!', 'You received 3 starter Barter Credits. Complete your skills and propose your first cashless swap!', '/dashboard', 0)`,
      [id]
    );
    return id;
  });

  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  await issueSession(req, res, db, userRow, 201);
}

async function handleLogin(req, res) {
  const body = await readJsonBody(req);
  const email = cleanString(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidEmail(email) || !password) {
    throw new HttpError(400, 'Please enter both email and password.');
  }

  // Per-account brute-force protection in addition to IP rate limit
  rateLimit.checkKey(`auth-login-email:${email}`, { maxRequests: 15, windowMs: 15 * 60_000 });

  const db = getDb();
  const userRow = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    throw new HttpError(401, 'Invalid email or password.');
  }

  const clientIp = getClientIp(req);
  await db.run("UPDATE users SET last_ip = ?, last_seen_at = datetime('now') WHERE id = ?", [clientIp, userRow.id]);
  await issueSession(req, res, db, userRow);
}

function handleLogout(req, res) {
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie(req) });
}

async function handleLogoutAll(req, res) {
  const db = getDb();
  await db.run('UPDATE users SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?', [req.authUserId]);
  sendJson(
    res,
    200,
    { ok: true, message: 'Signed out from all devices.' },
    { 'Set-Cookie': clearSessionCookie(req) }
  );
}

async function handleMe(req, res) {
  const db = getDb();
  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [req.authUserId]);
  if (!userRow) throw new HttpError(401, 'Session expired.');

  const [notifCnt, msgCnt, barterCnt, user] = await Promise.all([
    db.get('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0', [req.authUserId]),
    db.get(
      `SELECT COUNT(*) AS cnt
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE (c.user_a = ? OR c.user_b = ?) AND m.sender_id != ? AND m.is_read = 0`,
      [req.authUserId, req.authUserId, req.authUserId]
    ),
    db.get("SELECT COUNT(*) AS cnt FROM barter_requests WHERE recipient_id = ? AND status = 'pending'", [req.authUserId]),
    serializeUser(db, userRow, { includeEmail: true }),
  ]);

  sendJson(res, 200, {
    user,
    counts: {
      unreadNotifications: Number(notifCnt?.cnt || 0),
      unreadMessages: Number(msgCnt?.cnt || 0),
      pendingIncomingBarters: Number(barterCnt?.cnt || 0),
    },
  });
}

async function handleChangePassword(req, res) {
  const body = await readJsonBody(req);
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(400, `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (newPassword.length > 128) {
    throw new HttpError(400, 'New password must be 128 characters or fewer.');
  }

  const db = getDb();
  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [req.authUserId]);
  if (!userRow || !verifyPassword(currentPassword, userRow.password_hash)) {
    throw new HttpError(400, 'Current password is incorrect.');
  }

  // Rotate password hash AND revoke all existing tokens on other devices
  await db.run(
    'UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?',
    [hashPassword(newPassword), req.authUserId]
  );
  const updated = await db.get('SELECT * FROM users WHERE id = ?', [req.authUserId]);
  await issueSession(req, res, db, updated, 200, {
    ok: true,
    message: 'Password updated. All other sessions have been signed out.',
  });
}

async function handleDeleteAccount(req, res) {
  const body = await readJsonBody(req);
  const password = typeof body.password === 'string' ? body.password : '';
  const db = getDb();
  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [req.authUserId]);
  if (!userRow) throw new HttpError(404, 'Account not found.');
  if (!verifyPassword(password, userRow.password_hash)) {
    throw new HttpError(400, 'Please enter your current password to confirm account deletion.');
  }

  await db.run('DELETE FROM users WHERE id = ?', [req.authUserId]);
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie(req) });
}

module.exports = {
  handleRegister,
  handleLogin,
  handleLogout,
  handleLogoutAll,
  handleMe,
  handleChangePassword,
  handleDeleteAccount,
};
