'use strict';

process.env.NODE_ENV = 'test';

const http = require('node:http');
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { LocalSqliteClient, createDatabase, setDb, closeDb } = require('../server/db/connection');
const { initSchema } = require('../server/db/schema');
const { normalizeTursoBaseUrl } = require('../server/db/turso');
const { hashPassword } = require('../server/utils/crypto');
const { createAppServer } = require('../server/app');
const events = require('../server/utils/events');

let server;
let baseUrl;

async function req(path, { method = 'GET', body, token, headers: extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const ct = res.headers.get('content-type') || '';
  const data = method === 'HEAD' ? '' : ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, headers: res.headers, data };
}

/**
 * In-process mock Turso Hrana HTTP v2 (/v2/pipeline) server
 * with Bearer auth validation, tagged value encoding/decoding, and baton rotation.
 */
function createMockTursoServer(expectedToken) {
  const rawDb = new DatabaseSync(':memory:');
  let activeBaton = null;
  let batonSeq = 0;

  function decodeArg(arg) {
    if (!arg || arg.type === 'null') return null;
    if (arg.type === 'integer') return Number(arg.value);
    if (arg.type === 'float') return Number(arg.value);
    if (arg.type === 'text') return String(arg.value);
    if (arg.type === 'blob') return Buffer.from(arg.base64 || '', 'base64');
    return null;
  }

  function encodeCell(val) {
    if (val === null || val === undefined) return { type: 'null' };
    if (typeof val === 'number') {
      return Number.isInteger(val) ? { type: 'integer', value: String(val) } : { type: 'float', value: val };
    }
    if (typeof val === 'bigint') return { type: 'integer', value: val.toString() };
    if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
      return { type: 'blob', base64: Buffer.from(val).toString('base64') };
    }
    return { type: 'text', value: String(val) };
  }

  const srv = http.createServer((rq, rs) => {
    if (rq.method !== 'POST' || rq.url !== '/v2/pipeline') {
      rs.writeHead(404);
      rs.end('Not found');
      return;
    }
    if (rq.headers.authorization !== `Bearer ${expectedToken}`) {
      rs.writeHead(401, { 'Content-Type': 'text/plain' });
      rs.end('Unauthorized');
      return;
    }

    const chunks = [];
    rq.on('data', (c) => chunks.push(c));
    rq.on('end', () => {
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (payload.baton !== null && payload.baton !== undefined) {
        if (payload.baton !== activeBaton) {
          rs.writeHead(400, { 'Content-Type': 'text/plain' });
          rs.end('Invalid baton');
          return;
        }
      }

      const results = [];
      let closed = false;

      for (const item of payload.requests || []) {
        if (item.type === 'close') {
          closed = true;
          results.push({ type: 'ok', response: { type: 'close' } });
          continue;
        }
        if (item.type === 'execute') {
          const sql = item.stmt.sql;
          const args = (item.stmt.args || []).map(decodeArg);
          try {
            const stmt = rawDb.prepare(sql);
            const isQuery =
              /^\s*(SELECT|PRAGMA\s+\w+\s*(\(|$)|WITH|EXPLAIN)/i.test(sql) || /\bRETURNING\b/i.test(sql);
            if (isQuery && !/^\s*PRAGMA\s+\w+\s*=/i.test(sql)) {
              const rows = stmt.all(...args);
              const colNames = rows.length ? Object.keys(rows[0]) : [];
              results.push({
                type: 'ok',
                response: {
                  type: 'execute',
                  result: {
                    cols: colNames.map((name) => ({ name })),
                    rows: rows.map((r) => colNames.map((c) => encodeCell(r[c]))),
                    affected_row_count: 0,
                    last_insert_rowid: null,
                  },
                },
              });
            } else {
              const info = stmt.run(...args);
              results.push({
                type: 'ok',
                response: {
                  type: 'execute',
                  result: {
                    cols: [],
                    rows: [],
                    affected_row_count: Number(info.changes || 0),
                    last_insert_rowid: info.lastInsertRowid ? String(info.lastInsertRowid) : null,
                  },
                },
              });
            }
          } catch (err) {
            results.push({
              type: 'error',
              error: { message: err.message, code: 'SQL_ERROR' },
            });
          }
        }
      }

      activeBaton = closed ? null : `baton-${++batonSeq}`;
      rs.writeHead(200, { 'Content-Type': 'application/json' });
      rs.end(JSON.stringify({ baton: activeBaton, base_url: null, results }));
    });
  });

  return {
    server: srv,
    rawDb,
    close: async () => {
      await new Promise((resolve) => srv.close(resolve));
      rawDb.close();
    },
  };
}

