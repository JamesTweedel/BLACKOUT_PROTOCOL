'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const LAN_COOKIE_NAME = 'bp_lan';
const LAN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LAN_CODE_LENGTH = 8;
const LAN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LAN_AUTH_WINDOW_MS = 5 * 60 * 1000;
const LAN_AUTH_MAX_FAILURES = 8;
const LAN_AUTH_MAX_TRACKED_IPS = 2000;
const MAX_AUTH_BODY_BYTES = 2048;

function isLoopbackAddress(address) {
  if (!address) return false;
  const normalized = String(address).toLowerCase();
  if (normalized === '::1') return true;
  const ipv4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  const parts = ipv4.split('.');
  return (
    parts.length === 4 &&
    parts[0] === '127' &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
  );
}

function isUsableLanIpv4(address) {
  const parts = String(address || '').split('.');
  if (parts.length !== 4) return false;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return false;
  return octets[0] !== 0 && octets[0] !== 127 && octets[0] < 224;
}

function getLanAddresses(networkInterfaces = os.networkInterfaces()) {
  const addresses = [];
  const seen = new Set();
  for (const [interfaceName, entries] of Object.entries(networkInterfaces || {})) {
    for (const entry of entries || []) {
      if (!entry || entry.internal || !entry.address) continue;
      if (entry.family !== 'IPv4' && entry.family !== 4) continue;
      const address = String(entry.address).trim();
      if (!isUsableLanIpv4(address) || seen.has(address)) continue;
      seen.add(address);
      addresses.push({ interfaceName, address });
    }
  }
  return addresses;
}

function getLanIp() {
  return getLanAddresses()[0]?.address ?? null;
}

function normalizeLanAccessCode(value) {
  if (typeof value !== 'string') return '';
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function formatLanAccessCode(code) {
  const groups = String(code || '').match(/.{1,4}/g);
  return groups ? groups.join('-') : '';
}

function generateLanAccessCode() {
  const bytes = crypto.randomBytes(LAN_CODE_LENGTH);
  let code = '';
  for (const byte of bytes) code += LAN_CODE_ALPHABET[byte % LAN_CODE_ALPHABET.length];
  return code;
}

function codesMatch(left, right) {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeNextPath(value) {
  if (typeof value !== 'string') return '/';
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  if (trimmed.length > 2048) return '/';
  if (/[^\u0021-\u007e]/.test(trimmed) || trimmed.includes('\\')) return '/';
  return trimmed;
}

function isPathInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function getRawPath(rawUrl) {
  const value = typeof rawUrl === 'string' && rawUrl ? rawUrl : '/';
  const queryIndex = value.indexOf('?');
  const hashIndex = value.indexOf('#');
  let end = value.length;
  if (queryIndex !== -1) end = Math.min(end, queryIndex);
  if (hashIndex !== -1) end = Math.min(end, hashIndex);
  return value.slice(0, end);
}

function resolveStaticFile(distDir, requestUrl) {
  const rawPath = getRawPath(requestUrl);
  if (!rawPath.startsWith('/')) return { ok: false, status: 400 };

  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return { ok: false, status: 400 };
  }

  if (decoded.includes('\0') || decoded.includes('\\')) return { ok: false, status: 400 };
  const segments = decoded.split('/');
  if (segments.some((segment) => segment === '.' || segment === '..')) {
    return { ok: false, status: 403 };
  }

  const root = path.resolve(distDir);
  let realRoot;
  try {
    realRoot = fs.realpathSync(root);
  } catch {
    return { ok: false, status: 404 };
  }

  const relativePath = decoded.replace(/^\/+/, '');
  const requested = path.resolve(root, relativePath || 'index.html');
  if (!isPathInside(root, requested)) return { ok: false, status: 403 };

  const tryFile = (candidate) => {
    let realPath;
    try {
      realPath = fs.realpathSync(candidate);
    } catch {
      return null;
    }
    if (!isPathInside(realRoot, realPath)) return { status: 403 };

    let stat;
    try {
      stat = fs.statSync(realPath);
    } catch {
      return null;
    }
    if (!stat.isFile()) return null;
    return { filePath: realPath, size: stat.size };
  };

  const direct = tryFile(requested);
  if (direct?.filePath) return { ok: true, ...direct };
  if (direct?.status === 403) return { ok: false, status: 403 };

  const extension = path.extname(relativePath);
  if (extension && relativePath !== 'index.html') return { ok: false, status: 404 };

  const fallback = tryFile(path.join(root, 'index.html'));
  if (fallback?.filePath) return { ok: true, ...fallback };
  if (fallback?.status === 403) return { ok: false, status: 403 };
  return { ok: false, status: 404 };
}

function parseCookies(req) {
  const header = req.headers.cookie;
  if (typeof header !== 'string' || !header) return {};
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    const rawValue = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

function parseHostHeader(hostHeader) {
  if (typeof hostHeader !== 'string') return null;
  const host = hostHeader.trim().toLowerCase();
  if (!host || /[\s/\\@]/.test(host)) return null;

  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    if (end === -1) return null;
    const hostname = host.slice(1, end);
    const rest = host.slice(end + 1);
    if (!rest) return { hostname, port: null };
    if (!rest.startsWith(':') || !/^\d+$/.test(rest.slice(1))) return null;
    return { hostname, port: rest.slice(1) };
  }

  const firstColon = host.indexOf(':');
  const lastColon = host.lastIndexOf(':');
  if (firstColon !== lastColon) return null;
  if (firstColon === -1) return { hostname: host, port: null };
  const port = host.slice(firstColon + 1);
  if (!/^\d+$/.test(port)) return null;
  return { hostname: host.slice(0, firstColon), port };
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:') return false;
    return parsed.host.toLowerCase() === String(req.headers.host || '').toLowerCase();
  } catch {
    return false;
  }
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        const error = new Error('Request body too large');
        error.code = 'TOO_LARGE';
        reject(error);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (error) => {
      if (!tooLarge) reject(error);
    });
  });
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
}

