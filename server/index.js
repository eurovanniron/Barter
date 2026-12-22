'use strict';

const config = require('./config');
const { initDb, closeDb } = require('./db/connection');
const { createAppServer } = require('./app');
const events = require('./utils/events');

let server = null;
let shuttingDown = false;

async function start() {
  const db = await initDb();
  const dbLabel = db.mode === 'turso' ? 'Turso Cloud SQLite' : `Local SQLite (${config.dbPath})`;

  server = createAppServer();
  server.listen(config.port, config.host, () => {
    console.log(`\n  ⚡ Barter v${config.appVersion} — Cashless Skill Exchange Platform`);
    console.log(`  ➜ Address:  http://${config.host}:${config.port}`);
    console.log(`  ➜ Database: ${dbLabel}`);
    console.log(`  ➜ Mode:     ${config.isProduction ? 'production' : 'development'}\n`);
  });
}

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[Barter] Received ${signal}, shutting down cleanly...`);
  events.closeAll();
  if (server) {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(0);
    }, 5000).unref();
  } else {
    closeDb();
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => {
  console.error('[Barter UnhandledRejection]', err);
});

start().catch((err) => {
  console.error('[Barter] Fatal startup error:', err);
  process.exit(1);
});
