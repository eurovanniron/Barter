'use strict';

const { HttpError } = require('./http');

/**
 * Zero-dependency sliding-window rate limiter keyed by IP or arbitrary key.
 */
class RateLimiter {
  constructor() {
    /** @type {Map<string, number[]>} */
    this.hits = new Map();
  }

  checkKey(key, { maxRequests = 30, windowMs = 60_000 } = {}) {
    if (process.env.NODE_ENV === 'test') return;
    const now = Date.now();
    const cutoff = now - windowMs;

    const list = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    if (list.length >= maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));
      const err = new HttpError(429, 'Too many requests. Please wait a moment and try again.');
      err.retryAfter = retryAfter;
      throw err;
    }
    list.push(now);
    this.hits.set(key, list);

    if (this.hits.size > 4000) {
      for (const [k, v] of this.hits) {
        const recent = v.filter((ts) => ts > cutoff);
        if (recent.length === 0) this.hits.delete(k);
        else this.hits.set(k, recent);
      }
    }
  }

  check(req, bucket, options = {}) {
    const forwarded = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ip = forwarded || req.socket?.remoteAddress || 'local';
    this.checkKey(`${bucket}:${ip}`, options);
  }
}

module.exports = new RateLimiter();
