'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const pkg = require('../package.json');

const ROOT_DIR = path.resolve(__dirname, '..');
const IS_VERCEL = Boolean(process.env.VERCEL);
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER) || IS_VERCEL;

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

function resolveJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if (IS_PRODUCTION && process.env.NODE_ENV !== 'test') {
    console.warn('[Barter WARNING] JWT_SECRET environment variable is missing or shorter than 16 chars.');
  }
  const secretFile = IS_VERCEL
    ? '/tmp/.barter_jwt_secret'
    : path.join(ROOT_DIR, 'data', '.jwt_secret');
  try {
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    if (fs.existsSync(secretFile)) {
      return fs.readFileSync(secretFile, 'utf8').trim();
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

function resolveDbPath() {
  if (process.env.DB_PATH) {
    return path.resolve(ROOT_DIR, process.env.DB_PATH);
  }
  if (IS_VERCEL) {
    return '/tmp/barter.db';
  }
  return path.join(ROOT_DIR, 'data', 'barter.db');
}

const config = {
  appVersion: pkg.version || '2.0.0',
  rootDir: ROOT_DIR,
  publicDir: path.join(ROOT_DIR, 'public'),
  port: Number(process.env.PORT) || 5000,
  // Cloud hosts (Render, Koyeb, Railway, Docker) require binding to 0.0.0.0
  host: process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1'),
  dbPath: resolveDbPath(),
  tursoUrl: (process.env.TURSO_DATABASE_URL || '').trim(),
  tursoAuthToken: (process.env.TURSO_AUTH_TOKEN || '').trim(),
  jwtSecret: resolveJwtSecret(),
  tokenTtlSeconds: 60 * 60 * 24 * 7, // 7 days
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@barter.app').trim().toLowerCase(),
  adminPassword: (process.env.ADMIN_PASSWORD || '').trim(),
  isVercel: IS_VERCEL,
  isProduction: IS_PRODUCTION,
};

module.exports = config;