test.before(async () => {
  const db = await createDatabase({ dbPath: ':memory:', tursoUrl: '', tursoAuthToken: '' });
  setDb(db);
  server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  events.closeAll();
  await new Promise((resolve) => server.close(resolve));
  closeDb();
});

test('Production baseline: empty DB start, no demo endpoint, security headers, ETag/304, robots.txt & HEAD health', async () => {
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.database, 'sqlite');
  assert.ok(health.data.version);
  assert.equal(health.headers.get('x-frame-options'), 'DENY');
  assert.match(health.headers.get('content-security-policy') || '', /default-src 'self'/);

  // HEAD /api/health works for uptime monitors
  const headHealth = await req('/api/health', { method: 'HEAD' });
  assert.equal(headHealth.status, 200);

  // Demo login endpoint is permanently removed (404)
  const demoRemoved = await req('/api/auth/demo', { method: 'POST' });
  assert.equal(demoRemoved.status, 404);

  // Starts clean with 0 seeded fake users
  const stats = await req('/api/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.data.stats.students, 0);
  assert.equal(stats.data.featuredPeers.length, 0);

  const pulse = await req('/api/pulse');
  assert.equal(pulse.status, 200);
  assert.equal(pulse.data.summary.totalMembers, 0);

  // Static ETag + 304 + SEO robots.txt
  const home = await req('/');
  assert.equal(home.status, 200);
  assert.match(home.data, /og:title/);
  const etag = home.headers.get('etag');
  assert.ok(etag);
  const notMod = await req('/', { headers: { 'If-None-Match': etag } });
  assert.equal(notMod.status, 304);

  const robots = await req('/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.data, /Disallow: \/api\//);

  const legacy = await req('/login.html');
  assert.equal(legacy.status, 302);
  assert.equal(legacy.headers.get('location'), '/login');
});

test('Auth, password policy, token revocation on password change & logout-all, CSRF check & smart matching', async () => {
  // Rejects short passwords (< 8 chars)
  const weak = await req('/api/auth/register', {
    method: 'POST',
    body: { fullName: 'Short Pass', email: 'short@du.ac.bd', password: 'short' },
  });
  assert.equal(weak.status, 400);

  // Register Peer 1 (Ayesha)
  const regAyesha = await req('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Ayesha Rahman',
      email: 'ayesha@sust.edu',
      password: 'Password123!',
      university: 'SUST',
      department: 'CSE',
      teachSkills: ['React', 'JavaScript'],
      learnSkills: ['Figma', 'Public Speaking'],
    },
  });
  assert.equal(regAyesha.status, 201);
  assert.equal(regAyesha.data.user.credits, 3);
  const ayeshaToken1 = regAyesha.data.token;

  // Register Peer 2 (Rafiq from National University)
  const regRafiq = await req('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Rafiq Islam',
      email: 'rafiq@nu.ac.bd',
      password: 'Password456!',
      university: 'National University (NU)',
      department: 'BBA',
      teachSkills: ['Figma', 'Graphic Design'],
      learnSkills: ['React', 'Python'],
    },
  });
  assert.equal(regRafiq.status, 201);

  // Duplicate email rejected
  const dup = await req('/api/auth/register', {
    method: 'POST',
    body: { fullName: 'Dup', email: 'ayesha@sust.edu', password: 'Password123!' },
  });
  assert.equal(dup.status, 409);

  // Cross-origin cookie request rejected (CSRF defense)
  const csrf = await req('/api/users/me', {
    method: 'PUT',
    headers: { Cookie: `barter_token=${ayeshaToken1}`, Origin: 'https://evil.example' },
    body: { bio: 'hacked' },
  });
  assert.equal(csrf.status, 403);

  // Second login issues another valid session token
  const login2 = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'ayesha@sust.edu', password: 'Password123!' },
  });
  assert.equal(login2.status, 200);
  const ayeshaToken2 = login2.data.token;

  // Password change revokes old session tokens and returns a fresh valid token
  const chPass = await req('/api/auth/password', {
    method: 'PUT',
    token: ayeshaToken2,
    body: { currentPassword: 'Password123!', newPassword: 'NewPassword789!' },
  });
  assert.equal(chPass.status, 200);
  const ayeshaTokenFresh = chPass.data.token;
  assert.ok(ayeshaTokenFresh);

  // Old token from Device 1 is IMMEDIATELY invalidated (401)
  const revokedCheck = await req('/api/auth/me', { token: ayeshaToken1 });
  assert.equal(revokedCheck.status, 401);

  // Fresh token works
  const freshCheck = await req('/api/auth/me', { token: ayeshaTokenFresh });
  assert.equal(freshCheck.status, 200);

  // Logout-all revokes even the fresh token
  const logoutAll = await req('/api/auth/logout-all', { method: 'POST', token: ayeshaTokenFresh });
  assert.equal(logoutAll.status, 200);
  const afterLogoutAll = await req('/api/auth/me', { token: ayeshaTokenFresh });
  assert.equal(afterLogoutAll.status, 401);

  // Sign back in with new password and verify smart mutual match with Rafiq
  const reLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'ayesha@sust.edu', password: 'NewPassword789!' },
  });
  assert.equal(reLogin.status, 200);
  const token = reLogin.data.token;

  const upd = await req('/api/users/me', {
    method: 'PUT',
    token,
    body: { bio: 'Excited to swap React for Figma!', teachSkills: ['React', 'JavaScript', 'CSS'] },
  });
  assert.equal(upd.status, 200);

  const matches = await req('/api/users/matches?mutual=true', { token });
  assert.equal(matches.status, 200);
  const rafiqMatch = matches.data.peers.find((p) => p.fullName === 'Rafiq Islam');
  assert.ok(rafiqMatch, 'Rafiq Islam should be a mutual match for Ayesha');
  assert.equal(rafiqMatch.match.isMutual, true);
  assert.ok(rafiqMatch.match.theyTeachMe.includes('Figma'));
  assert.ok(rafiqMatch.match.iTeachThem.includes('React'));
});

