import fs from 'node:fs';

const port = Number(process.argv[2]);
const screenshotPath = process.argv[3];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error('Usage: node scripts/windows-app-check.mjs <cdp-port> [screenshot-path]');
  process.exit(2);
}

let target = null;
const targetDeadline = Date.now() + 30000;
while (Date.now() < targetDeadline && !target) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`);
    if (res.ok) {
      const targets = await res.json();
      target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl) || null;
    }
  } catch {
    // The window is still starting.
  }
  if (!target) await sleep(500);
}

if (!target) {
  console.error('No Electron page target found on the debugging port.');
  process.exit(1);
}

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', () => reject(new Error('Could not connect to the Electron debugging target.')), { once: true });
});

let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const message = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  if (message.error) reject(new Error(message.error.message || 'CDP error'));
  else resolve(message.result);
});

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'Runtime evaluation failed');
  }
  return result.result.value;
}

let last = null;
const checkDeadline = Date.now() + 30000;
while (Date.now() < checkDeadline) {
  try {
    last = await evaluate(`(async () => {
      const health = await (await fetch('/api/healthz')).json();
      const config = await (await fetch('/api/operation/config')).json();
      return {
        title: document.title,
        healthStatus: health.status,
        healthOpsError: health.opsError || null,
        roleCount: Array.isArray(config.roles) ? config.roles.length : 0,
        scenarioCount: Array.isArray(config.scenarios) ? config.scenarios.length : 0,
        uplinkOnline: document.body.innerText.includes('UPLINK ONLINE'),
        errorBanner: Boolean(document.getElementById('bp-err-banner')),
        bodyTextLength: document.body.innerText.length,
      };
    })()`);
    if (
      last.title === 'BLACKOUT PROTOCOL' &&
      last.healthStatus === 'online' &&
      !last.healthOpsError &&
      last.roleCount === 5 &&
      last.scenarioCount === 3 &&
      last.uplinkOnline &&
      !last.errorBanner
    ) {
      break;
    }
  } catch (err) {
    last = { error: String(err?.message || err) };
  }
  await sleep(500);
}

const passed = Boolean(
  last &&
  last.title === 'BLACKOUT PROTOCOL' &&
  last.healthStatus === 'online' &&
  !last.healthOpsError &&
  last.roleCount === 5 &&
  last.scenarioCount === 3 &&
  last.uplinkOnline &&
  !last.errorBanner,
);
console.log('APP CHECK:', JSON.stringify(last));

if (screenshotPath) {
  try {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(screenshotPath, Buffer.from(shot.data, 'base64'));
    console.log(`Saved app screenshot: ${screenshotPath}`);
  } catch (err) {
    console.error(`Could not save app screenshot: ${err?.message || err}`);
  }
}

ws.close();
if (!passed) {
  console.error('Installed app UI check failed.');
  process.exit(1);
}
