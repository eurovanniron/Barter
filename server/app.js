'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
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
const analyticsRoutes = require('./routes/analytics');
const adminRoutes = require('./routes/admin');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.webmanifest', '.xml', '.txt', '.svg']);
const MEDIA_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.woff2']);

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

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function isHttpsRequest(req) {
  const proto = req.headers['x-forwarded-proto'] || '';
  return proto.split(',')[0].trim() === 'https' || Boolean(req.socket?.encrypted);
}

function setSecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP_HEADER);
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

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

  const db = getDb();
  const exists = await db.get('SELECT id, token_version FROM users WHERE id = ?', [payload.userId]);
  if (!exists) return null;

  const dbVersion = Number(exists.token_version || 1);
  const tokenVersion = Number(payload.tv || 1);
  if (dbVersion !== tokenVersion) return null;

  return Number(exists.id);
}

function requireAuth(req) {
  if (!req.authUserId) {
    throw new HttpError(401, 'Please sign in to continue.');
  }
}

function enforceSameOriginForCookies(req) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  if (req.headers.authorization) return;
  const origin = req.headers.origin;
  if (!origin) return;
  try {
    const originHost = new URL(origin).host;
    if (originHost && req.headers.host && originHost !== req.headers.host) {
      throw new HttpError(403, 'Cross-origin request blocked.');
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(403, 'Invalid request origin.');
  }
}

function serveStaticFile(req, res, filePath) {
  const resolved = path.resolve(filePath);
  const publicRoot = path.resolve(config.publicDir);
  if (resolved !== publicRoot && !resolved.startsWith(publicRoot + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.stat(resolved, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    const isMedia = MEDIA_EXTS.has(ext);
    const cacheControl = isMedia ? 'public, max-age=86400' : 'no-cache';

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl });
      res.end();
      return;
    }

    fs.readFile(resolved, (err, content) => {
      if (err) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const headers = {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': cacheControl,
        ETag: etag,
      };

      const acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
      if (acceptsGzip && COMPRESSIBLE_EXTS.has(ext) && content.length >= 1024) {
        const compressed = zlib.gzipSync(content);
        headers['Content-Encoding'] = 'gzip';
        headers.Vary = 'Accept-Encoding';
        headers['Content-Length'] = compressed.length;
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : compressed);
        return;
      }

      headers['Content-Length'] = content.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : content);
    });
  });
}