test('Cashless Barter lifecycle: credit escrow, refund on decline, direct swap completion & review', async () => {
  const ayesha = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'ayesha@sust.edu', password: 'NewPassword789!' },
  });
  const rafiq = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'rafiq@nu.ac.bd', password: 'Password456!' },
  });

  const ayeshaToken = ayesha.data.token;
  const rafiqToken = rafiq.data.token;
  const rafiqId = rafiq.data.user.id;
  const startCredits = ayesha.data.user.credits;

  const creditBarter = await req('/api/barters', {
    method: 'POST',
    token: ayeshaToken,
    body: {
      recipientId: rafiqId,
      mode: 'credits',
      requestedSkill: 'Figma',
      hours: 2,
      message: 'Offering 2 credits for Figma crash course',
    },
  });
  assert.equal(creditBarter.status, 201);
  assert.equal((await req('/api/auth/me', { token: ayeshaToken })).data.user.credits, startCredits - 2);

  const declined = await req(`/api/barters/${creditBarter.data.barter.id}`, {
    method: 'PATCH',
    token: rafiqToken,
    body: { action: 'decline' },
  });
  assert.equal(declined.status, 200);
  assert.equal((await req('/api/auth/me', { token: ayeshaToken })).data.user.credits, startCredits);

  const direct = await req('/api/barters', {
    method: 'POST',
    token: ayeshaToken,
    body: {
      recipientId: rafiqId,
      mode: 'direct',
      offeredSkill: 'React',
      requestedSkill: 'Figma',
      hours: 2,
      scheduleNote: 'Saturday 7 PM',
    },
  });
  assert.equal(direct.status, 201);
  const barterId = direct.data.barter.id;

  assert.equal(
    (await req(`/api/barters/${barterId}`, { method: 'PATCH', token: rafiqToken, body: { action: 'accept' } })).status,
    200
  );
  assert.equal(
    (await req(`/api/barters/${barterId}`, { method: 'PATCH', token: ayeshaToken, body: { action: 'complete' } })).status,
    200
  );
  assert.equal((await req('/api/auth/me', { token: ayeshaToken })).data.user.credits, startCredits + 1);

  const review = await req('/api/reviews', {
    method: 'POST',
    token: ayeshaToken,
    body: { barterId, rating: 5, comment: 'Fantastic Figma mentor!' },
  });
  assert.equal(review.status, 201);

  const dupReview = await req('/api/reviews', {
    method: 'POST',
    token: ayeshaToken,
    body: { barterId, rating: 4, comment: 'Again' },
  });
  assert.equal(dupReview.status, 409);
});

