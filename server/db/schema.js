'use strict';

const { verifyPassword } = require('../utils/crypto');

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  university TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  availability TEXT NOT NULL DEFAULT 'Weekends & Evenings',
  avatar_url TEXT NOT NULL DEFAULT '',
  avatar_color TEXT NOT NULL DEFAULT '#ea580c',
  teach_skills TEXT NOT NULL DEFAULT '[]',
  learn_skills TEXT NOT NULL DEFAULT '[]',
  credits INTEGER NOT NULL DEFAULT 3,
  is_verified INTEGER NOT NULL DEFAULT 1,
  is_admin INTEGER NOT NULL DEFAULT 0,
  token_version INTEGER NOT NULL DEFAULT 1,
  signup_ip TEXT NOT NULL DEFAULT '',
  last_ip TEXT NOT NULL DEFAULT '',
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS barter_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'direct' CHECK(mode IN ('direct', 'credits')),
  offered_skill TEXT NOT NULL DEFAULT '',
  requested_skill TEXT NOT NULL,
  hours INTEGER NOT NULL DEFAULT 1 CHECK(hours >= 1 AND hours <= 10),
  message TEXT NOT NULL DEFAULT '',
  schedule_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'completed', 'declined', 'cancelled')),
  completed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  barter_id INTEGER REFERENCES barter_requests(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  barter_id INTEGER REFERENCES barter_requests(id) ON DELETE SET NULL,
  reviewer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
  skill_tag TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(barter_id, reviewer_id)
);

CREATE TABLE IF NOT EXISTS competitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  organizer TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'hackathon' CHECK(category IN ('hackathon', 'startup', 'competition', 'design', 'coding')),
  description TEXT NOT NULL,
  prize TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT 'Online / Campus',
  deadline TEXT NOT NULL,
  event_date TEXT NOT NULL DEFAULT '',
  max_team_size INTEGER NOT NULL DEFAULT 4,
  tags TEXT NOT NULL DEFAULT '[]',
  external_url TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS competition_bookmarks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, competition_id)
);

CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'hackathon' CHECK(type IN ('hackathon', 'startup', 'competition', 'project')),
  competition_id INTEGER REFERENCES competitions(id) ON DELETE SET NULL,
  competition_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  skills_needed TEXT NOT NULL DEFAULT '[]',
  max_size INTEGER NOT NULL DEFAULT 4 CHECK(max_size >= 2 AND max_size <= 20),
  deadline TEXT NOT NULL DEFAULT '',
  university TEXT NOT NULL DEFAULT '',
  require_portfolio INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'full', 'closed')),
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'Member',
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (team_id, user_id)
);

CREATE TABLE IF NOT EXISTS team_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_role TEXT NOT NULL DEFAULT '',
  pitch TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(team_id, user_id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_a INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_a, user_b)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'system',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '/dashboard',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS page_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_address TEXT NOT NULL,
  visitor_id TEXT NOT NULL DEFAULT '',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  path TEXT NOT NULL DEFAULT '/',
  referrer TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  device_type TEXT NOT NULL DEFAULT 'desktop',
  os TEXT NOT NULL DEFAULT '',
  browser TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_downloads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_address TEXT NOT NULL,
  visitor_id TEXT NOT NULL DEFAULT '',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  platform TEXT NOT NULL DEFAULT 'unknown',
  event_type TEXT NOT NULL DEFAULT 'install',
  source TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  browser TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS site_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewer_name TEXT NOT NULL,
  reviewer_email TEXT NOT NULL DEFAULT '',
  reviewer_role TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL,
  ip_address TEXT NOT NULL DEFAULT '',
  admin_reply TEXT NOT NULL DEFAULT '',
  admin_replied_at TEXT NOT NULL DEFAULT '',
  admin_replied_by TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published', 'hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_barter_requester ON barter_requests(requester_id);
CREATE INDEX IF NOT EXISTS idx_barter_recipient ON barter_requests(recipient_id);
CREATE INDEX IF NOT EXISTS idx_barter_status ON barter_requests(status);
CREATE INDEX IF NOT EXISTS idx_reviews_reviewee ON reviews(reviewee_id);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_teams_status ON teams(status, is_public);
CREATE INDEX IF NOT EXISTS idx_page_views_created ON page_views(created_at);
CREATE INDEX IF NOT EXISTS idx_page_views_ip ON page_views(ip_address, created_at);
CREATE INDEX IF NOT EXISTS idx_page_views_visitor ON page_views(visitor_id);
CREATE INDEX IF NOT EXISTS idx_app_downloads_created ON app_downloads(created_at);
CREATE INDEX IF NOT EXISTS idx_app_downloads_ip ON app_downloads(ip_address);
CREATE INDEX IF NOT EXISTS idx_site_reviews_status ON site_reviews(status, created_at);
`;

const LEGACY_DEMO_EMAILS = [
  'rahim@buet.ac.bd',
  'sadia@du.ac.bd',
  'tanvir@buet.ac.bd',
  'nusrat@nsu.edu',
  'farhan@bracu.ac.bd',
  'tasnim@iut-dhaka.edu',
  'mehedi@kuet.ac.bd',
  'rafiq@nu.ac.bd',
];

async function runMigrations(db) {
  // 1) Add new columns safely for existing databases created prior to v2.2
  const cols = await db.all('PRAGMA table_info(users)');
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('token_version')) {
    await db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1');
  }
  if (!colNames.has('is_admin')) {
    await db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
  }
  if (!colNames.has('signup_ip')) {
    await db.exec("ALTER TABLE users ADD COLUMN signup_ip TEXT NOT NULL DEFAULT ''");
  }
  if (!colNames.has('last_ip')) {
    await db.exec("ALTER TABLE users ADD COLUMN last_ip TEXT NOT NULL DEFAULT ''");
  }

  // 2) One-time surgical purge of legacy seeded demo accounts (only if still using demo password)
  const purged = await db.get("SELECT value FROM app_meta WHERE key = 'demo_purged_v1'");
  if (!purged) {
    const placeholders = LEGACY_DEMO_EMAILS.map(() => '?').join(', ');
    const candidates = await db.all(
      `SELECT id, email, password_hash FROM users WHERE lower(email) IN (${placeholders})`,
      LEGACY_DEMO_EMAILS
    );
    const confirmedIds = candidates
      .filter((u) => verifyPassword('barter123', u.password_hash))
      .map((u) => Number(u.id));

    await db.transaction(async (tx) => {
      for (const uid of confirmedIds) {
        // Clean seeded competitions (ON DELETE SET NULL on competitions.created_by)
        await tx.run('DELETE FROM competitions WHERE created_by = ?', [uid]);
        // Deleting user cascades barters, credit_transactions, reviews, teams, messages, notifications
        await tx.run('DELETE FROM users WHERE id = ?', [uid]);
      }
      await tx.run(
        "INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('demo_purged_v1', ?, datetime('now'))",
        [String(confirmedIds.length)]
      );
    });

    if (confirmedIds.length > 0 && process.env.NODE_ENV !== 'test') {
      console.log(`[Barter] Purged ${confirmedIds.length} legacy demo account(s) for clean production start.`);
    }
  }
}

async function initSchema(db) {
  await db.exec(SCHEMA_SQL);
  await runMigrations(db);
}

module.exports = { initSchema, SCHEMA_SQL };
