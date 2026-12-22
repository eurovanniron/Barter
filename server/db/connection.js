'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');
const { initSchema } = require('./schema');
const { TursoClient } = require('./turso');

/**
 * Local SQLite wrapper exposing the exact same async interface as TursoClient.
 */
class LocalSqliteClient {
  constructor(dbPath) {
    this.mode = 'sqlite';
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.raw = new DatabaseSync(dbPath);
    this.raw.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.raw.exec('PRAGMA journal_mode = WAL;');
      this.raw.exec('PRAGMA busy_timeout = 5000;');
    }
    // Serialize async transactions cleanly so interleaved awaits never nest BEGIN
    this._txQueue = Promise.resolve();
  }

  async get(sql, params = []) {
    return this.raw.prepare(sql).get(...params);
  }

  async all(sql, params = []) {
    return this.raw.prepare(sql).all(...params);
  }

  async run(sql, params = []) {
    const info = this.raw.prepare(sql).run(...params);
    return {
      changes: Number(info.changes || 0),
      lastInsertRowid: Number(info.lastInsertRowid || 0),
    };
  }

  async exec(sql) {
    this.raw.exec(sql);
  }

  async transaction(fn) {
    const run = async () => {
      this.raw.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(this);
        this.raw.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          this.raw.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }
    };
    const next = this._txQueue.then(run, run);
    this._txQueue = next.catch(() => {});
    return next;
  }

  close() {
    if (this.raw) {
      this.raw.close();
      this.raw = null;
    }
  }
}

let dbInstance = null;
let readyPromise = null;

async function createDatabase({ dbPath = config.dbPath, tursoUrl = config.tursoUrl, tursoAuthToken = config.tursoAuthToken } = {}) {
  const client = tursoUrl
    ? new TursoClient(tursoUrl, tursoAuthToken)
    : new LocalSqliteClient(dbPath);
  await initSchema(client);
  return client;
}

async function initDb() {
  if (dbInstance) return dbInstance;
  if (!readyPromise) {
    readyPromise = createDatabase()
      .then((db) => {
        dbInstance = db;
        return db;
      })
      .catch((err) => {
        readyPromise = null;
        throw err;
      });
  }
  return readyPromise;
}

function getDb() {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call await initDb() at startup.');
  }
  return dbInstance;
}

function setDb(db) {
  dbInstance = db;
  readyPromise = Promise.resolve(db);
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    readyPromise = null;
  }
}

module.exports = {
  LocalSqliteClient,
  TursoClient,
  createDatabase,
  initDb,
  getDb,
  setDb,
  closeDb,
};