test('Teams, Applications, Competitions, Bookmarks, Chat & Notifications', async () => {
  const ayesha = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'ayesha@sust.edu', password: 'NewPassword789!' },
  });
  const rafiq = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'rafiq@nu.ac.bd', password: 'Password456!' },
  });
  const ayeshaToken = ayesha.data.token;
  const rafiqToken = rafiq.data.token;

  const comp = await req('/api/competitions', {
    method: 'POST',
    token: rafiqToken,
    body: {
      title: 'Dhaka CleanTech Hackathon',
      organizer: 'BUET Innovation Club',
      category: 'hackathon',
      description: 'Build climate and clean-energy software prototypes in 36 hours.',
      prize: '100,000 BDT',
      deadline: '2026-12-30',
      tags: ['React', 'IoT'],
    },
  });
  assert.equal(comp.status, 201);

  const bm = await req(`/api/competitions/${comp.data.id}/bookmark`, { method: 'POST', token: ayeshaToken });
  assert.equal(bm.status, 200);
  assert.equal(bm.data.bookmarked, true);

  const team = await req('/api/teams', {
    method: 'POST',
    token: rafiqToken,
    body: {
      name: 'GreenPulse',
      type: 'hackathon',
      competitionId: comp.data.id,
      description: 'Solar microgrid dashboard built with React and Figma.',
      skillsNeeded: ['React', 'Node.js'],
      maxSize: 3,
      deadline: '2026-12-28',
    },
  });
  assert.equal(team.status, 201);
  const teamId = team.data.team.id;

  const apply = await req(`/api/teams/${teamId}/apply`, {
    method: 'POST',
    token: ayeshaToken,
    body: { skillRole: 'React Developer', pitch: 'I can build the real-time dashboard!' },
  });
  assert.equal(apply.status, 201);

  const myTeams = await req('/api/teams?mine=true', { token: rafiqToken });
  const greenPulse = myTeams.data.teams.find((t) => t.id === teamId);
  assert.equal(greenPulse.applications.length, 1);

  const approve = await req(`/api/teams/${teamId}/applications/${greenPulse.applications[0].id}`, {
    method: 'PATCH',
    token: rafiqToken,
    body: { decision: 'approve' },
  });
  assert.equal(approve.status, 200);

  const conv = await req('/api/chat/conversations', {
    method: 'POST',
    token: ayeshaToken,
    body: { peerId: rafiq.data.user.id },
  });
  assert.equal(conv.status, 200);
  const convId = conv.data.conversation.id;

  assert.equal(
    (await req(`/api/chat/conversations/${convId}/messages`, {
      method: 'POST',
      token: ayeshaToken,
      body: { text: 'Hey Rafiq, excited to join GreenPulse!' },
    })).status,
    201
  );

  const msgs = await req(`/api/chat/conversations/${convId}/messages`, { token: rafiqToken });
  assert.equal(msgs.status, 200);
  assert.ok(msgs.data.messages.some((m) => m.text === 'Hey Rafiq, excited to join GreenPulse!'));

  const notifs = await req('/api/notifications', { token: ayeshaToken });
  assert.equal(notifs.status, 200);
  assert.ok(notifs.data.notifications.some((n) => n.title.includes('GreenPulse')));

  assert.equal((await req('/api/notifications/read-all', { method: 'POST', token: ayeshaToken })).status, 200);
});

