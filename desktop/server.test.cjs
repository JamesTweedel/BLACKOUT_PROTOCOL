'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { Server: SocketServer } = require('socket.io');
const {
  createDesktopServer,
  formatLanAccessCode,
  getLanAddresses,
  normalizeLanAccessCode,
} = require('./server.cjs');

function makeDist() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-desktop-test-'));
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist);
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>app</title>');
  fs.writeFileSync(path.join(dist, 'app.js'), 'console.log("ok");');
  fs.writeFileSync(path.join(root, 'secret.txt'), 'top secret');
  return { root, dist };
}

function request({ port, host = '127.0.0.1', method = 'GET', path: reqPath = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host, port, method, path: reqPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function createFakeOps() {
  return {
    registerOperationHandlers(io) {
      io.on('connection', (socket) => {
        socket.on('probe', (ack) => {
          if (typeof ack === 'function') ack({ ok: true });
        });
      });
    },
  };
}

function cookieFrom(res) {
  assert.equal(res.status, 303, `expected redirect, got ${res.status}: ${res.body}`);
  const setCookie = res.headers['set-cookie'];
  assert.ok(setCookie && setCookie.length > 0, 'expected a session cookie');
  return setCookie[0].split(';')[0];
}

test('classroom address helpers keep only usable IPv4 addresses', () => {
  const addresses = getLanAddresses({
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    eth0: [
      { address: '192.168.1.20', family: 'IPv4', internal: false },
      { address: '192.168.1.20', family: 'IPv4', internal: false },
      { address: 'fe80::1', family: 'IPv6', internal: false },
    ],
    docker0: [{ address: '172.17.0.1', family: 4, internal: false }],
    bad: [
      { address: '0.0.0.0', family: 'IPv4', internal: false },
      { address: '127.0.0.2', family: 'IPv4', internal: false },
      { address: '224.0.0.251', family: 'IPv4', internal: false },
    ],
  });
  assert.deepEqual(addresses, [
    { interfaceName: 'eth0', address: '192.168.1.20' },
    { interfaceName: 'docker0', address: '172.17.0.1' },
  ]);
  assert.equal(formatLanAccessCode('ABCD2345'), 'ABCD-2345');
  assert.equal(normalizeLanAccessCode(' abcd-2345 '), 'ABCD2345');
});

test('default server binds loopback and serves the bundle', async () => {
  const { dist } = makeDist();
  const { server, port, address } = await (async () => {
    const instance = createDesktopServer({ distDir: dist, opsModule: createFakeOps() });
    const bound = await instance.listen(0);
    return { server: instance, ...bound };
  })();
  try {
    assert.equal(address, '127.0.0.1');
    const page = await request({ port, path: '/' });
    assert.equal(page.status, 200);
    assert.match(page.body, /<title>app<\/title>/);
    const script = await request({ port, path: '/app.js' });
    assert.equal(script.status, 200);
    const health = await request({ port, path: '/api/healthz' });
    assert.equal(health.status, 200);
    const body = JSON.parse(health.body);
    assert.equal(body.status, 'online');
    assert.equal(body.lanEnabled, false);
    assert.deepEqual(body.lanAddresses, []);

    const status = server.getNetworkStatus();
    assert.equal(status.lanEnabled, false);
    assert.equal(status.accessCode, null);
    assert.equal(status.lanUrl, null);
  } finally {
    await server.close();
  }
});

test('static files cannot escape the UI bundle', async () => {
  const { dist, root } = makeDist();
  const symlinkSupported =
    fs.symlinkSync.length >= 2 &&
    (() => {
      try {
        fs.symlinkSync(path.join(root, 'secret.txt'), path.join(dist, 'leak.txt'), 'file');
        fs.symlinkSync(root, path.join(dist, 'leakdir'), 'dir');
        return true;
      } catch {
        return false;
      }
    })();

  const server = createDesktopServer({ distDir: dist });
  const { port } = await server.listen(0);
  try {
    for (const badPath of ['/../secret.txt', '/%2e%2e/secret.txt', '/%2e%2e%2fsecret.txt', '/..%5csecret.txt']) {
      const res = await request({ port, path: badPath });
      assert.ok(res.status === 400 || res.status === 403, `${badPath} returned ${res.status}`);
      assert.doesNotMatch(res.body, /top secret/);
    }
    if (symlinkSupported) {
      const fileLeak = await request({ port, path: '/leak.txt' });
      assert.equal(fileLeak.status, 403);
      assert.doesNotMatch(fileLeak.body, /top secret/);
      const dirLeak = await request({ port, path: '/leakdir/secret.txt' });
      assert.equal(dirLeak.status, 403);
      assert.doesNotMatch(dirLeak.body, /top secret/);
    }
    const missing = await request({ port, path: '/missing.js' });
    assert.equal(missing.status, 404);
    const headMissing = await request({ port, method: 'HEAD', path: '/missing.js' });
    assert.equal(headMissing.status, 404);
    assert.equal(headMissing.body, '');
  } finally {
    await server.close();
  }
});

test('LAN mode gates remote clients and requires the access code', async (t) => {
  const lanAddress = getLanAddresses()[0]?.address ?? null;
  if (!lanAddress) {
    t.skip('No usable local IPv4 address on this machine.');
    return;
  }
  const { dist } = makeDist();
  const server = createDesktopServer({
    distDir: dist,
    opsModule: createFakeOps(),
    opsError: 'internal detail',
    lanEnabled: true,
    lanAccessCode: 'ABCD2345',
  });
  const { port } = await server.listen(0);
  const host = lanAddress;
  const expectHost = `${lanAddress}:${port}`;
  try {
    const gate = await request({ port, host, path: '/' });
    assert.equal(gate.status, 200);
    assert.match(gate.body, /Classroom access/);
    assert.match(gate.body, /action="\/lan-auth"/);

    const asset = await request({ port, host, path: '/app.js' });
    assert.equal(asset.status, 403);

    const apiNoSession = await request({ port, host, path: '/api/healthz' });
    assert.equal(apiNoSession.status, 401);

    const badHost = await request({
      port,
      host,
      path: '/api/healthz',
      headers: { Host: `evil.example:${port}` },
    });
    assert.equal(badHost.status, 403);

    const wrongCode = await request({
      port,
      host,
      method: 'POST',
      path: '/lan-auth',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'code=WRONG999',
    });
    assert.equal(wrongCode.status, 401);

    const crossOrigin = await request({
      port,
      host,
      method: 'POST',
      path: '/lan-auth',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'http://evil.example',
      },
      body: 'code=ABCD-2345',
    });
    assert.equal(crossOrigin.status, 403);

    const login = await request({
      port,
      host,
      method: 'POST',
      path: '/lan-auth',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'code=abcd-2345&next=%2F',
    });
    const cookie = cookieFrom(login);
    assert.match(cookie, /^bp_lan=[a-f0-9]+$/);

    const app = await request({ port, host, path: '/', headers: { Cookie: cookie } });
    assert.equal(app.status, 200);
    assert.match(app.body, /<title>app<\/title>/);

    const apiWithSession = await request({ port, host, path: '/api/healthz', headers: { Cookie: cookie } });
    assert.equal(apiWithSession.status, 200);
    const remoteHealth = JSON.parse(apiWithSession.body);
    assert.deepEqual(Object.keys(remoteHealth), ['status']);

    const localHealth = JSON.parse((await request({ port, path: '/api/healthz' })).body);
    assert.equal(localHealth.lanEnabled, true);
    assert.equal(localHealth.lanIp, lanAddress);
    assert.ok(localHealth.lanAddresses.some((entry) => entry.address === lanAddress));
    assert.equal(localHealth.opsError, 'internal detail');

    const status = server.getNetworkStatus();
    assert.equal(status.bindAddress, '0.0.0.0');
    assert.equal(status.accessCode, 'ABCD-2345');
    assert.equal(status.lanAddresses[0].url, `http://${lanAddress}:${port}`);

    const localOnly = await request({ port, path: '/api/healthz', headers: { Host: `evil.example:${port}` } });
    assert.equal(localOnly.status, 403);
    assert.ok(expectHost.length > 0);
  } finally {
    await server.close();
  }
});

test('LAN mode rate limits repeated wrong codes', async (t) => {
  const lanAddress = getLanAddresses()[0]?.address ?? null;
  if (!lanAddress) {
    t.skip('No usable local IPv4 address on this machine.');
    return;
  }
  const { dist } = makeDist();
  const server = createDesktopServer({ distDir: dist, lanEnabled: true, lanAccessCode: 'ABCD2345' });
  const { port } = await server.listen(0);
  try {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const res = await request({
        port,
        host: lanAddress,
        method: 'POST',
        path: '/lan-auth',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'code=WRONG999',
      });
      assert.equal(res.status, 401, `attempt ${attempt + 1} returned ${res.status}`);
    }
    const blocked = await request({
      port,
      host: lanAddress,
      method: 'POST',
      path: '/lan-auth',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'code=ABCD-2345',
    });
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers['retry-after']);
  } finally {
    await server.close();
  }
});

