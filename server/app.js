'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { initDb, getDb } = require('./db/connection');
const { verifyToken } = require('./utils/crypto');
const { HttpError, sendJson, parseCookies } = require('./utils/http');
const rateLimit = require('./utils/rateLimit');
const events = require('./utils/events');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const barterRoutes = require('./routes/barters');
const teamRoutes = require('./routes/teams');
const competitionRoutes = require('./routes/competitions');
const chatRoutes = require('./routes/chat');
const reviewRoutes = require('./routes/reviews');
const notificationRoutes = require('./routes/notifications');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const LEGACY_REDIRECTS = {
  '/index.html': '/',
  '/login.html': '/login',
  '/register.html': '/register',
  '/dashboard.html': '/dashboard',
  '/profile.html': '/profile',
  '/chat.html': '/chat',
  '/team-find.html': '/teams',
  '/team-create.html': '/teams?create=1',
  '/competitions.html': '/competitions',
};

async function extractAuthUserId(req) {
  let token = null;
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookies = parseCookies(req);
    token = cookies.barter_token || null;
  }
  if (!token) return null;
  const payload = verifyToken(token, config.jwtSecret);
  if (!payload || !payload.userId) return null;

  // Confirm user still exists
  const db = getDb();
  const exists = await db.get('SELECT id FROM users WHERE id = ?', [payload.userId]);
  return exists ? Number(exists.id) : null;
}

function requireAuth(req) {
  if (!req.authUserId) {
    throw new HttpError(401, 'Please sign in to continue.');
  }
}

function serveStaticFile(res, filePath) {
  const resolved = path.resolve(filePath);
  const publicRoot = path.resolve(config.publicDir);
  if (resolved !== publicRoot && !resolved.startsWith(publicRoot + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const isMedia = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.woff2'].includes(ext);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': content.length,
      'Cache-Control': isMedia ? 'public, max-age=86400' : 'no-cache',
    });
    res.end(content);
  });
}