test('Security & Edge Cases: duplicate barter, double-complete, schedule, team close/reopen, comp delete, bad URI', async () => {
  const ayesha = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'ayesha@sust.edu', password: 'NewPassword789!' },
  });
  const rafiq = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'rafiq@nu.ac.bd', password: 'Password456!' },
  });
  const ayeshaToken = ayesha.data.token;
  const rafiqToken = rafiq.data.token;

  const first = await req('/api/barters', {
    method: 'POST',
    token: ayeshaToken,
    body: { recipientId: rafiq.data.user.id, mode: 'direct', offeredSkill: 'CSS', requestedSkill: 'Graphic Design', hours: 1 },
  });
  assert.equal(first.status, 201);
  const dup = await req('/api/barters', {
    method: 'POST',
    token: ayeshaToken,
    body: { recipientId: rafiq.data.user.id, mode: 'direct', offeredSkill: 'CSS', requestedSkill: 'graphic design', hours: 1 },
  });
  assert.equal(dup.status, 409);

  const bid = first.data.barter.id;
  await req(`/api/barters/${bid}`, { method: 'PATCH', token: rafiqToken, body: { action: 'accept' } });

  const sched = await req(`/api/barters/${bid}`, {
    method: 'PATCH',
    token: rafiqToken,
    body: { action: 'schedule', scheduleNote: 'Sun 8 PM • Google Meet' },
  });
  assert.equal(sched.status, 200);
  assert.equal(sched.data.barter.scheduleNote, 'Sun 8 PM • Google Meet');

  assert.equal(
    (await req(`/api/barters/${bid}`, { method: 'PATCH', token: ayeshaToken, body: { action: 'complete' } })).status,
    200
  );
  assert.equal(
    (await req(`/api/barters/${bid}`, { method: 'PATCH', token: rafiqToken, body: { action: 'complete' } })).status,
    409
  );

  const team = await req('/api/teams', {
    method: 'POST',
    token: rafiqToken,
    body: { name: 'StatusTest Team', type: 'project', description: 'Testing open and closed team statuses.' },
  });
  assert.equal(team.status, 201);
  const tid = team.data.team.id;

  assert.equal((await req(`/api/teams/${tid}`, { method: 'PATCH', token: rafiqToken, body: { status: 'closed' } })).status, 200);
  assert.equal(
    (await req(`/api/teams/${tid}/apply`, { method: 'POST', token: ayeshaToken, body: { skillRole: 'Dev', pitch: 'Let me in' } }))
      .status,
    400
  );
  assert.equal((await req(`/api/teams/${tid}`, { method: 'PATCH', token: rafiqToken, body: { status: 'open' } })).status, 200);

  const newComp = await req('/api/competitions', {
    method: 'POST',
    token: rafiqToken,
    body: { title: 'Temp Contest', description: 'Temporary test competition entry.', deadline: '2026-12-29' },
  });
  const cid = newComp.data.id;
  assert.equal((await req(`/api/competitions/${cid}`, { method: 'DELETE', token: ayeshaToken })).status, 403);
  assert.equal((await req(`/api/competitions/${cid}`, { method: 'DELETE', token: rafiqToken })).status, 200);

  assert.equal((await req('/%E0%A4%A')).status, 400);
});

