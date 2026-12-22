'use strict';

const { initDb } = require('../server/db/connection');
const { createRequestHandler } = require('../server/app');

let initPromise = null;
const handler = createRequestHandler();

async function ensureReady() {
  if (!initPromise) {
    initPromise = initDb().catch((err) => {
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