async function handleApiRequest(req, res, url) {
  await initDb();
  const method = req.method.toUpperCase();
  const pathname = url.pathname;
  req.authUserId = await extractAuthUserId(req);

  // Health & public stats
  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      status: 'ok',
      service: 'barter',
      database: getDb().mode,
      timestamp: new Date().toISOString(),
    });
  }
  if (method === 'GET' && pathname === '/api/stats') {
    return userRoutes.handlePublicStats(req, res);
  }
  if (method === 'GET' && pathname === '/api/pulse') {
    return userRoutes.handleCampusPulse(req, res);
  }

  // Real-time SSE stream
  if (method === 'GET' && pathname === '/api/stream') {
    requireAuth(req);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ userId: req.authUserId })}\n\n`);
    events.subscribe(req.authUserId, res);
    return;
  }

  // Auth routes (rate limited against brute-force / spam)
  if (method === 'POST' && pathname === '/api/auth/register') {
    rateLimit.check(req, 'auth-reg', { maxRequests: 15, windowMs: 15 * 60_000 });
    return authRoutes.handleRegister(req, res);
  }
  if (method === 'POST' && pathname === '/api/auth/login') {
    rateLimit.check(req, 'auth-login', { maxRequests: 25, windowMs: 15 * 60_000 });
    return authRoutes.handleLogin(req, res);
  }
  if (method === 'POST' && pathname === '/api/auth/demo') {
    rateLimit.check(req, 'auth-demo', { maxRequests: 30, windowMs: 15 * 60_000 });
    return authRoutes.handleDemoLogin(req, res);
  }
  if (method === 'POST' && pathname === '/api/auth/logout') return authRoutes.handleLogout(req, res);
  if (method === 'GET' && pathname === '/api/auth/me') {
    requireAuth(req);
    return authRoutes.handleMe(req, res);
  }
  if (method === 'PUT' && pathname === '/api/auth/password') {
    requireAuth(req);
    return authRoutes.handleChangePassword(req, res);
  }
  if (method === 'DELETE' && pathname === '/api/auth/account') {
    requireAuth(req);
    return authRoutes.handleDeleteAccount(req, res);
  }

  // Users & Smart Matching
  if (method === 'GET' && pathname === '/api/users/matches') {
    requireAuth(req);
    return userRoutes.handleGetMatches(req, res, url);
  }
  if (method === 'PUT' && pathname === '/api/users/me') {
    requireAuth(req);
    return userRoutes.handleUpdateProfile(req, res);
  }
  let match = pathname.match(/^\/api\/users\/(\d+)$/);
  if (method === 'GET' && match) {
    requireAuth(req);
    return userRoutes.handleGetUserProfile(req, res, match[1]);
  }

  // Cashless Skill Barters
  if (method === 'GET' && pathname === '/api/barters') {
    requireAuth(req);
    return barterRoutes.handleListBarters(req, res, url);
  }
  if (method === 'POST' && pathname === '/api/barters') {
    requireAuth(req);
    return barterRoutes.handleCreateBarter(req, res);
  }
  match = pathname.match(/^\/api\/barters\/(\d+)$/);
  if (method === 'PATCH' && match) {
    requireAuth(req);
    return barterRoutes.handleUpdateBarter(req, res, match[1]);
  }

  // Reviews
  if (method === 'POST' && pathname === '/api/reviews') {
    requireAuth(req);
    return reviewRoutes.handleCreateReview(req, res);
  }

  // Teams
  if (method === 'GET' && pathname === '/api/teams') {
    return teamRoutes.handleListTeams(req, res, url);
  }
  if (method === 'POST' && pathname === '/api/teams') {
    requireAuth(req);
    return teamRoutes.handleCreateTeam(req, res);
  }
  match = pathname.match(/^\/api\/teams\/(\d+)\/apply$/);
  if (method === 'POST' && match) {
    requireAuth(req);
    return teamRoutes.handleApplyTeam(req, res, match[1]);
  }
  match = pathname.match(/^\/api\/teams\/(\d+)\/applications\/(\d+)$/);
  if (method === 'PATCH' && match) {
    requireAuth(req);
    return teamRoutes.handleReviewApplication(req, res, match[1], match[2]);
  }
  match = pathname.match(/^\/api\/teams\/(\d+)\/leave$/);
  if (method === 'POST' && match) {
    requireAuth(req);
    return teamRoutes.handleLeaveTeam(req, res, match[1]);
  }
  match = pathname.match(/^\/api\/teams\/(\d+)$/);
  if (method === 'PATCH' && match) {
    requireAuth(req);
    return teamRoutes.handleUpdateTeamStatus(req, res, match[1]);
  }
  if (method === 'DELETE' && match) {
    requireAuth(req);
    return teamRoutes.handleDeleteTeam(req, res, match[1]);
  }

  // Competitions
  if (method === 'GET' && pathname === '/api/competitions') {
    return competitionRoutes.handleListCompetitions(req, res, url);
  }
  if (method === 'POST' && pathname === '/api/competitions') {
    requireAuth(req);
    return competitionRoutes.handleCreateCompetition(req, res);
  }
  match = pathname.match(/^\/api\/competitions\/(\d+)\/bookmark$/);
  if (method === 'POST' && match) {
    requireAuth(req);
    return competitionRoutes.handleToggleBookmark(req, res, match[1]);
  }
  match = pathname.match(/^\/api\/competitions\/(\d+)$/);
  if (method === 'DELETE' && match) {
    requireAuth(req);
    return competitionRoutes.handleDeleteCompetition(req, res, match[1]);
  }

  // Chat
  if (method === 'GET' && pathname === '/api/chat/conversations') {
    requireAuth(req);
    return chatRoutes.handleListConversations(req, res);
  }
  if (method === 'POST' && pathname === '/api/chat/conversations') {
    requireAuth(req);
    return chatRoutes.handleStartConversation(req, res);
  }
  match = pathname.match(/^\/api\/chat\/conversations\/(\d+)\/messages$/);
  if (method === 'GET' && match) {
    requireAuth(req);
    return chatRoutes.handleGetMessages(req, res, match[1]);
  }
  if (method === 'POST' && match) {
    requireAuth(req);
    return chatRoutes.handleSendMessage(req, res, match[1]);
  }

  // Notifications
  if (method === 'GET' && pathname === '/api/notifications') {
    requireAuth(req);
    return notificationRoutes.handleListNotifications(req, res);
  }
  if (method === 'POST' && pathname === '/api/notifications/read-all') {
    requireAuth(req);
    return notificationRoutes.handleMarkAllRead(req, res);
  }
  match = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
  if (method === 'POST' && match) {
    requireAuth(req);
    return notificationRoutes.handleMarkNotificationRead(req, res, match[1]);
  }

  throw new HttpError(404, `API endpoint not found: ${method} ${pathname}`);
}

function createRequestHandler() {
  return async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

      // Security headers
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

      if (url.pathname.startsWith('/api/')) {
        await handleApiRequest(req, res, url);
        return;
      }

      // Redirect legacy .html routes cleanly
      if (LEGACY_REDIRECTS[url.pathname]) {
        res.writeHead(302, { Location: LEGACY_REDIRECTS[url.pathname] });
        res.end();
        return;
      }

      // Serve static asset if it exists in public/
      let cleanPath = '';
      try {
        cleanPath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }
      if (cleanPath) {
        const candidate = path.join(config.publicDir, cleanPath);
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          serveStaticFile(res, candidate);
          return;
        }
      }

      // SPA fallback to public/index.html
      serveStaticFile(res, path.join(config.publicDir, 'index.html'));
    } catch (err) {
      if (res.headersSent) {
        try {
          res.end();
        } catch {
          // ignore
        }
        return;
      }
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message, details: err.details });
      } else {
        console.error('[Barter Server Error]', err);
        sendJson(res, 500, { error: 'Internal server error' });
      }
    }
  };
}

function createAppServer() {
  return http.createServer(createRequestHandler());
}

module.exports = { createAppServer, createRequestHandler };
