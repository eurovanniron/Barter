'use strict';

const { getDb } = require('../db/connection');
const { HttpError, sendJson, readJsonBody } = require('../utils/http');
const { cleanString, parsePositiveInt, safeJsonParse } = require('../utils/validate');
const events = require('../utils/events');

async function handleListConversations(req, res) {
  const db = getDb();
  const meId = Number(req.authUserId);

  const convs = await db.all(
    `SELECT c.id, c.user_a, c.user_b, c.updated_at,
      u.id AS peer_id, u.full_name, u.university, u.avatar_url, u.avatar_color, u.teach_skills
     FROM conversations c
     JOIN users u ON u.id = CASE WHEN c.user_a = ? THEN c.user_b ELSE c.user_a END
     WHERE c.user_a = ? OR c.user_b = ?
     ORDER BY c.updated_at DESC, c.id DESC`,
    [meId, meId, meId]
  );

  const result = await Promise.all(
    convs.map(async (c) => {
      const [lastMsg, unreadRow] = await Promise.all([
        db.get(
          `SELECT id, sender_id, text, created_at FROM messages
           WHERE conversation_id = ? ORDER BY id DESC LIMIT 1`,
          [c.id]
        ),
        db.get(
          `SELECT COUNT(*) AS cnt FROM messages
           WHERE conversation_id = ? AND sender_id != ? AND is_read = 0`,
          [c.id, meId]
        ),
      ]);

      return {
        id: Number(c.id),
        updatedAt: c.updated_at,
        unreadCount: Number(unreadRow?.cnt || 0),
        peer: {
          id: Number(c.peer_id),
          fullName: c.full_name,
          university: c.university || '',
          avatarUrl: c.avatar_url || '',
          avatarColor: c.avatar_color || '#ea580c',
          teachSkills: safeJsonParse(c.teach_skills, []),
          isOnline: events.isOnline(c.peer_id),
        },
        lastMessage: lastMsg
          ? {
              id: Number(lastMsg.id),
              senderId: Number(lastMsg.sender_id),
              text: lastMsg.text,
              createdAt: lastMsg.created_at,
            }
          : null,
      };
    })
  );

  sendJson(res, 200, { conversations: result });
}

async function handleStartConversation(req, res) {
  const body = await readJsonBody(req);
  const peerId = parsePositiveInt(body.peerId);
  const meId = Number(req.authUserId);
  if (!peerId) throw new HttpError(400, 'Invalid peer ID.');
  if (peerId === meId) throw new HttpError(400, 'You cannot chat with yourself.');

  const db = getDb();
  const peer = await db.get(
    'SELECT id, full_name, university, avatar_url, avatar_color, teach_skills FROM users WHERE id = ?',
    [peerId]
  );
  if (!peer) throw new HttpError(404, 'User not found.');

  const userA = Math.min(meId, peerId);
  const userB = Math.max(meId, peerId);

  let conv = await db.get('SELECT * FROM conversations WHERE user_a = ? AND user_b = ?', [userA, userB]);
  if (!conv) {
    const info = await db.run('INSERT INTO conversations (user_a, user_b) VALUES (?, ?)', [userA, userB]);
    conv = await db.get('SELECT * FROM conversations WHERE id = ?', [info.lastInsertRowid]);
  }

  sendJson(res, 200, {
    conversation: {
      id: Number(conv.id),
      updatedAt: conv.updated_at,
      unreadCount: 0,
      peer: {
        id: Number(peer.id),
        fullName: peer.full_name,
        university: peer.university || '',
        avatarUrl: peer.avatar_url || '',
        avatarColor: peer.avatar_color || '#ea580c',
        teachSkills: safeJsonParse(peer.teach_skills, []),
        isOnline: events.isOnline(peer.id),
      },
    },
  });
}

async function handleGetMessages(req, res, convIdParam) {
  const convId = parsePositiveInt(convIdParam);
  if (!convId) throw new HttpError(400, 'Invalid conversation ID.');
  const meId = Number(req.authUserId);

  const db = getDb();
  const conv = await db.get('SELECT * FROM conversations WHERE id = ?', [convId]);
  if (!conv || (Number(conv.user_a) !== meId && Number(conv.user_b) !== meId)) {
    throw new HttpError(404, 'Conversation not found.');
  }

  await db.run('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND is_read = 0', [
    convId,
    meId,
  ]);

  const rows = await db.all(
    `SELECT id, conversation_id, sender_id, text, is_read, created_at
     FROM messages
     WHERE conversation_id = ?
     ORDER BY id ASC
     LIMIT 200`,
    [convId]
  );

  const messages = rows.map((m) => ({
    id: Number(m.id),
    conversationId: Number(m.conversation_id),
    senderId: Number(m.sender_id),
    text: m.text,
    isRead: Boolean(m.is_read),
    createdAt: m.created_at,
  }));

  sendJson(res, 200, { messages });
}

async function handleSendMessage(req, res, convIdParam) {
  const convId = parsePositiveInt(convIdParam);
  if (!convId) throw new HttpError(400, 'Invalid conversation ID.');
  const body = await readJsonBody(req);
  const text = cleanString(body.text, 2000);
  if (!text) throw new HttpError(400, 'Message cannot be empty.');

  const meId = Number(req.authUserId);
  const db = getDb();
  const conv = await db.get('SELECT * FROM conversations WHERE id = ?', [convId]);
  if (!conv || (Number(conv.user_a) !== meId && Number(conv.user_b) !== meId)) {
    throw new HttpError(404, 'Conversation not found.');
  }

  const info = await db.run('INSERT INTO messages (conversation_id, sender_id, text, is_read) VALUES (?, ?, ?, 0)', [
    convId,
    meId,
    text,
  ]);
  await db.run("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?", [convId]);

  const [msgRow, sender] = await Promise.all([
    db.get('SELECT * FROM messages WHERE id = ?', [info.lastInsertRowid]),
    db.get('SELECT full_name FROM users WHERE id = ?', [meId]),
  ]);

  const message = {
    id: Number(msgRow.id),
    conversationId: convId,
    senderId: meId,
    senderName: sender?.full_name || 'Member',
    text: msgRow.text,
    isRead: false,
    createdAt: msgRow.created_at,
  };

  const peerId = Number(conv.user_a) === meId ? Number(conv.user_b) : Number(conv.user_a);
  events.emit(peerId, 'chat:message', message);
  events.emit(meId, 'chat:message', message);

  sendJson(res, 201, { message });
}

module.exports = {
  handleListConversations,
  handleStartConversation,
  handleGetMessages,
  handleSendMessage,
};
