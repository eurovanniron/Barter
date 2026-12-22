'use strict';

/**
 * Lightweight Server-Sent Events (SSE) hub keyed by userId.
 * Enables real-time chat messages, barter updates, and live notifications
 * without external dependencies.
 */
class EventHub {
  constructor() {
    /** @type {Map<number, Set<import('node:http').ServerResponse>>} */
    this.clients = new Map();
  }

  subscribe(userId, res) {
    const id = Number(userId);
    if (!this.clients.has(id)) {
      this.clients.set(id, new Set());
    }
    this.clients.get(id).add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    res.on('close', () => {
      clearInterval(heartbeat);
      const set = this.clients.get(id);
      if (set) {
        set.delete(res);
        if (set.size === 0) this.clients.delete(id);
      }
    });
  }

  emit(userId, event, data) {
    const set = this.clients.get(Number(userId));
    if (!set || set.size === 0) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        set.delete(res);
      }
    }
  }

  isOnline(userId) {
    const set = this.clients.get(Number(userId));
    return Boolean(set && set.size > 0);
  }

  closeAll() {
    for (const set of this.clients.values()) {
      for (const res of set) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
    }
    this.clients.clear();
  }
}

module.exports = new EventHub();
