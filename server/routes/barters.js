'use strict';

const { getDb } = require('../db/connection');
const { HttpError, sendJson, readJsonBody } = require('../utils/http');
const { cleanString, parsePositiveInt } = require('../utils/validate');
const { createNotification } = require('../utils/users');
const events = require('../utils/events');

async function hydrateBarters(db, rows, authUserId) {
  return Promise.all(
    rows.map(async (r) => {
      const reviewed = Boolean(
        await db.get('SELECT id FROM reviews WHERE barter_id = ? AND reviewer_id = ?', [r.id, authUserId])
      );
      return {
        id: Number(r.id),
        mode: r.mode,
        offeredSkill: r.offered_skill,
        requestedSkill: r.requested_skill,
        hours: Number(r.hours),
        message: r.message,
        scheduleNote: r.schedule_note,
        status: r.status,
        completedBy: r.completed_by ? Number(r.completed_by) : null,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        hasReviewed: reviewed,
        direction: Number(r.requester_id) === Number(authUserId) ? 'outgoing' : 'incoming',
        requester: {
          id: Number(r.requester_id),
          fullName: r.requester_name,
          university: r.requester_university || '',
          avatarUrl: r.requester_avatar || '',
          avatarColor: r.requester_color || '#ea580c',
        },
        recipient: {
          id: Number(r.recipient_id),
          fullName: r.recipient_name,
          university: r.recipient_university || '',
          avatarUrl: r.recipient_avatar || '',
          avatarColor: r.recipient_color || '#18181b',
        },
      };
    })
  );
}

async function handleListBarters(req, res, url) {
  const db = getDb();
  const statusFilter = (url.searchParams.get('status') || '').trim();
  let query = `
    SELECT b.*,
      u1.full_name AS requester_name, u1.university AS requester_university, u1.avatar_url AS requester_avatar, u1.avatar_color AS requester_color,
      u2.full_name AS recipient_name, u2.university AS recipient_university, u2.avatar_url AS recipient_avatar, u2.avatar_color AS recipient_color
    FROM barter_requests b
    JOIN users u1 ON u1.id = b.requester_id
    JOIN users u2 ON u2.id = b.recipient_id
    WHERE (b.requester_id = ? OR b.recipient_id = ?)
  `;
  const params = [req.authUserId, req.authUserId];
  if (statusFilter && ['pending', 'accepted', 'completed', 'declined', 'cancelled'].includes(statusFilter)) {
    query += ' AND b.status = ?';
    params.push(statusFilter);
  }
  query += ' ORDER BY b.updated_at DESC, b.id DESC';

  const rows = await db.all(query, params);
  sendJson(res, 200, { barters: await hydrateBarters(db, rows, req.authUserId) });
}

