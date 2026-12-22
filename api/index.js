'use strict';

const config = require('../server/config');
const { initDb } = require('../server/db/connection');
const { seedDatabase } = require('../server/db/seed');
const { createRequestHandler } = require('../server/app');

let initPromise = null;
const handler = createRequestHandler();

async function ensureReady() {
  if (!initPromise) {
    initPromise = (async () => {
      const db = await initDb();
      if (config.seedDemoData) {
        await seedDatabase(db);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

module.exports = async function vercelHandler(req, res) {
  await ensureReady();
  return handler(req, res);
};