test('Admin Panel: setup/auth, view & daily history tracking, app downloads, IP tracker, client reviews & admin replies', async () => {
  // Unauthenticated admin access is rejected
  assert.equal((await req('/api/admin/overview')).status, 401);

  const statusBefore = await req('/api/admin/auth/status');
  assert.equal(statusBefore.status, 200);
  assert.equal(statusBefore.data.authenticated, false);
  assert.equal(statusBefore.data.needsSetup, true);

  // First-time Admin setup
  const setup = await req('/api/admin/auth/setup', {
    method: 'POST',
    body: { email: 'owner@barter.app', password: 'AdminPassword123!' },
  });
  assert.equal(setup.status, 201);
  assert.ok(setup.data.token);
  const adminToken1 = setup.data.token;

  // Duplicate setup rejected
  const dupSetup = await req('/api/admin/auth/setup', {
    method: 'POST',
    body: { email: 'hacker@barter.app', password: 'AdminPassword123!' },
  });
  assert.equal(dupSetup.status, 409);

  // Bad login rejected
  const badLogin = await req('/api/admin/auth/login', {
    method: 'POST',
    body: { email: 'owner@barter.app', password: 'WrongPassword!' },
  });
  assert.equal(badLogin.status, 401);

  // Valid login succeeds
  const goodLogin = await req('/api/admin/auth/login', {
    method: 'POST',
    body: { email: 'owner@barter.app', password: 'AdminPassword123!' },
  });
  assert.equal(goodLogin.status, 200);

  // Track website views from distinct IPs & devices
  const v1 = await req('/api/track/view', {
    method: 'POST',
    headers: {
      'X-Forwarded-For': '103.112.45.10',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
      'x-vercel-ip-country': 'BD',
      'x-vercel-ip-city': 'Dhaka',
    },
    body: { path: '/', visitorId: 'vis-1', referrer: 'https://google.com' },
  });
  assert.equal(v1.status, 201);

  const v2 = await req('/api/track/view', {
    method: 'POST',
    headers: {
      'X-Forwarded-For': '103.112.45.10',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
    },
    body: { path: '/teams', visitorId: 'vis-1' },
  });
  assert.equal(v2.status, 201);

  const v3 = await req('/api/track/view', {
    method: 'POST',
    headers: {
      'X-Forwarded-For': '203.76.118.22',
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
    },
    body: { path: '/reviews', visitorId: 'vis-2' },
  });
  assert.equal(v3.status, 201);

  // Admin path views are skipped
  const skipped = await req('/api/track/view', {
    method: 'POST',
    body: { path: '/admin', visitorId: 'vis-admin' },
  });
  assert.equal(skipped.status, 200);
  assert.equal(skipped.data.skipped, true);

  // Track app downloads (modal open + confirmed install)
  const dlClick = await req('/api/track/download', {
    method: 'POST',
    headers: { 'X-Forwarded-For': '103.112.45.10' },
    body: { visitorId: 'vis-1', eventType: 'modal_open', platform: 'android', source: 'hero' },
  });
  assert.equal(dlClick.status, 201);

  const dlInstall = await req('/api/track/download', {
    method: 'POST',
    headers: { 'X-Forwarded-For': '103.112.45.10' },
    body: { visitorId: 'vis-1', eventType: 'install', platform: 'android', source: 'browser_event' },
  });
  assert.equal(dlInstall.status, 201);

  // Register a new user with IP captured
  const regClient = await req('/api/auth/register', {
    method: 'POST',
    headers: { 'X-Forwarded-For': '103.112.45.10' },
    body: {
      fullName: 'Tanvir Client',
      email: 'tanvir.client@du.ac.bd',
      password: 'Password123!',
      university: 'DU',
    },
  });
  assert.equal(regClient.status, 201);
  const clientToken = regClient.data.token;

  // Submit a guest client review AND a logged-in client review
  const guestRev = await req('/api/site-reviews', {
    method: 'POST',
    headers: { 'X-Forwarded-For': '203.76.118.22' },
    body: {
      name: 'Farhana Visitor',
      role: 'NSU Student',
      rating: 5,
      comment: 'Super helpful platform for exchanging UI/UX and coding skills!',
    },
  });
  assert.equal(guestRev.status, 201);

  const userRev = await req('/api/site-reviews', {
    method: 'POST',
    token: clientToken,
    headers: { 'X-Forwarded-For': '103.112.45.10' },
    body: {
      rating: 4,
      comment: 'Great cashless skill swap experience, would love dark mode on mobile too.',
    },
  });
  assert.equal(userRev.status, 201);
  const userRevId = userRev.data.review.id;

  // Admin replies to logged-in client's review
  const replyRes = await req(`/api/admin/reviews/${userRevId}/reply`, {
    method: 'POST',
    headers: { 'X-Admin-Token': adminToken1 },
    body: { reply: 'Thanks Tanvir! You can already pick from 6 dark themes inside Profile Settings.' },
  });
  assert.equal(replyRes.status, 200);
  assert.match(replyRes.data.review.adminReply, /6 dark themes/);

  // Public site-reviews endpoint now includes the admin reply
  const pubReviews = await req('/api/site-reviews');
  assert.equal(pubReviews.status, 200);
  assert.equal(pubReviews.data.summary.total, 2);
  assert.equal(pubReviews.data.summary.repliedCount, 1);
  const repliedItem = pubReviews.data.reviews.find((r) => r.id === userRevId);
  assert.ok(repliedItem.adminReply.includes('6 dark themes'));

  // Logged-in reviewer received an in-app notification about the admin reply
  const clientNotifs = await req('/api/notifications', { token: clientToken });
  assert.equal(clientNotifs.status, 200);
  assert.ok(clientNotifs.data.notifications.some((n) => n.type === 'review_reply'));

  // Historical baseline update adds prior days views & downloads to all-time KPIs
  const baseUpd = await req('/api/admin/baseline', {
    method: 'PUT',
    headers: { 'X-Admin-Token': adminToken1 },
    body: { views: 250, downloads: 12, note: 'Prior week traffic' },
  });
  assert.equal(baseUpd.status, 200);

  // Admin Overview KPIs & daily series
  const overview = await req('/api/admin/overview?days=7', {
    headers: { 'X-Admin-Token': adminToken1 },
  });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.kpis.trackedViews, 3);
  assert.equal(overview.data.kpis.totalViews, 253);
  assert.equal(overview.data.kpis.uniqueIps, 2);
  assert.equal(overview.data.kpis.confirmedInstalls, 1);
  assert.equal(overview.data.kpis.totalDownloads, 13);
  assert.equal(overview.data.kpis.downloadClicks, 1);
  assert.ok(overview.data.kpis.totalProfiles >= 3);
  assert.equal(overview.data.kpis.totalReviews, 2);
  assert.equal(overview.data.kpis.unansweredReviews, 1);
  assert.equal(overview.data.dailySeries.length, 7);

  // Admin Views & Daily Log
  const viewsRes = await req('/api/admin/views?days=7', {
    headers: { 'X-Admin-Token': adminToken1 },
  });
  assert.equal(viewsRes.status, 200);
  assert.equal(viewsRes.data.total, 3);
  assert.ok(viewsRes.data.daily.length >= 1);

  // Admin Downloads
  const dlRes = await req('/api/admin/downloads', {
    headers: { 'X-Admin-Token': adminToken1 },
  });
  assert.equal(dlRes.status, 200);
  assert.equal(dlRes.data.summary.confirmedInstalls, 1);

  // Admin Profiles with IPs
  const usersRes = await req('/api/admin/users?q=103.112.45.10', {
    headers: { 'X-Admin-Token': adminToken1 },
  });
  assert.equal(usersRes.status, 200);
  assert.equal(usersRes.data.users.length, 1);
  assert.equal(usersRes.data.users[0].signupIp, '103.112.45.10');

  // Admin IP Tracker & IP Drilldown
  const ipsRes = await req('/api/admin/ips', {
    headers: { 'X-Admin-Token': adminToken1 },
  });
  assert.equal(ipsRes.status, 200);
  const ipEntry = ipsRes.data.ips.find((x) => x.ipAddress === '103.112.45.10');
  assert.ok(ipEntry);
  assert.equal(ipEntry.views, 2);
  assert.equal(ipEntry.installs, 1);
  assert.equal(ipEntry.users.length, 1);

  const ipDetail = await req('/api/admin/ips/103.112.45.10', {
    headers: { 'X-Admin-Token': adminToken1 },
  });
  assert.equal(ipDetail.status, 200);
  assert.equal(ipDetail.data.views.length, 2);
  assert.equal(ipDetail.data.downloads.length, 2);
  assert.equal(ipDetail.data.users.length, 1);
  assert.equal(ipDetail.data.reviews.length, 1);

  // Admin hide & delete review
  const hideRes = await req(`/api/admin/reviews/${guestRev.data.review.id}/status`, {
    method: 'PATCH',
    headers: { 'X-Admin-Token': adminToken1 },
    body: { status: 'hidden' },
  });
  assert.equal(hideRes.status, 200);
  const pubAfterHide = await req('/api/site-reviews');
  assert.equal(pubAfterHide.data.summary.total, 1);

  const delRev = await req(`/api/admin/reviews/${guestRev.data.review.id}`, {
    method: 'DELETE',
    headers: { 'X-Admin-Token': adminToken1 },
  });
  assert.equal(delRev.status, 200);

  // Admin password change rotates token version & revokes old admin token
  const passRes = await req('/api/admin/auth/password', {
    method: 'PUT',
    headers: { 'X-Admin-Token': adminToken1 },
    body: { currentPassword: 'AdminPassword123!', newPassword: 'NewAdminPassword456!' },
  });
  assert.equal(passRes.status, 200);
  assert.ok(passRes.data.token);

  assert.equal((await req('/api/admin/overview', { headers: { 'X-Admin-Token': adminToken1 } })).status, 401);
  assert.equal((await req('/api/admin/overview', { headers: { 'X-Admin-Token': passRes.data.token } })).status, 200);
});

