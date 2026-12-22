'use strict';

const { getDb } = require('../db/connection');
const { HttpError, sendJson, readJsonBody } = require('../utils/http');
const { cleanString, parsePositiveInt } = require('../utils/validate');
const { createNotification } = require('../utils/users');

async function handleCreateReview(req, res) {
  const body = await readJsonBody(req);
  const barterId = parsePositiveInt(body.barterId);
  const rating = parseInt(body.rating, 10);
  const comment = cleanString(body.comment, 500);

  if (!barterId) throw new HttpError(400, 'Valid barter ID is required.');
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, 'Rating must be between 1 and 5 stars.');
  }

  const db = getDb();
  const barter = await db.get('SELECT * FROM barter_requests WHERE id = ?', [barterId]);
  if (!barter) throw new HttpError(404, 'Barter not found.');
  if (barter.status !== 'completed') {
    throw new HttpError(400, 'You can only review completed barters.');
  }

  const meId = Number(req.authUserId);
  const isRequester = Number(barter.requester_id) === meId;
  const isRecipient = Number(barter.recipient_id) === meId;
  if (!isRequester && !isRecipient) {
    throw new HttpError(403, 'You were not part of this barter.');
  }

  const revieweeId = isRequester ? Number(barter.recipient_id) : Number(barter.requester_id);
  const skillTag = isRequester
    ? barter.requested_skill
    : (barter.mode === 'direct' ? barter.offered_skill : barter.requested_skill);

  const existing = await db.get('SELECT id FROM reviews WHERE barter_id = ? AND reviewer_id = ?', [barterId, meId]);
  if (existing) throw new HttpError(409, 'You already reviewed this barter session.');

  const info = await db.run(
    'INSERT INTO reviews (barter_id, reviewer_id, reviewee_id, rating, skill_tag, comment) VALUES (?, ?, ?, ?, ?, ?)',
    [barterId, meId, revieweeId, rating, skillTag, comment]
  );

  const reviewer = await db.get('SELECT full_name FROM users WHERE id = ?', [meId]);
  await createNotification(db, {
    userId: revieweeId,
    type: 'review',
    title: `New ${rating}★ Review from ${reviewer.full_name}`,
    body: comment || `${reviewer.full_name} rated your ${skillTag} session ${rating}/5.`,
    link: '/profile',
  });

  sendJson(res, 201, {
    review: {
      id: Number(info.lastInsertRowid),
      barterId,
      rating,
      skillTag,
      comment,
    },
    message: 'Review submitted! Thank you for strengthening the Barter community.',
  });
}

module.exports = {
  handleCreateReview,
};
