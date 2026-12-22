'use strict';

const config = require('../server/config');
const { getDb } = require('../server/db/connection');
const { seedDatabase } = require('../server/db/seed');
const { createRequestHandler } = require('../server/app');

let initialized = false;
const handler = createRequestHandler();

module.exports = async function vercelHandler(req, res) {
  if (!initialized) {
    const db = getDb();
    if (config.seedDemoData) {
      seedDatabase(db);
    }
    initialized = true;
  }
  return handler(req, res);
};