test('Surgical one-time migration upgrades legacy DB & purges seeded demo users while preserving real users', async () => {
  const legacyDb = new LocalSqliteClient(':memory:');
  // Simulate pre-v2.1 schema without token_version or app_meta
  await legacyDb.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      university TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      availability TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT '#ea580c',
      teach_skills TEXT NOT NULL DEFAULT '[]',
      learn_skills TEXT NOT NULL DEFAULT '[]',
      credits INTEGER NOT NULL DEFAULT 3,
      is_verified INTEGER NOT NULL DEFAULT 1,
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE competitions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      organizer TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'hackathon',
      description TEXT NOT NULL,
      prize TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      deadline TEXT NOT NULL,
      event_date TEXT NOT NULL DEFAULT '',
      max_team_size INTEGER NOT NULL DEFAULT 4,
      tags TEXT NOT NULL DEFAULT '[]',
      external_url TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const demoUser = await legacyDb.run(
    "INSERT INTO users (full_name, email, password_hash) VALUES ('Rahim Uddin', 'rahim@buet.ac.bd', ?)",
    [hashPassword('barter123')]
  );
  const realUser = await legacyDb.run(
    "INSERT INTO users (full_name, email, password_hash) VALUES ('Khaled Rob', 'khaled@real.com', ?)",
    [hashPassword('MyRealSecret99!')]
  );
  await legacyDb.run(
    "INSERT INTO competitions (title, description, deadline, created_by) VALUES ('Demo Event', 'Seeded event', '2026-12-30', ?)",
    [demoUser.lastInsertRowid]
  );
  await legacyDb.run(
    "INSERT INTO competitions (title, description, deadline, created_by) VALUES ('Real Event', 'Real event', '2026-12-30', ?)",
    [realUser.lastInsertRowid]
  );

  // Run production schema migration
  await initSchema(legacyDb);

  const usersAfter = await legacyDb.all('SELECT email, token_version FROM users');
  assert.equal(usersAfter.length, 1);
  assert.equal(usersAfter[0].email, 'khaled@real.com');
  assert.equal(Number(usersAfter[0].token_version), 1);

  const compsAfter = await legacyDb.all('SELECT title FROM competitions');
  assert.equal(compsAfter.length, 1);
  assert.equal(compsAfter[0].title, 'Real Event');

  legacyDb.close();
});