async function handleCreateBarter(req, res) {
  const body = await readJsonBody(req);
  const recipientId = parsePositiveInt(body.recipientId);
  if (!recipientId) throw new HttpError(400, 'Please select a valid skill partner.');
  if (recipientId === Number(req.authUserId)) {
    throw new HttpError(400, 'You cannot propose a barter with yourself.');
  }

  const mode = body.mode === 'credits' ? 'credits' : 'direct';
  const requestedSkill = cleanString(body.requestedSkill, 60);
  const offeredSkill = mode === 'credits' ? 'Barter Credits' : cleanString(body.offeredSkill, 60);
  const hours = Math.min(10, Math.max(1, parseInt(body.hours, 10) || 1));
  const message = cleanString(body.message, 500);
  const scheduleNote = cleanString(body.scheduleNote, 160);

  if (!requestedSkill) throw new HttpError(400, 'Please specify the skill you want to learn.');
  if (mode === 'direct' && !offeredSkill) {
    throw new HttpError(400, 'Please specify the skill you will teach in exchange.');
  }

  const db = getDb();
  const [requester, recipient] = await Promise.all([
    db.get('SELECT id, full_name FROM users WHERE id = ?', [req.authUserId]),
    db.get('SELECT id, full_name FROM users WHERE id = ?', [recipientId]),
  ]);
  if (!recipient) throw new HttpError(404, 'Selected user does not exist.');

  const barterId = await db.transaction(async (tx) => {
    const dup = await tx.get(
      `SELECT id FROM barter_requests
       WHERE requester_id = ? AND recipient_id = ? AND status = 'pending' AND lower(requested_skill) = lower(?)`,
      [req.authUserId, recipientId, requestedSkill]
    );
    if (dup) {
      throw new HttpError(409, `You already have a pending request with ${recipient.full_name} for ${requestedSkill}.`);
    }

    if (mode === 'credits') {
      const deduct = await tx.run(
        'UPDATE users SET credits = credits - ? WHERE id = ? AND credits >= ?',
        [hours, req.authUserId, hours]
      );
      if (deduct.changes !== 1) {
        const cur = await tx.get('SELECT credits FROM users WHERE id = ?', [req.authUserId]);
        throw new HttpError(
          400,
          `Insufficient Barter Credits. You have ${cur?.credits ?? 0} credit(s), need ${hours}. Try a Direct 1-to-1 Swap instead!`
        );
      }
    }

    const info = await tx.run(
      `INSERT INTO barter_requests (
        requester_id, recipient_id, mode, offered_skill, requested_skill, hours, message, schedule_note, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [req.authUserId, recipientId, mode, offeredSkill, requestedSkill, hours, message, scheduleNote]
    );
    const id = Number(info.lastInsertRowid);

    if (mode === 'credits') {
      await tx.run(
        'INSERT INTO credit_transactions (user_id, barter_id, amount, reason) VALUES (?, ?, ?, ?)',
        [req.authUserId, id, -hours, `Escrowed ${hours} cr for learning ${requestedSkill} from ${recipient.full_name}`]
      );
    }
    return id;
  });

  const summary =
    mode === 'credits'
      ? `${requester.full_name} offered ${hours} Barter Credit(s) to learn ${requestedSkill}.`
      : `${requester.full_name} wants to trade ${offeredSkill} ↔ ${requestedSkill} (${hours} hr).`;

  await createNotification(db, {
    userId: recipientId,
    type: 'barter',
    title: 'New Skill Barter Proposal',
    body: summary,
    link: '/barters',
  });
  events.emit(recipientId, 'barter:updated', { barterId, status: 'pending' });

  const row = await db.get(
    `SELECT b.*,
      u1.full_name AS requester_name, u1.university AS requester_university, u1.avatar_url AS requester_avatar, u1.avatar_color AS requester_color,
      u2.full_name AS recipient_name, u2.university AS recipient_university, u2.avatar_url AS recipient_avatar, u2.avatar_color AS recipient_color
     FROM barter_requests b
     JOIN users u1 ON u1.id = b.requester_id
     JOIN users u2 ON u2.id = b.recipient_id
     WHERE b.id = ?`,
    [barterId]
  );

  sendJson(res, 201, {
    barter: (await hydrateBarters(db, [row], req.authUserId))[0],
    message: 'Barter proposal sent!',
  });
}

async function handleUpdateBarter(req, res, barterIdParam) {
  const barterId = parsePositiveInt(barterIdParam);
  if (!barterId) throw new HttpError(400, 'Invalid barter ID.');

  const body = await readJsonBody(req);
  const action = cleanString(body.action, 20);
  const scheduleNote = body.scheduleNote !== undefined ? cleanString(body.scheduleNote, 160) : null;

  const db = getDb();
  const meId = Number(req.authUserId);
  const actor = await db.get('SELECT full_name FROM users WHERE id = ?', [meId]);

  const { partnerId, barter } = await db.transaction(async (tx) => {
    const current = await tx.get('SELECT * FROM barter_requests WHERE id = ?', [barterId]);
    if (!current) throw new HttpError(404, 'Barter request not found.');

    const isRequester = Number(current.requester_id) === meId;
    const isRecipient = Number(current.recipient_id) === meId;
    if (!isRequester && !isRecipient) {
      throw new HttpError(403, 'You are not a participant in this barter.');
    }

    const otherId = isRequester ? Number(current.recipient_id) : Number(current.requester_id);

    if (action === 'accept') {
      if (!isRecipient) throw new HttpError(403, 'Only the recipient can accept a proposal.');
      const upd = await tx.run(
        `UPDATE barter_requests
         SET status = 'accepted', schedule_note = COALESCE(?, schedule_note), updated_at = datetime('now')
         WHERE id = ? AND status = 'pending'`,
        [scheduleNote, barterId]
      );
      if (upd.changes !== 1) throw new HttpError(409, 'Only pending proposals can be accepted.');
    } else if (action === 'decline') {
      if (!isRecipient) throw new HttpError(403, 'Only the recipient can decline a proposal.');
      const upd = await tx.run(
        "UPDATE barter_requests SET status = 'declined', updated_at = datetime('now') WHERE id = ? AND status = 'pending'",
        [barterId]
      );
      if (upd.changes !== 1) throw new HttpError(409, 'Only pending proposals can be declined.');

      if (current.mode === 'credits') {
        await tx.run('UPDATE users SET credits = credits + ? WHERE id = ?', [current.hours, current.requester_id]);
        await tx.run(
          'INSERT INTO credit_transactions (user_id, barter_id, amount, reason) VALUES (?, ?, ?, ?)',
          [current.requester_id, barterId, current.hours, `Refunded ${current.hours} cr — barter declined`]
        );
      }
    } else if (action === 'cancel') {
      if (!isRequester && current.status === 'pending') {
        throw new HttpError(403, 'Only the proposer can cancel a pending request.');
      }
      const upd = await tx.run(
        "UPDATE barter_requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND status IN ('pending', 'accepted')",
        [barterId]
      );
      if (upd.changes !== 1) throw new HttpError(409, 'This barter can no longer be cancelled.');

      if (current.mode === 'credits') {
        await tx.run('UPDATE users SET credits = credits + ? WHERE id = ?', [current.hours, current.requester_id]);
        await tx.run(
          'INSERT INTO credit_transactions (user_id, barter_id, amount, reason) VALUES (?, ?, ?, ?)',
          [current.requester_id, barterId, current.hours, `Refunded ${current.hours} cr — barter cancelled`]
        );
      }
    } else if (action === 'complete') {
      const upd = await tx.run(
        `UPDATE barter_requests
         SET status = 'completed', completed_by = ?, updated_at = datetime('now')
         WHERE id = ? AND status = 'accepted'`,
        [meId, barterId]
      );
      if (upd.changes !== 1) {
        throw new HttpError(409, 'Only accepted exchanges can be marked completed.');
      }

      if (current.mode === 'credits') {
        await tx.run('UPDATE users SET credits = credits + ? WHERE id = ?', [current.hours, current.recipient_id]);
        await tx.run(
          'INSERT INTO credit_transactions (user_id, barter_id, amount, reason) VALUES (?, ?, ?, ?)',
          [current.recipient_id, barterId, current.hours, `Earned ${current.hours} cr for teaching ${current.requested_skill}`]
        );
      } else {
        await tx.run('UPDATE users SET credits = credits + 1 WHERE id IN (?, ?)', [
          current.requester_id,
          current.recipient_id,
        ]);
        await tx.run(
          'INSERT INTO credit_transactions (user_id, barter_id, amount, reason) VALUES (?, ?, 1, ?)',
          [current.requester_id, barterId, `Completed direct swap: ${current.offered_skill} ↔ ${current.requested_skill}`]
        );
        await tx.run(
          'INSERT INTO credit_transactions (user_id, barter_id, amount, reason) VALUES (?, ?, 1, ?)',
          [current.recipient_id, barterId, `Completed direct swap: ${current.requested_skill} ↔ ${current.offered_skill}`]
        );
      }
    } else if (action === 'schedule') {
      const upd = await tx.run(
        `UPDATE barter_requests SET schedule_note = ?, updated_at = datetime('now')
         WHERE id = ? AND status IN ('pending', 'accepted')`,
        [scheduleNote || '', barterId]
      );
      if (upd.changes !== 1) throw new HttpError(400, 'Cannot update schedule on a closed barter.');
    } else {
      throw new HttpError(400, 'Invalid action. Use accept, decline, cancel, complete, or schedule.');
    }

    return { partnerId: otherId, barter: current };
  });

  if (action === 'accept') {
    await createNotification(db, {
      userId: partnerId,
      type: 'barter',
      title: 'Barter Proposal Accepted!',
      body: `${actor.full_name} accepted your ${barter.requested_skill} exchange. Coordinate your session in Chat!`,
      link: '/barters',
    });
  } else if (action === 'decline') {
    await createNotification(db, {
      userId: partnerId,
      type: 'barter',
      title: 'Barter Proposal Declined',
      body: `${actor.full_name} declined the ${barter.requested_skill} request.`,
      link: '/barters',
    });
  } else if (action === 'cancel') {
    await createNotification(db, {
      userId: partnerId,
      type: 'barter',
      title: 'Barter Cancelled',
      body: `${actor.full_name} cancelled the ${barter.requested_skill} barter.`,
      link: '/barters',
    });
  } else if (action === 'complete') {
    await createNotification(db, {
      userId: partnerId,
      type: 'barter',
      title: 'Skill Barter Completed!',
      body: `${actor.full_name} marked your ${barter.requested_skill} swap complete. Leave a review!`,
      link: '/barters',
    });
  } else if (action === 'schedule' && scheduleNote) {
    await createNotification(db, {
      userId: partnerId,
      type: 'barter',
      title: 'Session Time Updated',
      body: `${actor.full_name} set schedule: ${scheduleNote}`,
      link: '/barters',
    });
  }

  events.emit(partnerId, 'barter:updated', { barterId, action });
  events.emit(meId, 'barter:updated', { barterId, action });

  const updatedRow = await db.get(
    `SELECT b.*,
      u1.full_name AS requester_name, u1.university AS requester_university, u1.avatar_url AS requester_avatar, u1.avatar_color AS requester_color,
      u2.full_name AS recipient_name, u2.university AS recipient_university, u2.avatar_url AS recipient_avatar, u2.avatar_color AS recipient_color
     FROM barter_requests b
     JOIN users u1 ON u1.id = b.requester_id
     JOIN users u2 ON u2.id = b.recipient_id
     WHERE b.id = ?`,
    [barterId]
  );

  sendJson(res, 200, {
    barter: (await hydrateBarters(db, [updatedRow], req.authUserId))[0],
  });
}

module.exports = {
  handleListBarters,
  handleCreateBarter,
  handleUpdateBarter,
};
