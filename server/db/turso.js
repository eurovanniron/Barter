'use strict';

/**
 * Zero-dependency Turso / libSQL Hrana HTTP v2 client using Node's native fetch().
 * Supports single queries, batched DDL, and interactive baton-based transactions.
 */

function normalizeTursoBaseUrl(rawUrl) {
  let u = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (u.startsWith('libsql://')) u = 'https://' + u.slice('libsql://'.length);
  if (u.startsWith('wss://')) u = 'https://' + u.slice('wss://'.length);
  if (u.startsWith('ws://')) u = 'http://' + u.slice('ws://'.length);
  return u;
}

function encodeArg(value) {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'boolean') return { type: 'integer', value: value ? '1' : '0' };
  if (typeof value === 'bigint') return { type: 'integer', value: value.toString() };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { type: 'null' };
    if (Number.isInteger(value)) return { type: 'integer', value: String(value) };
    return { type: 'float', value };
  }
  if (Buffer.isBuffer(value)) return { type: 'blob', base64: value.toString('base64') };
  return { type: 'text', value: String(value) };
}

function decodeCell(cell) {
  if (!cell || cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  if (cell.type === 'float') return Number(cell.value);
  if (cell.type === 'text') return String(cell.value);
  if (cell.type === 'blob') return Buffer.from(cell.base64 || '', 'base64');
  return cell.value ?? null;
}

function decodeResult(execResult) {
  const cols = (execResult?.cols || []).map((c) => c.name);
  const rows = (execResult?.rows || []).map((rawRow) => {
    const obj = {};
    for (let i = 0; i < cols.length; i++) {
      obj[cols[i]] = decodeCell(rawRow[i]);
    }
    return obj;
  });
  return {
    rows,
    changes: Number(execResult?.affected_row_count || 0),
    lastInsertRowid:
      execResult?.last_insert_rowid !== null && execResult?.last_insert_rowid !== undefined
        ? Number(execResult.last_insert_rowid)
        : 0,
  };
}

function splitSqlStatements(sql) {
  return String(sql)
    .replace(/^\s*--.*$/gm, '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

class TursoClient {
  constructor(url, authToken = '') {
    this.mode = 'turso';
    this.baseUrl = normalizeTursoBaseUrl(url);
    this.authToken = String(authToken || '').trim();
  }

  async _pipeline(requests, { baton = null, baseUrl = null } = {}) {
    const targetBase = normalizeTursoBaseUrl(baseUrl || this.baseUrl);
    const headers = { 'Content-Type': 'application/json' };
    if (this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }

    const res = await fetch(`${targetBase}/v2/pipeline`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ baton, requests }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Turso HTTP ${res.status}: ${text.slice(0, 300)}`);
    }

    const data = await res.json();
    for (const item of data.results || []) {
      if (item.type === 'error') {
        const msg = item.error?.message || 'Turso SQL error';
        const err = new Error(msg);
        err.code = item.error?.code;
        err.baton = data.baton ?? null;
        err.baseUrl = data.base_url || null;
        throw err;
      }
    }
    return data;
  }

  async _execStateless(sql, params = [], { enforceFk = false } = {}) {
    const reqs = [];
    if (enforceFk) {
      reqs.push({ type: 'execute', stmt: { sql: 'PRAGMA foreign_keys = ON' } });
    }
    reqs.push({
      type: 'execute',
      stmt: { sql, args: params.map(encodeArg) },
    });
    reqs.push({ type: 'close' });

    const data = await this._pipeline(reqs);
    const idx = enforceFk ? 1 : 0;
    return decodeResult(data.results[idx]?.response?.result);
  }

  async get(sql, params = []) {
    const res = await this._execStateless(sql, params);
    return res.rows[0];
  }

  async all(sql, params = []) {
    const res = await this._execStateless(sql, params);
    return res.rows;
  }

  async run(sql, params = []) {
    const enforceFk = /^\s*(DELETE|INSERT|UPDATE)\b/i.test(sql);
    const res = await this._execStateless(sql, params, { enforceFk });
    return { changes: res.changes, lastInsertRowid: res.lastInsertRowid };
  }

  async exec(sql) {
    const stmts = splitSqlStatements(sql);
    if (!stmts.length) return;
    const reqs = [
      { type: 'execute', stmt: { sql: 'PRAGMA foreign_keys = ON' } },
      ...stmts.map((s) => ({ type: 'execute', stmt: { sql: s } })),
      { type: 'close' },
    ];
    await this._pipeline(reqs);
  }

  async transaction(fn) {
    let baton = null;
    let stickyUrl = this.baseUrl;

    // Open interactive stream + enable foreign keys + BEGIN IMMEDIATE
    const beginData = await this._pipeline([
      { type: 'execute', stmt: { sql: 'PRAGMA foreign_keys = ON' } },
      { type: 'execute', stmt: { sql: 'BEGIN IMMEDIATE' } },
    ]);
    baton = beginData.baton;
    if (beginData.base_url) stickyUrl = beginData.base_url;

    const execOnStream = async (reqs) => {
      try {
        const d = await this._pipeline(reqs, { baton, baseUrl: stickyUrl });
        baton = d.baton ?? null;
        if (d.base_url) stickyUrl = d.base_url;
        return d;
      } catch (err) {
        if ('baton' in err) baton = err.baton;
        if (err.baseUrl) stickyUrl = err.baseUrl;
        throw err;
      }
    };

    const tx = {
      mode: 'turso',
      get: async (sql, params = []) => {
        const d = await execOnStream([{ type: 'execute', stmt: { sql, args: params.map(encodeArg) } }]);
        return decodeResult(d.results[0]?.response?.result).rows[0];
      },
      all: async (sql, params = []) => {
        const d = await execOnStream([{ type: 'execute', stmt: { sql, args: params.map(encodeArg) } }]);
        return decodeResult(d.results[0]?.response?.result).rows;
      },
      run: async (sql, params = []) => {
        const d = await execOnStream([{ type: 'execute', stmt: { sql, args: params.map(encodeArg) } }]);
        const r = decodeResult(d.results[0]?.response?.result);
        return { changes: r.changes, lastInsertRowid: r.lastInsertRowid };
      },
      exec: async (sql) => {
        const stmts = splitSqlStatements(sql);
        if (!stmts.length) return;
        await execOnStream(stmts.map((s) => ({ type: 'execute', stmt: { sql: s } })));
      },
    };

    try {
      const result = await fn(tx);
      if (baton) {
        await this._pipeline(
          [{ type: 'execute', stmt: { sql: 'COMMIT' } }, { type: 'close' }],
          { baton, baseUrl: stickyUrl }
        );
        baton = null;
      }
      return result;
    } catch (err) {
      if (baton) {
        try {
          await this._pipeline(
            [{ type: 'execute', stmt: { sql: 'ROLLBACK' } }, { type: 'close' }],
            { baton, baseUrl: stickyUrl }
          );
        } catch {
          // ignore rollback error on broken stream
        }
        baton = null;
      }
      throw err;
    }
  }

  close() {
    // Stateless HTTP client — nothing to close
  }
}

module.exports = {
  TursoClient,
  normalizeTursoBaseUrl,
  encodeArg,
  decodeCell,
};