function sendText(res, status, message, headOnly = false) {
  const body = Buffer.from(String(message), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  if (headOnly) res.end();
  else res.end(body);
}

function sendJson(res, status, payload, headOnly = false) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  if (headOnly) res.end();
  else res.end(body);
}

function renderGatePage({ error = '', next = '/' } = {}) {
  const errorBlock = error
    ? `<p class="error" role="alert">${escapeHtml(error)}</p>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>BLACKOUT PROTOCOL — Classroom access</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: #070b0e; color: #e2edef; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
    main { width: 100%; max-width: 420px; border: 1px solid #24313a; background: #0c141a; padding: 28px; }
    .eyebrow { margin: 0 0 10px; font: 600 10px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .16em; text-transform: uppercase; color: #00cfe8; }
    h1 { margin: 0; font-size: 24px; letter-spacing: -.02em; }
    p { margin: 12px 0 0; color: #92a6ae; font-size: 13px; line-height: 1.55; }
    label { display: block; margin: 22px 0 8px; font: 600 10px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .14em; text-transform: uppercase; color: #84939b; }
    input { width: 100%; min-height: 46px; padding: 0 12px; border: 1px solid #33444e; background: #111b23; color: #f1f7fa; font: 600 16px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .16em; text-transform: uppercase; }
    input:focus { outline: 2px solid #00cfe8; outline-offset: 2px; }
    button { width: 100%; min-height: 46px; margin-top: 12px; border: 0; background: #00cfe8; color: #041017; font: 700 11px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .12em; text-transform: uppercase; cursor: pointer; }
    .error { margin-top: 14px; color: #ef777e; font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; }
  </style>
</head>
<body>
  <main>
    <p class="eyebrow">Emergency coordination channel</p>
    <h1>Classroom access</h1>
    <p>Enter the access code shown on the classroom host screen. The unit lead shares the code for this exercise only.</p>
    <form method="post" action="/lan-auth">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <label for="lan-code">Access code</label>
      <input id="lan-code" name="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="XXXX-XXXX" required autofocus>
      ${errorBlock}
      <button type="submit">Join exercise</button>
    </form>
  </main>
</body>
</html>`;
}

