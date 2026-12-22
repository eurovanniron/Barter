'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanString(val, maxLen = 500) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function normalizeSkillList(input, maxItems = 20) {
  let items = [];
  if (Array.isArray(input)) {
    items = input;
  } else if (typeof input === 'string') {
    items = input.split(',');
  }
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const skill = raw.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!skill) continue;
    const key = skill.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(skill);
    if (out.length >= maxItems) break;
  }
  return out;
}

function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_RE.test(email.trim());
}

function parsePositiveInt(val) {
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function safeJsonParse(str, fallback = []) {
  try {
    const parsed = JSON.parse(str);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

module.exports = {
  cleanString,
  normalizeSkillList,
  isValidEmail,
  parsePositiveInt,
  safeJsonParse,
};
