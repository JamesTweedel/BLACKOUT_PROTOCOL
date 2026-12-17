'use strict';

const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { Server: SocketServer } = require('socket.io');
const { createDesktopServer } = require('./server.cjs');

let serverInstance = null;
let mainWindow = null;
let localOrigin = null;
let lanConfigured = false;
let lanActive = false;

function resolveAppPaths() {
  const baseDir = app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
  const distDir = path.join(baseDir, 'artifacts', 'blackout-protocol', 'dist');
  const opsPath = path.join(baseDir, 'artifacts', 'api-server', 'dist', 'lib', 'operations.cjs');
  return { baseDir, distDir, opsPath };
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

function readDesktopConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(getConfigPath(), 'utf8'));
    return { lanMode: parsed?.lanMode === true };
  } catch {
    return { lanMode: false };
  }
}

function writeDesktopConfig(config) {
  const configPath = getConfigPath();
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
}

function getSavedExercisesPath() {
  return path.join(app.getPath('userData'), 'saved-exercises.json');
}

function sanitizeSavedExercises(raw) {
  if (!Array.isArray(raw)) return [];
  const cleanString = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const roleIds = new Set(['hacker', 'engineer', 'technician', 'strategist', 'controller']);
  return raw
    .slice(0, 20)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const roomCode = cleanString(item.roomCode, 12).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const playerId = cleanString(item.playerId, 80);
      const reconnectToken = cleanString(item.reconnectToken, 128);
      const scenarioId = cleanString(item.scenarioId, 48);
      const mode = item.mode === 'solo' ? 'solo' : item.mode === 'multiplayer' ? 'multiplayer' : '';
      if (!roomCode || !playerId || !reconnectToken || !scenarioId || !mode) return null;
      const seconds = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0);
      return {
        roomCode,
        playerId,
        reconnectToken,
        playerName: cleanString(item.playerName, 48) || 'Responder',
        mode,
        scenarioId,
        phase: item.phase === 'complete' ? 'complete' : 'active',
        elapsedSeconds: seconds(item.elapsedSeconds),
        remainingSeconds: seconds(item.remainingSeconds),
        roleId: roleIds.has(item.roleId) ? item.roleId : null,
        savedAt: seconds(item.savedAt),
      };
    })
    .filter(Boolean);
}

function readSavedExercises() {
  try {
    return sanitizeSavedExercises(JSON.parse(fs.readFileSync(getSavedExercisesPath(), 'utf8')));
  } catch {
    return [];
  }
}

function writeSavedExercises(raw) {
  const exercises = sanitizeSavedExercises(raw);
  const configPath = getSavedExercisesPath();
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, `${JSON.stringify(exercises)}\n`, { mode: 0o600 });
  return exercises;
}

function networkStatusPayload() {
  const status = serverInstance?.getNetworkStatus() ?? {
    lanEnabled: lanActive,
    bindAddress: lanActive ? '0.0.0.0' : '127.0.0.1',
    port: 0,
    localUrl: null,
    lanIp: null,
    lanUrl: null,
    lanAddresses: [],
    accessCode: null,
  };
  return {
    ...status,
    configured: lanConfigured,
    restartRequired: lanConfigured !== lanActive,
  };
}

function assertTrustedIpcSender(event) {
  const contents = mainWindow?.webContents;
  const frame = event.senderFrame;
  if (!contents || event.sender !== contents || !frame || frame.parent !== null) {
    throw new Error('Request rejected.');
  }
  if (!localOrigin || frame.origin !== localOrigin) {
    throw new Error('Request rejected.');
  }
}

function isLocalAppUrl(targetUrl) {
  if (!localOrigin) return false;
  try {
    return new URL(targetUrl).origin === localOrigin;
  } catch {
    return false;
  }
}

ipcMain.handle('desktop:get-network-status', (event) => {
  assertTrustedIpcSender(event);
  return networkStatusPayload();
});

ipcMain.handle('desktop:set-lan-mode', (event, enabled) => {
  assertTrustedIpcSender(event);
  if (typeof enabled !== 'boolean') {
    throw new Error('Enter a valid classroom network setting.');
  }
  writeDesktopConfig({ lanMode: enabled });
  lanConfigured = enabled;
  return networkStatusPayload();
});

ipcMain.handle('desktop:restart-app', (event) => {
  assertTrustedIpcSender(event);
  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 75);
  return { ok: true };
});

ipcMain.on('desktop:get-saved-exercises', (event) => {
  try {
    assertTrustedIpcSender(event);
    event.returnValue = readSavedExercises();
  } catch {
    event.returnValue = [];
  }
});

ipcMain.on('desktop:set-saved-exercises', (event, raw) => {
  try {
    assertTrustedIpcSender(event);
    writeSavedExercises(raw);
    event.returnValue = true;
  } catch {
    event.returnValue = false;
  }
});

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

  const config = readDesktopConfig();
  lanActive = config.lanMode === true;
  lanConfigured = lanActive;

  const server = createDesktopServer({
    distDir,
    opsModule,
    opsError,
    lanEnabled: lanActive,
    dataDir: path.join(app.getPath('userData'), 'exercises'),
    SocketServer,
  });
  await server.listen(0);
  serverInstance = server;
  const localUrl = server.getNetworkStatus().localUrl;
  localOrigin = localUrl ? new URL(localUrl).origin : null;
  return localUrl;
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
      preload: path.join(baseDir, 'desktop', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (!isLocalAppUrl(navigationUrl)) event.preventDefault();
  });
  mainWindow.webContents.on('will-redirect', (event, redirectUrl) => {
    if (!isLocalAppUrl(redirectUrl)) event.preventDefault();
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
  const server = serverInstance;
  serverInstance = null;
  if (server) {
    void server.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