function sendGate(res, options = {}) {
  const { status = 200, error = '', next = '/', headOnly = false } = options;
  const body = Buffer.from(renderGatePage({ error, next }), 'utf8');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  );
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  if (headOnly) res.end();
  else res.end(body);
}

function sendFile(res, file, headOnly = false) {
  let data;
  try {
    data = fs.readFileSync(file.filePath);
  } catch {
    sendText(res, 500, 'Interface bundle unavailable.', headOnly);
    return;
  }
  const extension = path.extname(file.filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[extension] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': extension === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  if (headOnly) res.end();
  else res.end(data);
}

function createDesktopServer(options = {}) {
  const distDir = path.resolve(options.distDir);
  const opsModule = options.opsModule ?? null;
  const opsError = options.opsError ?? null;
  const lanEnabled = Boolean(options.lanEnabled);
  const SocketServer = options.SocketServer ?? null;

  const providedCode = normalizeLanAccessCode(options.lanAccessCode);
  if (lanEnabled && options.lanAccessCode !== undefined && providedCode.length < 6) {
    throw new Error('Classroom access code must contain at least 6 letters or numbers.');
  }
  const accessCode = lanEnabled
    ? providedCode || generateLanAccessCode()
    : '';
  const bindHost = lanEnabled ? (options.host ?? '0.0.0.0') : '127.0.0.1';

  const sockets = new Set();
  const sessions = new Map();
  const authFailures = new Map();
  let boundPort = 0;
  let io = null;

  const getBoundPort = () => {
    const address = httpServer.address();
    if (address && typeof address === 'object') return address.port;
    return boundPort;
  };

  const getLanDetails = (port) => {
    if (!lanEnabled) return { lanIp: null, lanUrl: null, lanAddresses: [] };
    const lanAddresses = getLanAddresses().map(({ interfaceName, address }) => ({
      interfaceName,
      address,
      url: port ? `http://${address}:${port}` : null,
    }));
    const first = lanAddresses[0] ?? null;
    return {
      lanIp: first?.address ?? null,
      lanUrl: first?.url ?? null,
      lanAddresses,
    };
  };

  const isAllowedHostHeader = (req) => {
    const parsed = parseHostHeader(req.headers.host);
    if (!parsed) return false;
    const port = String(getBoundPort());
    if (parsed.port === null) {
      if (port !== '80') return false;
    } else if (parsed.port !== port) {
      return false;
    }

    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1') {
      return true;
    }
    if (!lanEnabled) return false;
    return getLanAddresses().some(({ address }) => address === parsed.hostname);
  };

  const pruneSessions = () => {
    const now = Date.now();
    for (const [token, expiry] of sessions) {
      if (expiry <= now) sessions.delete(token);
    }
  };

  const hasValidLanSession = (req) => {
    const token = parseCookies(req)[LAN_COOKIE_NAME];
    if (!token) return false;
    const expiry = sessions.get(token);
    if (!expiry) return false;
    if (expiry <= Date.now()) {
      sessions.delete(token);
      return false;
    }
    return true;
  };

  const pruneAuthFailures = (now) => {
    for (const [ip, state] of authFailures) {
      if (state.resetAt <= now) authFailures.delete(ip);
    }
    while (authFailures.size > LAN_AUTH_MAX_TRACKED_IPS) {
      const oldest = authFailures.keys().next().value;
      if (oldest === undefined) break;
      authFailures.delete(oldest);
    }
  };

  const authBlock = (ip) => {
    const now = Date.now();
    pruneAuthFailures(now);
    const state = authFailures.get(ip);
    if (!state) return null;
    if (state.count < LAN_AUTH_MAX_FAILURES) return null;
    return Math.max(1, Math.ceil((state.resetAt - now) / 1000));
  };

  const recordAuthFailure = (ip) => {
    const now = Date.now();
    let state = authFailures.get(ip);
    if (!state || state.resetAt <= now) {
      state = { count: 0, resetAt: now + LAN_AUTH_WINDOW_MS };
    }
    state.count += 1;
    authFailures.delete(ip);
    authFailures.set(ip, state);
    pruneAuthFailures(now);
  };

  const handleLanAuth = async (req, res, remoteAddress) => {
    if (!isAllowedOrigin(req)) {
      sendText(res, 403, 'Cross-origin request rejected.');
      return;
    }

    let body;
    try {
      body = await readBody(req, MAX_AUTH_BODY_BYTES);
    } catch (error) {
      if (error?.code === 'TOO_LARGE') sendText(res, 413, 'Request body too large.');
      else sendText(res, 400, 'Bad request.');
      return;
    }

    const params = new URLSearchParams(body);
    const next = sanitizeNextPath(params.get('next') || '/');
    const submitted = normalizeLanAccessCode(params.get('code') || '');
    const blockedFor = authBlock(remoteAddress);
    if (blockedFor) {
      res.setHeader('Retry-After', String(blockedFor));
      sendGate(res, {
        status: 429,
        error: 'Too many incorrect codes. Wait five minutes, then try again.',
        next,
      });
      return;
    }

    if (!codesMatch(submitted, accessCode)) {
      recordAuthFailure(remoteAddress);
      sendGate(res, {
        status: 401,
        error: 'That access code is not correct.',
        next,
      });
      return;
    }

    authFailures.delete(remoteAddress);
    pruneSessions();
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, Date.now() + LAN_SESSION_TTL_MS);
    res.setHeader(
      'Set-Cookie',
      `${LAN_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax`,
    );
    res.writeHead(303, {
      Location: next,
      'Content-Length': 0,
      'Cache-Control': 'no-store',
    });
    res.end();
  };

  const handleRequest = async (req, res) => {
    const rawUrl = typeof req.url === 'string' && req.url ? req.url : '/';
    const pathname = getRawPath(rawUrl);

    // Socket.IO handles its own HTTP and upgrade requests.
    if (pathname === '/socket.io' || pathname.startsWith('/socket.io/')) return;

    setSecurityHeaders(res);

    if (!isAllowedHostHeader(req)) {
      sendText(res, 403, 'Invalid host header.');
      return;
    }

    const method = String(req.method || 'GET').toUpperCase();
    const headOnly = method === 'HEAD';
    const remoteAddress = req.socket.remoteAddress || '';
    const isLoopback = isLoopbackAddress(remoteAddress);

    if (!isLoopback) {
      if (!lanEnabled) {
        sendText(res, 403, 'Classroom network mode is off.');
        return;
      }
      if (method === 'POST' && pathname === '/lan-auth') {
        await handleLanAuth(req, res, remoteAddress);
        return;
      }
      if (!hasValidLanSession(req)) {
        if (pathname.startsWith('/api/')) {
          sendJson(res, 401, { error: 'Classroom access code required.' });
          return;
        }
        if (
          (method === 'GET' || method === 'HEAD') &&
          (pathname === '/' || pathname === '/index.html' || path.extname(pathname) === '')
        ) {
          sendGate(res, {
            status: 200,
            next: sanitizeNextPath(rawUrl),
            headOnly,
          });
          return;
        }
        sendText(res, 403, 'Classroom access code required.');
        return;
      }
    }

    if (pathname === '/api/healthz') {
      if (method !== 'GET' && !headOnly) {
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }
      const port = getBoundPort();
      const health = {
        status: opsModule ? 'online' : 'degraded',
        ...(isLoopback
          ? {
              lanEnabled,
              ...getLanDetails(port),
              opsError,
            }
          : {}),
      };
      sendJson(res, 200, health, headOnly);
      return;
    }

    if (pathname === '/api/operation/config') {
      if (method !== 'GET' && !headOnly) {
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }
      if (opsModule && typeof opsModule.getOperationConfig === 'function') {
        sendJson(res, 200, opsModule.getOperationConfig(), headOnly);
      } else {
        sendJson(
          res,
          200,
          {
            minimumPlayers: 2,
            maximumPlayers: 4,
            roomCodeLength: 6,
            roles: [],
          },
          headOnly,
        );
      }
      return;
    }

    if (pathname === '/api/operation/status') {
      if (method !== 'GET' && !headOnly) {
        sendJson(res, 405, { error: 'Method not allowed.' });
        return;
      }
      if (opsModule && typeof opsModule.getOperationStatus === 'function') {
        sendJson(res, 200, opsModule.getOperationStatus(), headOnly);
      } else {
        sendJson(res, 200, { activeRooms: 0, activeSimulationTimers: 0 }, headOnly);
      }
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Not found.' }, headOnly);
      return;
    }

    if (method !== 'GET' && !headOnly) {
      sendText(res, 405, 'Method not allowed.');
      return;
    }

    const resolved = resolveStaticFile(distDir, rawUrl);
    if (!resolved.ok) {
      if (resolved.status === 403) sendText(res, 403, 'Forbidden.');
      else if (resolved.status === 400) sendText(res, 400, 'Bad request.');
      else sendText(res, 404, 'Not found.');
      return;
    }
    sendFile(res, resolved, headOnly);
  };

  const httpServer = http.createServer((req, res) => {
    handleRequest(req, res).catch((error) => {
      console.error('[desktop] request failed:', error?.message || error);
      if (!res.headersSent) sendText(res, 500, 'Internal server error.');
      else res.destroy();
    });
  });

  httpServer.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  const allowSocketRequest = (req, callback) => {
    if (!isAllowedHostHeader(req) || !isAllowedOrigin(req)) {
      callback('Forbidden', false);
      return;
    }
    if (isLoopbackAddress(req.socket?.remoteAddress)) {
      callback(null, true);
      return;
    }
    if (!lanEnabled) {
      callback('Classroom network mode is off.', false);
      return;
    }
    if (!hasValidLanSession(req)) {
      callback('Classroom access code required.', false);
      return;
    }
    callback(null, true);
  };

  if (SocketServer && opsModule && typeof opsModule.registerOperationHandlers === 'function') {
    io = new SocketServer(httpServer, {
      path: '/socket.io',
      serveClient: false,
      allowRequest: allowSocketRequest,
    });
    opsModule.registerOperationHandlers(io, { dataDir: options.dataDir ?? null });
  }

  const listen = (port = 0) =>
    new Promise((resolve, reject) => {
      const onError = (error) => {
        httpServer.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        httpServer.off('error', onError);
        const address = httpServer.address();
        if (address && typeof address === 'object') {
          boundPort = address.port;
          resolve({ port: address.port, address: address.address });
        } else {
          resolve({ port, address: bindHost });
        }
      };
      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(port, bindHost);
    });

  const close = () =>
    new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      for (const socket of sockets) socket.destroy();
      if (!httpServer.listening) {
        done();
        return;
      }
      httpServer.close(done);
      if (io && typeof io.close === 'function') {
        try {
          io.close();
        } catch {
          // The HTTP server close above still completes shutdown.
        }
      }
      const timer = setTimeout(done, 1500);
      if (typeof timer.unref === 'function') timer.unref();
    });

  const getNetworkStatus = () => {
    const port = getBoundPort();
    return {
      lanEnabled,
      bindAddress: bindHost,
      port,
      localUrl: port ? `http://127.0.0.1:${port}` : null,
      ...getLanDetails(port),
      accessCode: lanEnabled ? formatLanAccessCode(accessCode) : null,
    };
  };

  return {
    httpServer,
    io,
    listen,
    close,
    getNetworkStatus,
  };
}

module.exports = {
  createDesktopServer,
  formatLanAccessCode,
  getLanAddresses,
  getLanIp,
  isLoopbackAddress,
  normalizeLanAccessCode,
  resolveStaticFile,
};