test('Turso Cloud SQLite (Hrana HTTP v2) end-to-end: auth, transactions, rollback & FK cascade', async () => {
  assert.equal(normalizeTursoBaseUrl('libsql://barter-khaled.turso.io/'), 'https://barter-khaled.turso.io');

  const mock = createMockTursoServer('secret-turso-token');
  await new Promise((resolve) => mock.server.listen(0, '127.0.0.1', resolve));
  const tursoUrl = `http://127.0.0.1:${mock.server.address().port}`;

  await assert.rejects(createDatabase({ tursoUrl, tursoAuthToken: 'wrong-token' }), /Turso HTTP 401/);

  const tursoDb = await createDatabase({ tursoUrl, tursoAuthToken: 'secret-turso-token' });
  assert.equal(tursoDb.mode, 'turso');
  setDb(tursoDb);

  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.database, 'turso');

  // Register 2 real accounts over Turso HTTP v2
  const regA = await req('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Khaled Turso',
      email: 'khaled@nu.ac.bd',
      password: 'Password123!',
      university: 'National University (NU)',
      teachSkills: ['Node.js', 'Figma'],
      learnSkills: ['Python', 'React'],
    },
  });
  assert.equal(regA.status, 201);
  const tokenA = regA.data.token;

  const regB = await req('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Nadia BUET',
      email: 'nadia@buet.ac.bd',
      password: 'Password456!',
      university: 'BUET',
      teachSkills: ['Python', 'Photoshop'],
      learnSkills: ['Node.js'],
    },
  });
  assert.equal(regB.status, 201);
  const tokenB = regB.data.token;
  const userBId = regB.data.user.id;

  // Insufficient credits rolls back cleanly
  const tooExpensive = await req('/api/barters', {
    method: 'POST',
    token: tokenA,
    body: { recipientId: userBId, mode: 'credits', requestedSkill: 'Photoshop', hours: 5 },
  });
  assert.equal(tooExpensive.status, 400);
  assert.equal((await req('/api/auth/me', { token: tokenA })).data.user.credits, 3);

  // Atomic credit barter escrow -> accept -> complete
  const barter = await req('/api/barters', {
    method: 'POST',
    token: tokenA,
    body: { recipientId: userBId, mode: 'credits', requestedSkill: 'Photoshop', hours: 2 },
  });
  assert.equal(barter.status, 201);
  assert.equal((await req('/api/auth/me', { token: tokenA })).data.user.credits, 1);

  const bid = barter.data.barter.id;
  assert.equal((await req(`/api/barters/${bid}`, { method: 'PATCH', token: tokenB, body: { action: 'accept' } })).status, 200);
  assert.equal((await req(`/api/barters/${bid}`, { method: 'PATCH', token: tokenA, body: { action: 'complete' } })).status, 200);
  assert.equal((await req('/api/auth/me', { token: tokenB })).data.user.credits, 5);

  // Account delete enforces FK cascade over HTTP
  const del = await req('/api/auth/account', {
    method: 'DELETE',
    token: tokenA,
    body: { password: 'Password123!' },
  });
  assert.equal(del.status, 200);
  assert.equal((await req('/api/auth/me', { token: tokenA })).status, 401);

  await mock.close();
});
