const { app, BrowserWindow, dialog } = require('electron');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const { Server: SocketServer } = require('socket.io');

let serverInstance = null;
let mainWindow = null;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function resolveAppPaths() {
  const baseDir = app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
  const distDir = path.join(baseDir, 'artifacts', 'blackout-protocol', 'dist');
  const opsPath = path.join(baseDir, 'artifacts', 'api-server', 'dist', 'lib', 'operations.cjs');
  return { baseDir, distDir, opsPath };
}

async function startLocalServer() {
  const { distDir, opsPath } = resolveAppPaths();

  let opsModule = null;
  let opsError = null;
  try {
    if (fs.existsSync(opsPath)) {
      opsModule = require(opsPath);
    } else {
      opsError = `operations.cjs not found at ${opsPath}`;
    }
  } catch (err) {
    opsError = err?.stack || String(err);
  }

  const httpServer = http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];

    if (reqUrl === '/api/healthz') {
      const lanIp = getLanIp();
      const addr = httpServer.address();
      const port = typeof addr === 'object' && addr ? addr.port : 4173;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        status: opsModule ? 'online' : 'degraded',
        lanIp,
        lanUrl: `http://${lanIp}:${port}`,
        opsError,
      }));
      return;
    }

    if (reqUrl === '/api/operation/config') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (opsModule && typeof opsModule.getOperationConfig === 'function') {
        res.end(JSON.stringify(opsModule.getOperationConfig()));
      } else {
        res.end(JSON.stringify({
          minimumPlayers: 2,
          maximumPlayers: 4,
          roomCodeLength: 6,
          roles: [],
        }));
      }
      return;
    }

    if (reqUrl === '/api/operation/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (opsModule && typeof opsModule.getOperationStatus === 'function') {
        res.end(JSON.stringify(opsModule.getOperationStatus()));
      } else {
        res.end(JSON.stringify({ activeRooms: 0, activeSimulationTimers: 0 }));
      }
      return;
    }

    // Serve static files from distDir
    const safeRelPath = reqUrl === '/' ? 'index.html' : reqUrl.replace(/^\/+/, '');
    let filePath = path.join(distDir, safeRelPath);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }

    if (!fs.existsSync(filePath)) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Missing frontend bundle at: ${filePath}\ndistDir exists: ${fs.existsSync(distDir)}`);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });

  const io = new SocketServer(httpServer, {
    path: '/socket.io',
    cors: { origin: '*' },
  });

  if (opsModule && typeof opsModule.registerOperationHandlers === 'function') {
    opsModule.registerOperationHandlers(io);
  }

  await new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(0, '0.0.0.0', () => resolve());
  });

  serverInstance = httpServer;
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 4173;
  return `http://127.0.0.1:${port}`;
}

async function createWindow() {
  const url = await startLocalServer();
  const { baseDir } = resolveAppPaths();
  const windowIcon = process.platform === 'win32' ? 'icon.ico' : 'icon.png';

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'BLACKOUT PROTOCOL',
    icon: path.join(baseDir, 'build', windowIcon),
    backgroundColor: '#070b0e',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Surface any renderer crash or JS error directly on screen instead of a silent blank window.
  // Electron 32+ passes a details object as the second argument; older builds pass positional args.
  mainWindow.webContents.on('console-message', (_event, ...args) => {
    let level = 0;
    let message = '';
    let line = 0;
    let sourceId = '';
    if (args.length === 1 && args[0] && typeof args[0] === 'object') {
      const details = args[0];
      level = details.level === 'error' ? 3 : details.level === 'warning' ? 2 : 0;
      message = String(details.message ?? '');
      line = Number(details.lineNumber ?? 0);
      sourceId = String(details.sourceId ?? '');
    } else {
      [level, message, line, sourceId] = args;
    }
    if (Number(level) >= 3) {
      mainWindow.webContents.executeJavaScript(`
        if (!document.getElementById('bp-err-banner')) {
          const d = document.createElement('div');
          d.id = 'bp-err-banner';
          d.style.cssText = 'position:fixed;inset:20px;z-index:99999;background:#1a0b0e;color:#ff8a93;border:1px solid #f87171;padding:20px;font-family:monospace;white-space:pre-wrap;overflow:auto;';
          d.textContent = ${JSON.stringify(`Renderer Error: ${message}\nSource: ${sourceId}:${line}`)};
          (document.body || document.documentElement).appendChild(d);
        }
      `).catch(() => {});
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[desktop] Failed to load ${validatedURL}: ${errorDescription} (${errorCode})`);
  });

  await mainWindow.loadURL(url);
}

app.whenReady().then(createWindow).catch((err) => {
  dialog.showErrorBox('Startup Error', err?.stack || String(err));
  app.quit();
});

app.on('window-all-closed', () => {
  if (serverInstance) {
    serverInstance.close();
    serverInstance = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
