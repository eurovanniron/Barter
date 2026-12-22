'use strict';

const config = require('./config');
const { initDb, closeDb } = require('./db/connection');
const { seedDatabase } = require('./db/seed');
const { createAppServer } = require('./app');
const events = require('./utils/events');

let server = null;

async function start() {
  const db = await initDb();
  const dbLabel = db.mode === 'turso' ? 'Turso Cloud SQLite (permanent)' : `Local SQLite (${config.dbPath})`;
  console.log(`[Barter] Database ready: ${dbLabel}`);

  if (config.seedDemoData) {
    const seeded = await seedDatabase(db);
    if (seeded) {
      console.log(`[Barter] Seeded ${db.mode} database with initial campus demo data.`);
    }
  }

  server = createAppServer();
  server.listen(config.port, config.host, () => {
    console.log(`\n  ⚡ Barter — Cashless Skill Exchange Platform`);
    console.log(`  ➜ Local:    http://${config.host}:${config.port}`);
    console.log(`  ➜ Database: ${dbLabel}`);
    console.log(`  ➜ Demo:     rahim@buet.ac.bd / barter123\n`);
  });
}

function shutdown(signal) {
  console.log(`\n[Barter] Received ${signal}, shutting down cleanly...`);
  events.closeAll();
  if (server) {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  } else {
    closeDb();
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start().catch((err) => {
  console.error('[Barter] Fatal startup error:', err);
  process.exit(1);
});
