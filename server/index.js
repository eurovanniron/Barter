'use strict';

const config = require('./config');
const { getDb, closeDb } = require('./db/connection');
const { seedDatabase } = require('./db/seed');
const { createAppServer } = require('./app');
const events = require('./utils/events');

const db = getDb();
if (config.seedDemoData) {
  const seeded = seedDatabase(db);
  if (seeded) {
    console.log('[Barter] Seeded SQLite database with initial campus demo data.');
  }
}

const server = createAppServer();

server.listen(config.port, config.host, () => {
  console.log(`\n  ⚡ Barter — Cashless Skill Exchange Platform`);
  console.log(`  ➜ Local:   http://${config.host}:${config.port}`);
  console.log(`  ➜ Demo:    rahim@buet.ac.bd / barter123\n`);
});

function shutdown(signal) {
  console.log(`\n[Barter] Received ${signal}, shutting down cleanly...`);
  events.closeAll();
  server.close(() => {
    closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
