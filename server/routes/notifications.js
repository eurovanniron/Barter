'use strict';

const { getDb } = require('../db/connection');
const { HttpError, sendJson } = require('../utils/http');
const { parsePositiveInt } = require('../utils/validate');

async function handleListNotifications(req, res) {
  const db = getDb();
  const rows = await db.all(
    `SELECT id, type, title, body, link, is_read, created_at
     FROM notifications
     WHERE user_id = ?
     ORDER BY id DESC
     LIMIT 30`,
    [req.authUserId]
  );

  sendJson(res, 200, {
    notifications: rows.map((r) => ({
      id: Number(r.id),
      type: r.type,
      title: r.title,
      body: r.body,
      link: r.link,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
    })),
  });
}

async function handleMarkNotificationRead(req, res, notifIdParam) {
  const notifId = parsePositiveInt(notifIdParam);
  if (!notifId) throw new HttpError(400, 'Invalid notification ID.');
  const db = getDb();
  await db.run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [notifId, req.authUserId]);
  sendJson(res, 200, { ok: true });
}

async function handleMarkAllRead(req, res) {
  const db = getDb();
  await db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [req.authUserId]);
  sendJson(res, 200, { ok: true });
}

module.exports = {
  handleListNotifications,
  handleMarkNotificationRead,
  handleMarkAllRead,
};
