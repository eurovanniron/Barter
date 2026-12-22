'use strict';

const { HttpError } = require('./http');

/**
 * Simple zero-dependency sliding-window rate limiter keyed by IP + bucket.
 */
class RateLimiter {
  constructor() {
    /** @type {Map<string, number[]>} */
    this.hits = new Map();
  }

  check(req, bucket, { maxRequests = 30, windowMs = 60_000 } = {}) {
    if (process.env.NODE_ENV === 'test') return;
    const forwarded = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ip = forwarded || req.socket?.remoteAddress || 'local';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    const list = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    if (list.length >= maxRequests) {
      throw new HttpError(429, 'Too many requests. Please wait a moment and try again.');
    }
    list.push(now);
    this.hits.set(key, list);

    // Occasional cleanup to prevent unbounded memory growth
    if (this.hits.size > 2000) {
      for (const [k, v] of this.hits) {
        const recent = v.filter((ts) => ts > cutoff);
        if (recent.length === 0) this.hits.delete(k);
        else this.hits.set(k, recent);
      }
    }
  }
}

module.exports = new RateLimiter();
