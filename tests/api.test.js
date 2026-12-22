'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase, setDb, closeDb } = require('../server/db/connection');
const { seedDatabase } = require('../server/db/seed');
const { createAppServer } = require('../server/app');
const events = require('../server/utils/events');

let server;
let baseUrl;

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, headers: res.headers, data };
}

test.before(async () => {
  const db = createDatabase(':memory:');
  setDb(db);
  seedDatabase(db);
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

test('Health, public stats, SPA shell, and legacy HTML redirects work', async () => {
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');

  const stats = await req('/api/stats');
  assert.equal(stats.status, 200);
  assert.ok(stats.data.stats.students >= 8);
  assert.ok(stats.data.stats.competitions >= 5);
  assert.ok(stats.data.stats.openTeams >= 4);
  assert.ok(stats.data.featuredPeers.some((p) => p.university.includes('National University')));

  const pulse = await req('/api/pulse');
  assert.equal(pulse.status, 200);
  assert.ok(pulse.data.trendingSkills.length > 0);
  assert.ok(pulse.data.feed.length > 0);
  assert.ok(pulse.data.nextCompetition);

  const home = await req('/');
  assert.equal(home.status, 200);
  assert.match(home.data, /Barter — Cashless Skill Exchange/);

  const legacy = await req('/login.html');
  assert.equal(legacy.status, 302);
  assert.equal(legacy.headers.get('location'), '/login');
});

test('Auth: register, login, profile update, password change, and demo login', async () => {
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Ayesha Rahman',
      email: 'ayesha@sust.edu',
      password: 'password123',
      university: 'SUST',
      department: 'CSE',
      teachSkills: ['React', 'JavaScript'],
      learnSkills: ['Figma', 'Public Speaking'],
    },
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.token);
  assert.equal(reg.data.user.credits, 3);
  assert.deepEqual(reg.data.user.teachSkills, ['React', 'JavaScript']);

  // Duplicate email rejected
  const dup = await req('/api/auth/register', {
    method: 'POST',
    body: { fullName: 'Dup', email: 'ayesha@sust.edu', password: 'password123' },
  });
  assert.equal(dup.status, 409);

  // Login works
  const login = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'ayesha@sust.edu', password: 'password123' },
  });
  assert.equal(login.status, 200);
  const token = login.data.token;

  // Profile update
  const upd = await req('/api/users/me', {
    method: 'PUT',
    token,
    body: {
      bio: 'Excited to swap React for UI/UX design!',
      teachSkills: ['React', 'JavaScript', 'CSS'],
    },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.user.bio, 'Excited to swap React for UI/UX design!');
  assert.equal(upd.data.user.teachSkills.length, 3);

  // Smart matching ranks mutual matches (Rahim teaches Figma and wants React!)
  const matches = await req('/api/users/matches?mutual=true', { token });
  assert.equal(matches.status, 200);
  assert.ok(matches.data.peers.length >= 1);
  const rahimMatch = matches.data.peers.find((p) => p.fullName === 'Rahim Uddin');
  assert.ok(rahimMatch, 'Rahim Uddin should be a mutual match for Ayesha');
  assert.equal(rahimMatch.match.isMutual, true);
  assert.ok(rahimMatch.match.theyTeachMe.includes('Figma'));
  assert.ok(rahimMatch.match.iTeachThem.includes('React'));

  // Demo login works
  const demo = await req('/api/auth/demo', { method: 'POST' });
  assert.equal(demo.status, 200);
  assert.equal(demo.data.user.email, 'rahim@buet.ac.bd');
});

