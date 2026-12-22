'use strict';

const { safeJsonParse } = require('./validate');
const events = require('./events');

function getUserStats(db, userId) {
  const reviewRow = db.prepare(`
    SELECT COUNT(*) AS review_count, COALESCE(AVG(rating), 0) AS avg_rating
    FROM reviews WHERE reviewee_id = ?
  `).get(userId);

  const completedRow = db.prepare(`
    SELECT COUNT(*) AS completed_barters
    FROM barter_requests
    WHERE status = 'completed' AND (requester_id = ? OR recipient_id = ?)
  `).get(userId, userId);

  const teamsRow = db.prepare(`
    SELECT COUNT(*) AS team_count FROM team_members WHERE user_id = ?
  `).get(userId);

  const completedBarters = Number(completedRow?.completed_barters || 0);
  const reviewCount = Number(reviewRow?.review_count || 0);
  const avgRating = reviewCount > 0 ? Math.round(Number(reviewRow.avg_rating) * 10) / 10 : 0;
  const teamCount = Number(teamsRow?.team_count || 0);

  const badges = [];
  if (completedBarters >= 1) {
    badges.push({ id: 'first-barter', label: 'First Barter', icon: 'repeat', tone: 'emerald' });
  }
  if (avgRating >= 4.5 && reviewCount >= 1) {
    badges.push({ id: 'top-mentor', label: '5★ Mentor', icon: 'star', tone: 'amber' });
  }
  if (teamCount >= 1) {
    badges.push({ id: 'team-builder', label: 'Team Builder', icon: 'users', tone: 'cyan' });
  }
  if (completedBarters >= 3) {
    badges.push({ id: 'barter-pro', label: 'Barter Pro', icon: 'award', tone: 'violet' });
  }

  return {
    completedBarters,
    reviewCount,
    avgRating,
    teamCount,
    badges,
  };
}

function serializeUser(db, row, { includeEmail = false, includeStats = true } = {}) {
  if (!row) return null;
  const teachSkills = safeJsonParse(row.teach_skills, []);
  const learnSkills = safeJsonParse(row.learn_skills, []);
  const stats = includeStats ? getUserStats(db, row.id) : undefined;
  const base = {
    id: Number(row.id),
    fullName: row.full_name,
    university: row.university || '',
    department: row.department || '',
    bio: row.bio || '',
    availability: row.availability || '',
    avatarUrl: row.avatar_url || '',
    avatarColor: row.avatar_color || '#10f5a0',
    teachSkills,
    learnSkills,
    credits: Number(row.credits ?? 3),
    isVerified: Boolean(row.is_verified),
    isOnline: events.isOnline(row.id),
    createdAt: row.created_at,
  };
  if (includeEmail) {
    base.email = row.email;
  }
  if (stats) {
    base.stats = stats;
  }
  return base;
}

function skillMatches(a, b) {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

/**
 * Computes cashless barter compatibility between currentUser and candidateUser.
 */
function computeSkillMatch(me, candidate) {
  const myTeach = me.teachSkills || [];
  const myLearn = me.learnSkills || [];
  const theirTeach = candidate.teachSkills || [];
  const theirLearn = candidate.learnSkills || [];

  const theyTeachMe = theirTeach.filter((s) => myLearn.some((m) => skillMatches(s, m)));
  const iTeachThem = myTeach.filter((s) => theirLearn.some((t) => skillMatches(s, t)));

  const isMutual = theyTeachMe.length > 0 && iTeachThem.length > 0;

  let score = 20;
  if (isMutual) score += 45;
  score += Math.min(theyTeachMe.length * 14, 28);
  score += Math.min(iTeachThem.length * 10, 20);
  if (me.university && candidate.university && me.university.toLowerCase() === candidate.university.toLowerCase()) {
    score += 8;
  }
  if (candidate.stats && candidate.stats.avgRating >= 4.5) {
    score += 5;
  }
  score = Math.min(99, score);

  return {
    score,
    isMutual,
    theyTeachMe,
    iTeachThem,
  };
}

function createNotification(db, { userId, type = 'system', title, body, link = '/dashboard' }) {
  const info = db.prepare(`
    INSERT INTO notifications (user_id, type, title, body, link, is_read)
    VALUES (?, ?, ?, ?, ?, 0)
  `).run(userId, type, title, body, link);

  const notif = db.prepare('SELECT * FROM notifications WHERE id = ?').get(info.lastInsertRowid);
  events.emit(userId, 'notification', {
    id: Number(notif.id),
    type: notif.type,
    title: notif.title,
    body: notif.body,
    link: notif.link,
    isRead: false,
    createdAt: notif.created_at,
  });
  return notif;
}

module.exports = {
  getUserStats,
  serializeUser,
  computeSkillMatch,
  createNotification,
};