async function handleApiRequest(req, res, url) {
  await initDb();
  const method = req.method.toUpperCase();
  const pathname = url.pathname;

  // Health probe (GET & HEAD) with live database connectivity check
  if ((method === 'GET' || method === 'HEAD') && pathname === '/api/health') {
    try {
      const db = getDb();
      await db.get('SELECT 1 AS ok');
      return sendJson(res, 200, {
        status: 'ok',
        service: 'barter',
        version: config.appVersion,
        database: db.mode,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch {
      return sendJson(res, 503, {
        status: 'degraded',
        service: 'barter',
        error: 'Database unreachable',
        timestamp: new Date().toISOString(),
      });
    }
  }

  enforceSameOriginForCookies(req);

  // Global write rate limit
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    rateLimit.check(req, 'api-write', { maxRequests: 90, windowMs: 60_000 });
  }

  req.authUserId = await extractAuthUserId(req);

  // Public stats & pulse
  if (method === 'GET' && pathname === '/api/stats') {
    return userRoutes.handlePublicStats(req, res);
  }
  if (method === 'GET' && pathname === '/api/pulse') {
    return userRoutes.handleCampusPulse(req, res);
  }

  // Public Analytics Tracking (Website Views & App Downloads)
  if (method === 'POST' && pathname === '/api/track/view') {
    rateLimit.check(req, 'track-view', { maxRequests: 120, windowMs: 60_000 });
    return analyticsRoutes.handleTrackView(req, res);
  }
  if (method === 'POST' && pathname === '/api/track/download') {
    rateLimit.check(req, 'track-dl', { maxRequests: 30, windowMs: 60_000 });
    return analyticsRoutes.handleTrackDownload(req, res);
  }

  // Public Client Reviews (Platform Reviews)
  if (method === 'GET' && pathname === '/api/site-reviews') {
    return analyticsRoutes.handleListSiteReviews(req, res, url);
  }
  if (method === 'POST' && pathname === '/api/site-reviews') {
    rateLimit.check(req, 'site-review', { maxRequests: 10, windowMs: 15 * 60_000 });
    return analyticsRoutes.handleCreateSiteReview(req, res);
  }

  // Admin Panel API
  if (method === 'GET' && pathname === '/api/admin/auth/status') {
    return adminRoutes.handleAdminAuthStatus(req, res);
  }
  if (method === 'POST' && pathname === '/api/admin/auth/setup') {
    rateLimit.check(req, 'admin-auth', { maxRequests: 10, windowMs: 15 * 60_000 });
    return adminRoutes.handleAdminSetup(req, res);
  }
  if (method === 'POST' && pathname === '/api/admin/auth/login') {
    rateLimit.check(req, 'admin-auth', { maxRequests: 15, windowMs: 15 * 60_000 });
    return adminRoutes.handleAdminLogin(req, res);
  }
  if (method === 'POST' && pathname === '/api/admin/auth/logout') {
    return adminRoutes.handleAdminLogout(req, res);
  }
  if (method === 'PUT' && pathname === '/api/admin/auth/password') {
    rateLimit.check(req, 'admin-pass', { maxRequests: 10, windowMs: 15 * 60_000 });
    return adminRoutes.handleAdminChangePassword(req, res);
  }
  if (method === 'PUT' && pathname === '/api/admin/baseline') {
    return adminRoutes.handleUpdateBaseline(req, res);
  }
  if (method === 'GET' && pathname === '/api/admin/overview') {
    return adminRoutes.handleAdminOverview(req, res, url);
  }
  if (method === 'GET' && pathname === '/api/admin/views') {
    return adminRoutes.handleAdminViews(req, res, url);
  }
  if (method === 'GET' && pathname === '/api/admin/downloads') {
    return adminRoutes.handleAdminDownloads(req, res, url);
  }
  if (method === 'GET' && pathname === '/api/admin/users') {
    return adminRoutes.handleAdminUsers(req, res, url);
  }
  if (method === 'GET' && pathname === '/api/admin/ips') {
    return adminRoutes.handleAdminIps(req, res, url);
  }
  let adminMatch = pathname.match(/^\/api\/admin\/ips\/(.+)$/);
  if (method === 'GET' && adminMatch) {
    return adminRoutes.handleAdminIpDetail(req, res, adminMatch[1]);
  }
  if (method === 'GET' && pathname === '/api/admin/reviews') {
    return adminRoutes.handleAdminListReviews(req, res, url);
  }
  adminMatch = pathname.match(/^\/api\/admin\/reviews\/(\d+)\/reply$/);
  if (method === 'POST' && adminMatch) {
    return adminRoutes.handleAdminReplyReview(req, res, adminMatch[1]);
  }
  adminMatch = pathname.match(/^\/api\/admin\/reviews\/(\d+)\/status$/);
  if (method === 'PATCH' && adminMatch) {
    return adminRoutes.handleAdminReviewStatus(req, res, adminMatch[1]);
  }
  adminMatch = pathname.match(/^\/api\/admin\/reviews\/(\d+)$/);
  if (method === 'DELETE' && adminMatch) {
    return adminRoutes.handleAdminDeleteReview(req, res, adminMatch[1]);
  }

  // Real-time SSE stream
  if (method === 'GET' && pathname === '/api/stream') {
    requireAuth(req);
    req.setTimeout?.(0);
    res.setTimeout?.(0);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ userId: req.authUserId })}\n\n`);
    events.subscribe(req.authUserId, res);
    return;
  }

  // Auth routes
  if (method === 'POST' && pathname === '/api/auth/register') {
    rateLimit.check(req, 'auth-reg', { maxRequests: 12, windowMs: 15 * 60_000 });
    return authRoutes.handleRegister(req, res);
  }
  if (method === 'POST' && pathname === '/api/auth/login') {
    rateLimit.check(req, 'auth-login', { maxRequests: 25, windowMs: 15 * 60_000 });
    return authRoutes.handleLogin(req, res);
  }
  if (method === 'POST' && pathname === '/api/auth/logout') {
    return authRoutes.handleLogout(req, res);
  }
  if (method === 'POST' && pathname === '/api/auth/logout-all') {
    requireAuth(req);
    return authRoutes.handleLogoutAll(req, res);
  }
  if (method === 'GET' && pathname === '/api/auth/me') {
    requireAuth(req);
    return authRoutes.handleMe(req, res);
  }
  if (method === 'PUT' && pathname === '/api/auth/password') {
    requireAuth(req);
    rateLimit.check(req, 'auth-pass', { maxRequests: 10, windowMs: 15 * 60_000 });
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
    rateLimit.check(req, 'chat-send', { maxRequests: 35, windowMs: 60_000 });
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
    const started = Date.now();
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      res._acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
      res._isHead = req.method.toUpperCase() === 'HEAD';

      setSecurityHeaders(req, res);

      if (url.pathname.startsWith('/api/')) {
        await handleApiRequest(req, res, url);
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        res.end('Method Not Allowed');
        return;
      }

      if (LEGACY_REDIRECTS[url.pathname]) {
        res.writeHead(302, { Location: LEGACY_REDIRECTS[url.pathname] });
        res.end();
        return;
      }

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
          serveStaticFile(req, res, candidate);
          return;
        }
      }

      serveStaticFile(req, res, path.join(config.publicDir, 'index.html'));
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
        const extra = err.retryAfter ? { 'Retry-After': String(err.retryAfter) } : {};
        sendJson(res, err.status, { error: err.message, details: err.details }, extra);
      } else {
        const ms = Date.now() - started;
        console.error(`[Barter Error] ${req.method} ${req.url} (${ms}ms):`, err?.message || err);
        sendJson(res, 500, { error: 'Internal server error' });
      }
    }
  };
}

function createAppServer() {
  const server = http.createServer(createRequestHandler());
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 30_000;
  return server;
}

module.exports = { createAppServer, createRequestHandler };