test('Socket.IO LAN clients need a session and same origin', async (t) => {
  const lanAddress = getLanAddresses()[0]?.address ?? null;
  if (!lanAddress) {
    t.skip('No usable local IPv4 address on this machine.');
    return;
  }
  const { io } = await import('socket.io-client');
  const { dist } = makeDist();
  const server = createDesktopServer({
    distDir: dist,
    opsModule: createFakeOps(),
    lanEnabled: true,
    lanAccessCode: 'ABCD2345',
    SocketServer,
  });
  const { port } = await server.listen(0);
  const lanUrl = `http://${lanAddress}:${port}`;
  const clients = [];
  const connect = (options) => {
    const client = io(lanUrl, {
      reconnection: false,
      timeout: 2000,
      transports: ['websocket'],
      ...options,
    });
    clients.push(client);
    return client;
  };
  try {
    await new Promise((resolve, reject) => {
      const client = connect({ extraHeaders: { Origin: lanUrl } });
      client.on('connect', () => reject(new Error('unauthenticated client connected')));
      client.on('connect_error', () => resolve());
    });

    const login = await request({
      port,
      host: lanAddress,
      method: 'POST',
      path: '/lan-auth',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'code=ABCD-2345',
    });
    const cookie = cookieFrom(login);

    await new Promise((resolve, reject) => {
      const client = connect({ extraHeaders: { Origin: 'http://evil.example', Cookie: cookie } });
      client.on('connect', () => reject(new Error('cross-origin client connected')));
      client.on('connect_error', () => resolve());
    });

    const client = connect({ extraHeaders: { Origin: lanUrl, Cookie: cookie } });
    await new Promise((resolve, reject) => {
      client.on('connect', resolve);
      client.on('connect_error', reject);
    });
    const reply = await client.timeout(1500).emitWithAck('probe');
    assert.deepEqual(reply, { ok: true });
  } finally {
    for (const client of clients) client.close();
    await server.close();
  }
});
