'use strict';

/**
 * Extracts normalized client IP address, user-agent metadata, and proxy geo headers.
 * Works across localhost, Render, Vercel, Cloudflare, Docker, and reverse proxies.
 */

function normalizeIp(raw) {
  if (!raw || typeof raw !== 'string') return 'unknown';
  let ip = raw.split(',')[0].trim();
  if (!ip) return 'unknown';
  // Strip IPv6 brackets and optional port: [::1]:12345 -> ::1
  if (ip.startsWith('[')) {
    const end = ip.indexOf(']');
    if (end !== -1) ip = ip.slice(1, end);
  }
  // Convert IPv4-mapped IPv6 addresses ::ffff:192.168.1.1 -> 192.168.1.1
  if (ip.toLowerCase().startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  if (ip === '::1') return '127.0.0.1';
  // Strip port on IPv4 like 1.2.3.4:5678
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.split(':')[0];
  }
  return ip.slice(0, 64);
}

function getClientIp(req) {
  const candidates = [
    req.headers['cf-connecting-ip'],
    req.headers['x-real-ip'],
    req.headers['x-forwarded-for'],
    req.headers['true-client-ip'],
    req.socket?.remoteAddress,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) {
      const normalized = normalizeIp(c);
      if (normalized && normalized !== 'unknown') return normalized;
    }
  }
  return 'unknown';
}

function parseUserAgent(uaRaw = '') {
  const ua = String(uaRaw || '');
  const lower = ua.toLowerCase();

  let deviceType = 'desktop';
  if (/bot|crawler|spider|headless|curl|wget|python|postman/i.test(ua)) {
    deviceType = 'bot';
  } else if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    deviceType = 'tablet';
  } else if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    deviceType = 'mobile';
  }

  let os = 'Unknown';
  if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/linux/i.test(ua)) os = 'Linux';
  else if (/cros/i.test(ua)) os = 'ChromeOS';

  let browser = 'Unknown';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';
  else if (lower.includes('curl')) browser = 'curl';

  let platform = 'desktop';
  if (os === 'Android') platform = 'android';
  else if (os === 'iOS') platform = 'ios';
  else if (deviceType === 'mobile' || deviceType === 'tablet') platform = 'mobile';

  return {
    deviceType,
    os,
    browser,
    platform,
    userAgent: ua.slice(0, 260),
  };
}

function getClientGeo(req) {
  const country = String(
    req.headers['x-vercel-ip-country'] ||
      req.headers['cf-ipcountry'] ||
      req.headers['x-country-code'] ||
      ''
  )
    .trim()
    .slice(0, 64);

  let city = String(
    req.headers['x-vercel-ip-city'] ||
      req.headers['cf-ipcity'] ||
      req.headers['x-city'] ||
      ''
  ).trim();
  try {
    city = decodeURIComponent(city);
  } catch {
    // keep raw
  }
  city = city.slice(0, 80);

  return { country, city };
}

module.exports = {
  normalizeIp,
  getClientIp,
  parseUserAgent,
  getClientGeo,
};