test('Cashless Barter lifecycle: credit escrow, refund on decline, direct swap completion & review', async () => {
  const ayesha = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'ayesha@sust.edu', password: 'password123' },
  });
  const rahim = await req('/api/auth/demo', { method: 'POST' });

  const ayeshaToken = ayesha.data.token;
  const rahimToken = rahim.data.token;
  const rahimId = rahim.data.user.id;
  const startCredits = ayesha.data.user.credits;

  // 1) Propose credit barter (2 hours = 2 credits escrowed)
  const creditBarter = await req('/api/barters', {
    method: 'POST',
    token: ayeshaToken,
    body: {
      recipientId: rahimId,
      mode: 'credits',
      requestedSkill: 'Figma',
      hours: 2,
      message: 'Offering 2 credits for Figma crash course',
    },
  });
  assert.equal(creditBarter.status, 201);

  const afterEscrow = await req('/api/auth/me', { token: ayeshaToken });
  assert.equal(afterEscrow.data.user.credits, startCredits - 2);

  // Decline refunds escrowed credits
  const declined = await req(`/api/barters/${creditBarter.data.barter.id}`, {
    method: 'PATCH',
    token: rahimToken,
    body: { action: 'decline' },
  });
  assert.equal(declined.status, 200);
  assert.equal(declined.data.barter.status, 'declined');

  const afterRefund = await req('/api/auth/me', { token: ayeshaToken });
  assert.equal(afterRefund.data.user.credits, startCredits);

  // 2) Direct 1-to-1 barter: propose -> accept -> complete -> review
  const direct = await req('/api/barters', {
    method: 'POST',
    token: ayeshaToken,
    body: {
      recipientId: rahimId,
      mode: 'direct',
      offeredSkill: 'React',
      requestedSkill: 'Figma',
      hours: 2,
      scheduleNote: 'Saturday 7 PM',
    },
  });
  assert.equal(direct.status, 201);
  const barterId = direct.data.barter.id;

  const accepted = await req(`/api/barters/${barterId}`, {
    method: 'PATCH',
    token: rahimToken,
    body: { action: 'accept' },
  });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.barter.status, 'accepted');

  const completed = await req(`/api/barters/${barterId}`, {
    method: 'PATCH',
    token: ayeshaToken,
    body: { action: 'complete' },
  });
  assert.equal(completed.status, 200);
  assert.equal(completed.data.barter.status, 'completed');

  // Both peers earn +1 bonus Barter Credit for completing a direct swap
  const ayeshaPost = await req('/api/auth/me', { token: ayeshaToken });
  assert.equal(ayeshaPost.data.user.credits, startCredits + 1);

  // Submit review
  const review = await req('/api/reviews', {
    method: 'POST',
    token: ayeshaToken,
    body: { barterId, rating: 5, comment: 'Fantastic Figma mentor!' },
  });
  assert.equal(review.status, 201);

  // Duplicate review prevented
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
    body: { email: 'ayesha@sust.edu', password: 'password123' },
  });
  const rahim = await req('/api/auth/demo', { method: 'POST' });
  const ayeshaToken = ayesha.data.token;
  const rahimToken = rahim.data.token;

  // Post a competition & bookmark it
  const comp = await req('/api/competitions', {
    method: 'POST',
    token: rahimToken,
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

  const bm = await req(`/api/competitions/${comp.data.id}/bookmark`, {
    method: 'POST',
    token: ayeshaToken,
  });
  assert.equal(bm.status, 200);
  assert.equal(bm.data.bookmarked, true);

  // Create a team linked to that competition
  const team = await req('/api/teams', {
    method: 'POST',
    token: rahimToken,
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

  // Ayesha applies to Rahim's team
  const apply = await req(`/api/teams/${teamId}/apply`, {
    method: 'POST',
    token: ayeshaToken,
    body: { skillRole: 'React Developer', pitch: 'I can build the real-time dashboard!' },
  });
  assert.equal(apply.status, 201);

  // Rahim sees pending application and approves it
  const myTeams = await req('/api/teams?mine=true', { token: rahimToken });
  const greenPulse = myTeams.data.teams.find((t) => t.id === teamId);
  assert.equal(greenPulse.applications.length, 1);

  const approve = await req(`/api/teams/${teamId}/applications/${greenPulse.applications[0].id}`, {
    method: 'PATCH',
    token: rahimToken,
    body: { decision: 'approve' },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.decision, 'approved');

  // Chat between Ayesha & Rahim
  const conv = await req('/api/chat/conversations', {
    method: 'POST',
    token: ayeshaToken,
    body: { peerId: rahim.data.user.id },
  });
  assert.equal(conv.status, 200);
  const convId = conv.data.conversation.id;

  const sent = await req(`/api/chat/conversations/${convId}/messages`, {
    method: 'POST',
    token: ayeshaToken,
    body: { text: 'Hey Rahim, excited to join GreenPulse!' },
  });
  assert.equal(sent.status, 201);

  const msgs = await req(`/api/chat/conversations/${convId}/messages`, { token: rahimToken });
  assert.equal(msgs.status, 200);
  assert.ok(msgs.data.messages.some((m) => m.text === 'Hey Rahim, excited to join GreenPulse!'));

  // Notifications exist for Ayesha (approved to team) and mark-all-read works
  const notifs = await req('/api/notifications', { token: ayeshaToken });
  assert.equal(notifs.status, 200);
  assert.ok(notifs.data.notifications.some((n) => n.title.includes('GreenPulse')));

  const readAll = await req('/api/notifications/read-all', { method: 'POST', token: ayeshaToken });
  assert.equal(readAll.status, 200);
});

test('Security & Edge Cases: duplicate pending barter, double-complete, schedule, team close/reopen, comp delete, bad URI', async () => {
  const ayesha = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'ayesha@sust.edu', password: 'password123' },
  });
  const rahim = await req('/api/auth/demo', { method: 'POST' });
  const ayeshaToken = ayesha.data.token;
  const rahimToken = rahim.data.token;

  // 1) Duplicate pending barter prevented
  const first = await req('/api/barters', {
    method: 'POST',
    token: ayeshaToken,
    body: { recipientId: rahim.data.user.id, mode: 'direct', offeredSkill: 'CSS', requestedSkill: 'Photoshop', hours: 1 },
  });
  assert.equal(first.status, 201);
  const dup = await req('/api/barters', {
    method: 'POST',
    token: ayeshaToken,
    body: { recipientId: rahim.data.user.id, mode: 'direct', offeredSkill: 'CSS', requestedSkill: 'photoshop', hours: 1 },
  });
  assert.equal(dup.status, 409);

  // 2) Accept -> Schedule update -> Complete -> Double-complete rejected (409)
  const bid = first.data.barter.id;
  await req(`/api/barters/${bid}`, { method: 'PATCH', token: rahimToken, body: { action: 'accept' } });

  const sched = await req(`/api/barters/${bid}`, {
    method: 'PATCH',
    token: rahimToken,
    body: { action: 'schedule', scheduleNote: 'Sun 8 PM • Google Meet' },
  });
  assert.equal(sched.status, 200);
  assert.equal(sched.data.barter.scheduleNote, 'Sun 8 PM • Google Meet');

  const comp1 = await req(`/api/barters/${bid}`, { method: 'PATCH', token: ayeshaToken, body: { action: 'complete' } });
  assert.equal(comp1.status, 200);
  const comp2 = await req(`/api/barters/${bid}`, { method: 'PATCH', token: rahimToken, body: { action: 'complete' } });
  assert.equal(comp2.status, 409);

  // 3) Team close & reopen + reject unauthorized competition delete
  const team = await req('/api/teams', {
    method: 'POST',
    token: rahimToken,
    body: { name: 'StatusTest Team', type: 'project', description: 'Testing open and closed team statuses.' },
  });
  assert.equal(team.status, 201);
  const tid = team.data.team.id;

  const closed = await req(`/api/teams/${tid}`, { method: 'PATCH', token: rahimToken, body: { status: 'closed' } });
  assert.equal(closed.status, 200);
  assert.equal(closed.data.status, 'closed');

  const applyClosed = await req(`/api/teams/${tid}/apply`, {
    method: 'POST',
    token: ayeshaToken,
    body: { skillRole: 'Dev', pitch: 'Please let me in' },
  });
  assert.equal(applyClosed.status, 400);

  const reopened = await req(`/api/teams/${tid}`, { method: 'PATCH', token: rahimToken, body: { status: 'open' } });
  assert.equal(reopened.status, 200);

  // 4) Competition delete (403 for non-creator, 200 for creator)
  const newComp = await req('/api/competitions', {
    method: 'POST',
    token: rahimToken,
    body: { title: 'Temp Contest', description: 'Temporary test competition entry.', deadline: '2026-12-29' },
  });
  const cid = newComp.data.id;
  const delForbidden = await req(`/api/competitions/${cid}`, { method: 'DELETE', token: ayeshaToken });
  assert.equal(delForbidden.status, 403);
  const delOk = await req(`/api/competitions/${cid}`, { method: 'DELETE', token: rahimToken });
  assert.equal(delOk.status, 200);

  // 5) Malformed URI path returns clean 400 (not 500 crash)
  const badUri = await req('/%E0%A4%A');
  assert.equal(badUri.status, 400);
});
