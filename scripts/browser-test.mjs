// Repeatable browser test for BLACKOUT PROTOCOL.
// Starts its own desktop server on a free port, then drives real Chromium
// through one solo exercise and one two-player exercise.
//
// Setup (once): npx playwright install chromium
// Run: npm run test:browser   (rebuilds the desktop bundles, then runs this file)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const { Server: SocketServer } = require('socket.io');
const { createDesktopServer } = require('../desktop/server.cjs');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'artifacts/blackout-protocol/dist');
const opsBundle = path.join(rootDir, 'artifacts/api-server/dist/lib/operations.cjs');

const ROLE_SELECTORS = {
  'Cybersecurity Analyst': '.ws-hacker',
  'Power Systems Engineer': '.ws-engineer',
  'Water Quality Technician': '.ws-technician',
  'Incident Commander': '.ws-strategist',
  'Exercise Controller': '.ws-controller',
};

const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERT: ${message}`);
  console.log(`  ok  ${message}`);
}

async function waitFor(page, label, predicate, arg = null, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(predicate, arg)) return;
    const banner = await page.evaluate(
      () => document.querySelector('.ws-error-banner')?.textContent?.trim() || '',
    );
    if (banner) throw new Error(`Workstation error while waiting for ${label}: ${banner}`);
    await page.waitForTimeout(100);
  }
  const banner = await page.evaluate(
    () => document.querySelector('.ws-error-banner')?.textContent?.trim() || '',
  ).catch(() => '');
  throw new Error(`Timed out waiting for ${label}${banner ? ` (workstation error: ${banner})` : ''}`);
}

async function noErrorBanner(page, label) {
  const banner = await page.evaluate(
    () => document.querySelector('.ws-error-banner')?.textContent?.trim() || '',
  );
  if (banner) throw new Error(`Unexpected workstation error (${label}): ${banner}`);
}

async function openPage(context, name) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`${name} page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${name} console error: ${message.text()}`);
  });
  page.setDefaultTimeout(20000);
  return { page, errors };
}

async function openHome(page, baseUrl) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await waitFor(
    page,
    'home menu ready',
    () => {
      const button = document.querySelector('[data-testid="button-start-solo"]');
      return Boolean(button && !button.disabled);
    },
    null,
    20000,
  );
}

function wsButton(page, name, exact = true) {
  const host = page.locator('.mission-workstation-host');
  return typeof name === 'string'
    ? host.getByRole('button', { name, exact })
    : host.getByRole('button', { name });
}

async function clickButton(page, name, exact = true) {
  await wsButton(page, name, exact).first().click();
}

async function waitButtonDisabled(page, name, timeout = 12000) {
  await waitFor(
    page,
    `${name} disabled`,
    (name) => {
      const button = [...document.querySelectorAll('.mission-workstation-host button')].find(
        (el) => (el.textContent || '').replace(/\s+/g, ' ').trim() === name,
      );
      return Boolean(button && button.disabled);
    },
    name,
    timeout,
  );
}

async function roleTabLabels(page) {
  const labels = await page.locator('.ws-role-tab').allInnerTexts();
  return labels.map(clean);
}

async function openConsole(page, label) {
  await page.locator('.ws-role-tab').filter({ hasText: label }).first().click();
  await waitFor(
    page,
    `${label} tab active`,
    (label) => (document.querySelector('.ws-role-tab.is-active')?.textContent || '').includes(label),
    label,
    8000,
  );
  const consoleToggle = page.locator('[data-testid="button-view-console"]');
  if ((await consoleToggle.count()) > 0 && (await consoleToggle.getAttribute('aria-selected')) !== 'true') {
    await consoleToggle.click();
  }
  await page.waitForSelector('.mission-workstation-host [data-testid="console-view"]');
  const selector = ROLE_SELECTORS[label];
  if (selector) await page.waitForSelector(`.mission-workstation-host ${selector}`);
}

async function waitReadout(page, label, expected, timeout = 15000) {
  await waitFor(
    page,
    `${label} readout "${expected}"`,
    ({ label, expected }) => {
      const item = [...document.querySelectorAll('.ws-readout')].find(
        (el) => (el.querySelector('span')?.textContent || '').replace(/\s+/g, ' ').trim() === label,
      );
      return (item?.querySelector('strong')?.textContent || '').includes(expected);
    },
    { label, expected },
    timeout,
  );
}

async function waitGroup(page, label, expected, mode = 'text', timeout = 10000) {
  await waitFor(
    page,
    `${label} group ${mode} "${expected}"`,
    ({ label, expected, mode }) => {
      const group = [...document.querySelectorAll('.ws-mimic-svg .svg-clickable')].find((el) =>
        (el.textContent || '').includes(label),
      );
      if (!group) return false;
      if (mode === 'class') {
        return [...group.querySelectorAll('rect')].some((rect) =>
          (rect.getAttribute('class') || '').split(/\s+/).includes(expected),
        );
      }
      return (group.textContent || '').includes(expected);
    },
    { label, expected, mode },
    timeout,
  );
}

async function clickGroup(page, label) {
  const clicked = await page.evaluate((label) => {
    const group = [...document.querySelectorAll('.ws-mimic-svg .svg-clickable')].find((el) =>
      (el.textContent || '').includes(label),
    );
    if (!group) return false;
    group.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    return true;
  }, label);
  if (!clicked) throw new Error(`SVG group not found: ${label}`);
}

async function completeEngineer(page) {
  await openConsole(page, 'Power Systems Engineer');

  await clickGroup(page, '52-EF1');
  await waitGroup(page, '52-EF1', 'open', 'class');
  await clickGroup(page, '52-BT1');
  await waitGroup(page, '52-BT1', 'open', 'class');
  await clickGroup(page, 'DS-EF1');
  await waitGroup(page, 'DS-EF1', 'DS-EF1 OPEN', 'text');

  await clickButton(page, 'APPLY LOTO');
  await waitReadout(page, 'ISOLATION / GROUND', 'LOTO LOCKED');
  await clickButton(page, 'PROVE DMM (120V)');
  await waitFor(
    page,
    'DMM proved before testing',
    () => [...document.querySelectorAll('.mission-workstation-host button')].some((button) => (button.textContent || '').replace(/\s+/g, ' ').trim() === 'RE-PROVE 120V'),
    null,
    10000,
  );
  for (const phase of ['A', 'B', 'C']) {
    await clickButton(page, `Ø${phase}: PROBE`);
    await waitFor(
      page,
      `phase ${phase} measured`,
      (phase) => {
        const button = [...document.querySelectorAll('.mission-workstation-host button')].find((el) =>
          (el.textContent || '').replace(/\s+/g, ' ').trim().startsWith(`Ø${phase}:`),
        );
        return Boolean(button && !(button.textContent || '').replace(/\s+/g, ' ').trim().includes('PROBE'));
      },
      phase,
      8000,
    );
  }
  await clickButton(page, 'RE-PROVE 120V');
  await waitFor(
    page,
    'DMM proved after testing',
    () => [...document.querySelectorAll('.mission-workstation-host button')].some((button) => (button.textContent || '').replace(/\s+/g, ' ').trim() === 'DMM PROVED'),
    null,
    10000,
  );
  await clickGroup(page, 'ES-EF1');
  await waitReadout(page, 'ISOLATION / GROUND', 'EARTHED');

  await clickGroup(page, '52-SH');
  await waitGroup(page, '52-SH', 'open', 'class');
  for (const feeder of ['52-HOSP', '52-WTP', '52-COMM']) {
    await clickGroup(page, feeder);
    await waitGroup(page, feeder, 'closed', 'class');
  }
  await clickButton(page, 'LOCK FEEDER SCHEDULE (15 MW)');
  await waitFor(
    page,
    'load sheet locked',
    () => [...document.querySelectorAll('.mission-workstation-host button')].some((button) => (button.textContent || '').replace(/\s+/g, ' ').trim().includes('15 MW LOAD SHEET LOCKED')),
    null,
    10000,
  );
  await clickButton(page, 'START & EXCITE GEN-1');
  await waitFor(
    page,
    'generator controls visible',
    () => [...document.querySelectorAll('.mission-workstation-host button')].some((button) => (button.textContent || '').replace(/\s+/g, ' ').trim() === '+0.15Hz'),
    null,
    10000,
  );

  for (let i = 0; i < 2; i += 1) await clickButton(page, '+0.03pu');
  await waitFor(
    page,
    'generator voltage 1.00 pu',
    () => (document.querySelector('.ws-synchro-metrics')?.textContent || '').includes('VOLT: 1.00 pu'),
    null,
    10000,
  );
  for (let i = 0; i < 2; i += 1) await clickButton(page, '+0.15Hz');
  for (let i = 0; i < 9; i += 1) await clickButton(page, '+0.03Hz');
  await waitFor(
    page,
    'generator frequency 59.97 Hz',
    () => (document.querySelector('.ws-synchro-metrics')?.textContent || '').includes('FREQ: 59.97 Hz'),
    null,
    10000,
  );

  const syncResult = await page.evaluate(async () => {
    const deadline = Date.now() + 50000;
    while (Date.now() < deadline) {
      const banner = document.querySelector('.ws-error-banner')?.textContent?.trim();
      if (banner) return { ok: false, error: banner };
      const text = document.querySelector('.ws-synchro-metrics')?.textContent || '';
      const match = text.match(/PHASE:\s*(-?\d+(?:\.\d+)?)°/);
      if (match && Math.abs(Number(match[1])) <= 6) {
        const button = [...document.querySelectorAll('.mission-workstation-host button')].find(
          (el) => (el.textContent || '').replace(/\s+/g, ' ').trim() === 'CLOSE 52-G1',
        );
        if (button && !button.disabled) {
          button.click();
          return { ok: true, phase: Number(match[1]) };
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return { ok: false, error: 'synchroscope did not reach the sync window in 50s' };
  });
  if (!syncResult.ok) throw new Error(`Could not close 52-G1: ${syncResult.error}`);
  console.log(`  ok  synchroscope window reached at ${syncResult.phase.toFixed(1)}°`);

  await waitFor(
    page,
    'microgrid restored',
    () => {
      const complete = document.querySelector('.ws-engineer .ws-complete')?.textContent || '';
      const bus = [...document.querySelectorAll('.ws-engineer .ws-readout')].find((el) =>
        (el.querySelector('span')?.textContent || '').replace(/\s+/g, ' ').trim() === '13.8 kV MAIN BUS A',
      )?.querySelector('strong')?.textContent || '';
      return complete.includes('MICROGRID ENERGIZED') && bus.includes('13.8 kV') && bus.includes('60.00 Hz');
    },
    null,
    15000,
  );
  await noErrorBanner(page, 'power restoration');
  console.log('  ok  engineer restored power');
}

async function completeHacker(page) {
  await openConsole(page, 'Cybersecurity Analyst');
  const input = page.locator('.ws-term-form input');
  const run = async (command) => {
    await input.fill(command);
    await input.press('Enter');
  };

  await run('iptables -A INPUT -s 198.51.100.24 -p tcp --dport 20000 -j DROP');
  await waitReadout(page, 'FIREWALL IOC', 'STAGED');
  await run('quarantine edge-relay-02');
  await waitReadout(page, 'EDGE-RELAY-02', 'QUARANTINED');
  await run('radio-ctl --chan 7 --cipher AES-256 --key INCIDENT-26');
  await waitReadout(page, 'DISPATCH REPEATERS', 'CH-7 AES-256 SYNC');
  await waitFor(
    page,
    'cyber restored banner',
    () => (document.querySelector('.ws-hacker .ws-complete')?.textContent || '').includes('OT NETWORK & DISPATCH CRYPTO SECURED'),
    null,
    15000,
  );
  await noErrorBanner(page, 'comms restoration');
  console.log('  ok  hacker restored telemetry and radio comms');
}

async function setRangeValue(locator, value) {
  await locator.evaluate((element, nextValue) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(element, String(nextValue));
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function completeTechnician(page, { checkSliderAfterSwitch = true } = {}) {
  await openConsole(page, 'Water Quality Technician');
  await waitReadout(page, 'WTP FEEDER 52-WTP', '13.8 kV ONLINE');

  await clickGroup(page, 'XV-101');
  await waitGroup(page, 'XV-101', 'XV-101 SHUT', 'text');
  await clickGroup(page, 'XV-202');
  await waitGroup(page, 'XV-202', 'XV-202 OPEN', 'text');

  const slider = page.locator('.ws-technician input[type="range"]');
  await setRangeValue(slider, 72);
  await waitFor(
    page,
    'VFD slider shows 72%',
    () => [...document.querySelectorAll('.ws-technician span')].some((el) => (el.textContent || '').includes('P-204 VFD (72%')),
    null,
    5000,
  );
  await clickButton(page, 'APPLY VFD');
  await waitFor(
    page,
    'pump running',
    () => {
      const button = [...document.querySelectorAll('.mission-workstation-host button')].find(
        (el) => (el.textContent || '').replace(/\s+/g, ' ').trim() === 'PROVE FLOW BAND',
      );
      return Boolean(button && !button.disabled);
    },
    null,
    10000,
  );

  if (checkSliderAfterSwitch) {
    await openConsole(page, 'Incident Commander');
    await openConsole(page, 'Water Quality Technician');
    const savedValue = await page.locator('.ws-technician input[type="range"]').inputValue();
    assert(savedValue === '72', `VFD slider keeps the pump setting after switching consoles (${savedValue}%)`);
  }

  await clickButton(page, 'PROVE FLOW BAND');

  await page.getByPlaceholder('Sample ID (e.g. GC-RW-041)').fill('GC-RW-041');
  await page.getByPlaceholder('Tamper Seal # (e.g. SEAL-8841)').fill('SEAL-8841');
  await page.getByPlaceholder('Cond Low (µS/cm)').fill('1413');
  await page.getByPlaceholder('Cond High (µS/cm)').fill('12880');
  await page.getByPlaceholder('Turb Zero (NTU)').fill('0');
  await page.getByPlaceholder('Turb Span (NTU)').fill('20');
  await page.getByPlaceholder('pH Low Buffer').fill('4');
  await page.getByPlaceholder('pH Mid Buffer').fill('7');

  await clickButton(page, '1. LOG CUSTODY');
  await waitButtonDisabled(page, '1. LOG CUSTODY');
  await clickButton(page, '2. CALIBRATE BENCH');
  await waitButtonDisabled(page, '2. CALIBRATE BENCH');
  await clickButton(page, '3. ANALYZE RAW');
  await waitFor(
    page,
    'raw sample analyzed',
    () => (document.querySelector('.ws-technician')?.innerText || '').includes('Raw sample GC-RW-041'),
    null,
    12000,
  );

  await page.locator('.ws-technician select').selectOption('hypochlorite');
  await page.locator('.ws-technician input[placeholder="Mass (lb)"]').fill('2085');
  await clickButton(page, 'INJECT CHEMICAL BATCH');
  await waitButtonDisabled(page, 'INJECT CHEMICAL BATCH');

  for (const assay of ['TURB ASSAY', 'COND ASSAY', 'CL2 ASSAY']) {
    await clickButton(page, assay);
    await waitButtonDisabled(page, assay);
  }

  await clickButton(page, 'SIGN QC RELEASE & UNLOCK XV-305');
  await waitReadout(page, 'QC RELEASE', 'SIGNED / UNLOCKED');
  await clickGroup(page, 'XV-305');
  await waitGroup(page, 'XV-305', 'XV-305 OPEN', 'text');
  await waitFor(
    page,
    'potable water restored',
    () => (document.querySelector('.ws-technician .ws-complete')?.textContent || '').includes('POTABLE WATER CERTIFIED & ONLINE'),
    null,
    10000,
  );
  await noErrorBanner(page, 'water restoration');
  console.log('  ok  technician restored potable water');
}

async function completeStrategist(page) {
  await openConsole(page, 'Incident Commander');
  await page.locator('.ws-route-choice button').filter({ hasText: 'NORTH RIDGE ROAD' }).click();
  await waitFor(
    page,
    'north ridge corridor selected',
    () => {
      const button = [...document.querySelectorAll('.ws-route-choice button')].find((el) =>
        (el.textContent || '').includes('NORTH RIDGE ROAD'),
      );
      return Boolean(button && button.classList.contains('selected'));
    },
    null,
    5000,
  );

  const unitStep = (name) => page.locator('.ws-team-bench .ws-operation-step').filter({ hasText: name });
  const waitStatus = async (unitLabel) => {
    await waitFor(
      page,
      `${unitLabel} dispatched`,
      (unitLabel) => {
        const step = [...document.querySelectorAll('.ws-team-bench .ws-operation-step')].find((el) =>
          (el.textContent || '').includes(unitLabel),
        );
        return Boolean(step && /Status:\s*(EN_ROUTE|ON_SCENE)/.test(step.textContent || ''));
      },
      unitLabel,
      10000,
    );
  };

  await page.locator('.ws-map-zone.clinic button').click();
  await waitStatus('High-Water Rescue Alpha');
  await unitStep('High-Water Rescue Bravo').getByRole('button', { name: 'SELECT UNIT', exact: true }).click();
  await waitFor(
    page,
    'Bravo selected for dispatch',
    () => {
      const step = [...document.querySelectorAll('.ws-team-bench .ws-operation-step')].find((el) =>
        (el.textContent || '').includes('High-Water Rescue Bravo'),
      );
      return Boolean(step && (step.textContent || '').includes('SELECTED FOR DISPATCH'));
    },
    null,
    5000,
  );
  await page.locator('.ws-map-zone.care button').click();
  await waitStatus('High-Water Rescue Bravo');

  await waitFor(
    page,
    'both units on scene',
    () =>
      ['High-Water Rescue Alpha', 'High-Water Rescue Bravo'].every((label) => {
        const step = [...document.querySelectorAll('.ws-team-bench .ws-operation-step')].find((el) =>
          (el.textContent || '').includes(label),
        );
        return Boolean(step && [...step.querySelectorAll('button')].some((button) => (button.textContent || '').includes('ORDER RTB')));
      }),
    null,
    30000,
  );
  for (const label of ['High-Water Rescue Alpha', 'High-Water Rescue Bravo']) {
    await unitStep(label).getByRole('button', { name: /ORDER RTB/ }).click();
  }

  await waitFor(
    page,
    'all 49 evacuees at the shelter',
    () => (document.querySelector('.ws-strategist')?.innerText || '').includes('(49/49 AT SHELTER)'),
    null,
    30000,
  );
  const counts = page.locator('.ws-lab-controls.three input');
  await counts.nth(0).fill('18');
  await counts.nth(1).fill('31');
  await counts.nth(2).fill('49');
  await page.locator('.mission-workstation-host button').filter({ hasText: 'CERTIFY SHELTER CENSUS' }).click();
  await waitFor(
    page,
    'after-action report',
    () => Boolean(document.querySelector('[data-testid="after-action-report"]')),
    null,
    15000,
  );
  await waitFor(
    page,
    'evacuation restored banner',
    () => (document.querySelector('.ws-strategist .ws-complete')?.textContent || '').includes('EVACUATION ACCOUNTED FOR'),
    null,
    10000,
  );
  await noErrorBanner(page, 'evacuation closeout');
  console.log('  ok  strategist reconciled all 49 evacuees');
}

async function readAar(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid="after-action-report"]');
    if (!root) return null;
    const cleanText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
    return {
      readouts: [...root.querySelectorAll('.ws-status-strip .ws-readout')].map((el) => [
        cleanText(el.querySelector('span')?.textContent),
        cleanText(el.querySelector('strong')?.textContent),
      ]),
      areas: [...root.querySelectorAll('.ws-aar-area')].map((el) => ({
        label: cleanText(el.querySelector('.ws-aar-area-head span')?.textContent),
        score: cleanText(el.querySelector('.ws-aar-area-head strong')?.textContent),
        note: cleanText(el.querySelector('.ws-aar-note')?.textContent),
      })),
      people: [...root.querySelectorAll('.ws-aar-person')].map((el) => ({
        name: cleanText(el.querySelector('strong')?.textContent),
        roles: cleanText(el.querySelector('span')?.textContent),
        summary: cleanText(el.querySelector('small')?.textContent),
      })),
      timeline: [...root.querySelectorAll('.ws-aar-timeline-row')].map((el) => cleanText(el.innerText)),
      text: cleanText(root.innerText),
    };
  });
}

function checkAarShape(aar, expectedPeople, label) {
  assert(Boolean(aar), `${label}: after-action report is visible`);
  assert(aar.areas.length === 7, `${label}: report scores all seven evaluation areas`);
  assert(aar.people.length === expectedPeople.length, `${label}: report lists ${expectedPeople.length} responder(s)`);
  for (const name of expectedPeople) {
    assert(aar.people.some((person) => person.name === name), `${label}: report includes ${name}`);
  }
  assert(aar.text.includes('OBJECTIVES MET'), `${label}: report shows objectives met`);
  assert(aar.timeline.length > 10, `${label}: report timeline has ${aar.timeline.length} entries`);
  const overall = aar.readouts.find(([label]) => label === 'Overall rating')?.[1] || '';
  assert(/·\s*\d+\/100/.test(overall), `${label}: overall rating is scored (${overall})`);
  return overall;
}

async function checkRestoredSystems(page, roles, label) {
  const targetCount = await page.evaluate(() => document.querySelectorAll('.mission-target-row.is-energized').length);
  assert(targetCount === 4, `${label}: all four objectives show secured`);
  const secured = await page.evaluate(
    () => [...document.querySelectorAll('.mission-identity-item')].some((el) => (el.textContent || '').includes('4 / 4')),
  );
  assert(secured, `${label}: identity strip shows 4 / 4 objectives`);

  const expectedBanners = {
    'Power Systems Engineer': 'MICROGRID ENERGIZED & SYNCHRONIZED',
    'Cybersecurity Analyst': 'OT NETWORK & DISPATCH CRYPTO SECURED',
    'Water Quality Technician': 'POTABLE WATER CERTIFIED & ONLINE',
    'Incident Commander': 'EVACUATION ACCOUNTED FOR',
  };
  for (const role of roles) {
    await openConsole(page, role);
    const complete = await page.evaluate(
      () => document.querySelector('.mission-workstation-host .ws-complete')?.textContent || '',
    );
    assert(complete.includes(expectedBanners[role]), `${label}: ${role} shows restored banner`);
    if (role === 'Water Quality Technician') {
      const slider = await page.locator('.ws-technician input[type="range"]').inputValue();
      assert(slider === '72', `${label}: VFD slider shows saved pump setting (${slider}%)`);
    }
  }
}

async function checkWorkstationLayout(page, width, roles, label) {
  await page.setViewportSize({ width, height: 900 });
  for (const role of roles) {
    await openConsole(page, role);
    const problems = await page.evaluate(() => {
      const issues = [];
      const host = document.querySelector('.mission-workstation-host');
      const card = host?.querySelector('.ws-card');
      if (!host || !card) return ['workstation host or card missing'];
      const viewportWidth = window.innerWidth;
      const cardRect = card.getBoundingClientRect();
      if (document.documentElement.scrollWidth > viewportWidth + 1) {
        issues.push(`page scrollWidth ${document.documentElement.scrollWidth} > viewport ${viewportWidth}`);
      }
      if (host.scrollWidth > host.clientWidth + 1) {
        issues.push(`workstation host scrollWidth ${host.scrollWidth} > ${host.clientWidth}`);
      }
      if (card.scrollWidth > card.clientWidth + 1) {
        issues.push(`workstation card scrollWidth ${card.scrollWidth} > ${card.clientWidth}`);
      }
      const containers = card.querySelectorAll(
        '.ws-operation-step, .ws-map-grid, .ws-route-choice, .ws-team-bench, .ws-lab-controls, .ws-status-strip',
      );
      for (const container of containers) {
        if (container.scrollWidth > container.clientWidth + 1) {
          issues.push(`${container.className.split(' ')[0]} scrollWidth ${container.scrollWidth} > ${container.clientWidth}`);
        }
      }
      const controls = [...card.querySelectorAll('button, input, select, textarea')].filter((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      });
      const controlName = (el) =>
        el.getAttribute('placeholder') ||
        el.getAttribute('aria-label') ||
        (el.textContent || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 36) ||
        el.tagName;
      for (const el of controls) {
        const rect = el.getBoundingClientRect();
        const name = controlName(el);
        if (rect.left < -0.5 || rect.right > viewportWidth + 0.5) {
          issues.push(`"${name}" outside viewport (${rect.left.toFixed(1)}..${rect.right.toFixed(1)})`);
        }
        if (rect.left < cardRect.left - 1 || rect.right > cardRect.right + 1) {
          issues.push(`"${name}" outside card (${rect.left.toFixed(1)}..${rect.right.toFixed(1)})`);
        }
        if (
          (el.tagName === 'INPUT' || el.tagName === 'SELECT') &&
          el.type !== 'range' &&
          el.scrollWidth > el.clientWidth + 2
        ) {
          issues.push(`"${name}" content clipped (${el.scrollWidth} > ${el.clientWidth})`);
        }
      }
      for (const step of card.querySelectorAll('.ws-operation-step')) {
        const stepRect = step.getBoundingClientRect();
        for (const el of step.querySelectorAll('button, input, select, textarea')) {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (rect.left < stepRect.left - 1 || rect.right > stepRect.right + 1) {
            issues.push(
              `"${controlName(el)}" outside step (${rect.left.toFixed(1)}..${rect.right.toFixed(1)} / step ${stepRect.left.toFixed(1)}..${stepRect.right.toFixed(1)})`,
            );
          }
        }
      }
      return [...new Set(issues)];
    });
    if (problems.length > 0) {
      throw new Error(`${label}: ${role} layout at ${width}px has issues: ${problems.join('; ')}`);
    }
    console.log(`  ok  ${label}: ${role} layout at ${width}px`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function waitForSavedList(page, label) {
  await waitFor(
    page,
    label,
    () => Boolean(document.querySelector('[data-testid="saved-exercises"] .saved-exercise-row')),
    null,
    15000,
  );
}

async function missionClockSeconds(page) {
  return page.evaluate(() => {
    const match = (document.querySelector('.mission-phase-stamp')?.textContent || '').match(/WINDOW\s+(\d{2}):(\d{2})/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  });
}

async function runSoloExercise(browser, baseUrl) {
  console.log('\nSolo exercise');
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const { page, errors } = await openPage(context, 'solo');
  try {
    await openHome(page, baseUrl);
    await page.getByTestId('button-start-solo').click();
    await page.getByTestId('input-callsign-solo').fill('SOLO-TEST');
    await page.getByTestId('button-confirm-solo').click();
    await page.waitForSelector('[data-testid="button-start-operation"]');
    await waitFor(
      page,
      'solo lobby ready',
      () => {
        const button = document.querySelector('[data-testid="button-start-operation"]');
        return Boolean(button && !button.disabled);
      },
      null,
      15000,
    );
    await page.getByTestId('button-start-operation').click();
    await page.waitForSelector('.mission-shell');
    await waitFor(
      page,
      'five solo console tabs',
      () => document.querySelectorAll('.ws-role-tab').length === 5,
      null,
      10000,
    );
    const tabs = await roleTabLabels(page);
    assert(tabs.length === 5 && tabs.includes('Exercise Controller'), 'solo console switcher shows four specialists and controller');
    await page.waitForSelector('[data-testid="field-view-engineer"] .fpv-stage');
    console.log('  ok  solo exercise opens in first-person field view');

    await completeEngineer(page);

    const clockBeforeLeave = await missionClockSeconds(page);
    assert(clockBeforeLeave !== null, 'solo mission clock is visible before save and leave');
    await page.getByTestId('button-save-leave').click();
    await waitForSavedList(page, 'saved solo exercise listed on the main menu');
    const savedSoloText = clean(await page.locator('.saved-exercise-row').first().innerText()).toLowerCase();
    assert(savedSoloText.includes('gulf coast cascade failure'), `saved solo card names the scenario (${savedSoloText.slice(0, 80)})`);
    assert(savedSoloText.includes('in progress'), 'saved solo card shows the exercise is in progress');
    const s1CardId = await page.locator('.saved-exercise-row').first().getAttribute('data-testid');
    const s1RoomCode = s1CardId.replace('saved-exercise-', '');
    console.log('  ok  solo exercise saved and listed on the main menu');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForSavedList(page, 'saved solo exercise listed after page reload');
    await page.waitForTimeout(2200);

    // Open a second solo exercise, then go back to the menu while it is still
    // active. Resuming the first exercise must detach, save, and pause the second.
    await page.getByTestId('button-start-solo').click();
    await page.getByTestId('input-callsign-solo').fill('SOLO-SECOND');
    await page.getByTestId('button-confirm-solo').click();
    await page.waitForSelector('[data-testid="button-start-operation"]');
    await page.getByTestId('button-start-operation').click();
    await page.waitForSelector('.mission-shell');
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.history.back());
    await waitFor(
      page,
      'home shows two saved exercises',
      () => document.querySelectorAll('[data-testid="saved-exercises"] .saved-exercise-row').length === 2,
      null,
      15000,
    );
    const savedCardIds = await page.locator('.saved-exercise-row').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-testid')));
    const s2CardId = savedCardIds.find((id) => id && id !== `saved-exercise-${s1RoomCode}`);
    const s2RoomCode = s2CardId.replace('saved-exercise-', '');
    assert(Boolean(s2RoomCode) && s2RoomCode !== s1RoomCode, `second solo exercise saved as channel ${s2RoomCode}`);

    await page.getByTestId(`button-resume-exercise-${s1RoomCode}`).click();
    await page.waitForSelector('.mission-shell');
    await waitFor(
      page,
      'engineer state restored after resume',
      () => (document.querySelector('.ws-engineer .ws-complete')?.textContent || '').includes('MICROGRID ENERGIZED'),
      null,
      10000,
    );
    await page.waitForTimeout(300);
    const switchStatus = await (await fetch(`${baseUrl}/api/operation/status`)).json();
    assert(switchStatus.activeSimulationTimers === 1, `switching exercises stopped the old room timer (${switchStatus.activeSimulationTimers} timer active)`);
    const clockAfterResume = await missionClockSeconds(page);
    assert(
      clockAfterResume !== null && clockAfterResume >= clockBeforeLeave - 1,
      `solo clock stayed paused while away (before ${clockBeforeLeave}s, after ${clockAfterResume}s)`,
    );
    assert(errors.length === 0, `solo browser logged no errors after resume${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    console.log('  ok  resumed first solo exercise and left the second saved and paused');

    await completeHacker(page);
    await completeTechnician(page);
    await completeStrategist(page);

    const aar = await readAar(page);
    const overall = checkAarShape(aar, ['SOLO-TEST'], 'solo');
    console.log(`  ok  solo AAR: ${overall} · ${aar.timeline.length} timeline entries`);
    await checkRestoredSystems(
      page,
      ['Power Systems Engineer', 'Cybersecurity Analyst', 'Water Quality Technician', 'Incident Commander'],
      'solo',
    );

    const allConsoleRoles = [
      'Power Systems Engineer',
      'Cybersecurity Analyst',
      'Water Quality Technician',
      'Incident Commander',
      'Exercise Controller',
    ];
    for (const width of [1280, 681]) {
      await checkWorkstationLayout(page, width, allConsoleRoles, 'solo');
    }
    await page.getByTestId('button-save-leave').click();
    await waitForSavedList(page, 'completed solo exercise listed on the main menu');
    const completedSoloText = clean(await page.getByTestId(`saved-exercise-${s1RoomCode}`).innerText()).toLowerCase();
    assert(completedSoloText.includes('complete') && completedSoloText.includes('aar ready'), 'saved solo card shows the completed after-action report is ready');

    await page.getByTestId(`button-discard-exercise-${s2RoomCode}`).click();
    await waitFor(
      page,
      'discarded second exercise removed from menu',
      (id) => !document.querySelector(`[data-testid="${id}"]`),
      `saved-exercise-${s2RoomCode}`,
      10000,
    );
    assert((await page.getByTestId(`saved-exercise-${s1RoomCode}`).count()) === 1, 'discarding one saved exercise keeps the other');
    console.log('  ok  discarded the second saved solo exercise');

    await page.getByTestId(`button-resume-exercise-${s1RoomCode}`).click();
    await page.waitForSelector('.mission-shell');
    await waitFor(
      page,
      'solo after-action report restored',
      () => Boolean(document.querySelector('[data-testid="after-action-report"]')),
      null,
      15000,
    );
    const resumedAar = await readAar(page);
    assert(resumedAar?.text === aar.text, 'resumed completed solo exercise shows the same after-action report');
    console.log('  ok  completed solo exercise resumed with the same AAR');

    await page.getByTestId('button-save-leave').click();
    await waitForSavedList(page, 'completed solo exercise listed again before discard');
    await page.getByTestId(`button-discard-exercise-${s1RoomCode}`).click();
    await waitFor(
      page,
      'last saved exercise removed from menu',
      () => !document.querySelector('[data-testid="saved-exercises"]'),
      null,
      10000,
    );
    const discardStatus = await (await fetch(`${baseUrl}/api/operation/status`)).json();
    assert(discardStatus.activeSimulationTimers === 0, 'no simulation timers remain after discarding saved exercises');
    console.log('  ok  discarded the last saved solo exercise');
    assert(errors.length === 0, `solo browser logged no console or page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    return aar;
  } finally {
    await context.close();
  }
}

async function runMultiplayerExercise(browser, baseUrl) {
  console.log('\nTwo-player exercise');
  const hostContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const guestContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const host = await openPage(hostContext, 'host');
  const guest = await openPage(guestContext, 'guest');
  try {
    await openHome(host.page, baseUrl);
    await openHome(guest.page, baseUrl);

    await host.page.getByTestId('button-open-create').click();
    await host.page.getByTestId('input-callsign-create').fill('Host-One');
    await host.page.getByTestId('button-capacity-2').click();
    await host.page.getByTestId('button-create-room').click();
    await host.page.waitForSelector('[data-testid="text-room-code"]');
    const roomCode = clean(await host.page.getByTestId('text-room-code').innerText());
    assert(roomCode.length >= 4, `room created with code ${roomCode}`);

    await guest.page.getByTestId('button-open-join').click();
    await guest.page.getByTestId('input-callsign-join').fill('Join-Two');
    await guest.page.getByTestId('input-room-code').fill(roomCode);
    await guest.page.getByTestId('button-join-room').click();
    await guest.page.waitForSelector('[data-testid="text-room-code"]');
    await waitFor(
      guest.page,
      'guest lobby shows room code',
      (code) => (document.querySelector('[data-testid="text-room-code"]')?.textContent || '').replace(/\s+/g, ' ').trim() === code,
      roomCode,
      15000,
    );
    await waitFor(
      host.page,
      'host sees two connected responders',
      () => (document.querySelector('[data-testid="text-player-count"]')?.textContent || '').includes('2 ONLINE'),
      null,
      15000,
    );

    await host.page.getByTestId('button-select-role-engineer').click();
    await waitFor(
      host.page,
      'host selected engineer',
      () => Boolean(document.querySelector('[data-testid="button-select-role-engineer"]')?.classList.contains('selected')),
      null,
      10000,
    );
    await guest.page.getByTestId('button-select-role-hacker').click();
    await waitFor(
      guest.page,
      'guest selected hacker',
      () => Boolean(document.querySelector('[data-testid="button-select-role-hacker"]')?.classList.contains('selected')),
      null,
      10000,
    );
    await waitFor(
      host.page,
      'host ready to deploy',
      () => {
        const button = document.querySelector('[data-testid="button-start-operation"]');
        return Boolean(button && !button.disabled);
      },
      null,
      15000,
    );
    await host.page.getByTestId('button-start-operation').click();
    await host.page.waitForSelector('.mission-shell');
    await guest.page.waitForSelector('.mission-shell');

    const hostTabs = await roleTabLabels(host.page);
    const guestTabs = await roleTabLabels(guest.page);
    assert(
      JSON.stringify(hostTabs) === JSON.stringify(['Power Systems Engineer', 'Water Quality Technician', 'Incident Commander']),
      `host console switcher has assigned engineer plus unassigned technician and commander (${hostTabs.join(' / ')})`,
    );
    assert(
      JSON.stringify(guestTabs) === JSON.stringify(['Cybersecurity Analyst', 'Water Quality Technician', 'Incident Commander']),
      `guest console switcher has assigned hacker plus unassigned technician and commander (${guestTabs.join(' / ')})`,
    );
    assert(
      !hostTabs.includes('Exercise Controller') && !guestTabs.includes('Exercise Controller'),
      'responder switchers do not offer the controller console',
    );

    // Guest switches to an unassigned console and back before running the shell.
    await openConsole(guest.page, 'Water Quality Technician');
    await openConsole(guest.page, 'Cybersecurity Analyst');
    console.log('  ok  guest switched to an unassigned console and returned');

    await completeEngineer(host.page);
    await completeHacker(guest.page);

    await guest.page.getByTestId('button-save-leave').click();
    await waitForSavedList(guest.page, 'guest saved multiplayer exercise listed on the main menu');
    const guestSavedText = clean(await guest.page.locator('.saved-exercise-row').first().innerText()).toLowerCase();
    assert(guestSavedText.includes('multiplayer') && guestSavedText.includes('in progress'), 'guest saved card shows the multiplayer exercise is in progress');
    console.log('  ok  guest saved and left while the host kept working');

    await completeTechnician(host.page);
    await completeStrategist(host.page);

    await guest.page.locator('.saved-exercise-row .primary-button').first().click();
    await guest.page.waitForSelector('.mission-shell');
    await waitFor(
      guest.page,
      'guest after-action report after resume',
      () => Boolean(document.querySelector('[data-testid="after-action-report"]')),
      null,
      15000,
    );
    const resumedGuestTabs = await roleTabLabels(guest.page);
    assert(JSON.stringify(resumedGuestTabs) === JSON.stringify(guestTabs), 'guest keeps the same console tabs after resume');
    console.log('  ok  guest resumed the saved multiplayer exercise');
    const hostAar = await readAar(host.page);
    const guestAar = await readAar(guest.page);
    const hostOverall = checkAarShape(hostAar, ['Host-One', 'Join-Two'], 'multiplayer host');
    checkAarShape(guestAar, ['Host-One', 'Join-Two'], 'multiplayer guest');
    assert(JSON.stringify(hostAar.readouts) === JSON.stringify(guestAar.readouts), 'both players see the same AAR readouts');
    assert(JSON.stringify(hostAar.areas) === JSON.stringify(guestAar.areas), 'both players see the same evaluation area scores');
    assert(JSON.stringify(hostAar.people) === JSON.stringify(guestAar.people), 'both players see the same responder reports');
    assert(JSON.stringify(hostAar.timeline) === JSON.stringify(guestAar.timeline), 'both players see the same AAR timeline');
    assert(hostAar.text === guestAar.text, 'both players see identical after-action report text');
    console.log(`  ok  matching multiplayer AAR: ${hostOverall} · ${hostAar.timeline.length} timeline entries`);

    await checkRestoredSystems(
      host.page,
      ['Power Systems Engineer', 'Water Quality Technician', 'Incident Commander'],
      'multiplayer host',
    );
    await checkRestoredSystems(guest.page, ['Cybersecurity Analyst'], 'multiplayer guest');

    const hostRoles = ['Power Systems Engineer', 'Water Quality Technician', 'Incident Commander'];
    const guestRoles = ['Cybersecurity Analyst', 'Water Quality Technician', 'Incident Commander'];
    for (const width of [1280, 681]) {
      await checkWorkstationLayout(host.page, width, hostRoles, 'multiplayer host');
      await checkWorkstationLayout(guest.page, width, guestRoles, 'multiplayer guest');
    }

    assert(host.errors.length === 0, `host browser logged no console or page errors${host.errors.length ? `: ${host.errors.join(' | ')}` : ''}`);
    assert(guest.errors.length === 0, `guest browser logged no console or page errors${guest.errors.length ? `: ${guest.errors.join(' | ')}` : ''}`);
    return { hostAar, guestAar };
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
}

async function waitFieldText(page, text, timeout = 15000) {
  await waitFor(
    page,
    `field text "${text}"`,
    (expected) => (document.querySelector('.mission-workstation-host')?.innerText || '').includes(expected),
    text,
    timeout,
  );
}

async function openFieldRole(page, label, role) {
  await page.locator('.ws-role-tab').filter({ hasText: label }).first().click();
  await waitFor(
    page,
    `${label} field tab active`,
    (label) => (document.querySelector('.ws-role-tab.is-active')?.textContent || '').includes(label),
    label,
    8000,
  );
  await page.waitForSelector(`[data-testid="field-view-${role}"] .fpv-stage`);
}

async function pressHeldControl(page, testId, holdMs = 650) {
  const control = page.getByTestId(testId);
  await control.scrollIntoViewIfNeeded();
  await page.waitForTimeout(80);
  const box = await control.boundingBox();
  if (!box) throw new Error(`Field control is not visible: ${testId}`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
  await page.waitForTimeout(120);
}

async function holdFieldControl(page, testId, holdMs = 650) {
  await waitFor(
    page,
    `${testId} enabled`,
    (id) => {
      const control = document.querySelector(`[data-testid="${id}"]`);
      return Boolean(control && !control.disabled);
    },
    testId,
    15000,
  );
  await pressHeldControl(page, testId, holdMs);
  await noErrorBanner(page, `field control ${testId}`);
}

async function checkFieldDraftRetention(page) {
  const host = page.locator('.mission-workstation-host');

  // Engineer: unsent governor and AVR settings, plus reset-to-live.
  await setRangeValue(page.getByTestId('fpv-governor'), 59.97);
  await setRangeValue(page.getByTestId('fpv-avr'), 1.01);
  await waitFieldText(page, 'GOVERNOR SET-POINT · 59.97 Hz');
  await waitFieldText(page, 'AVR VOLTAGE SET-POINT · 1.01 pu');
  assert(await page.getByTestId('fpv-governor-unsent').isVisible(), 'FPV engineer governor draft shows an unsent mark');
  assert((await page.getByTestId('fpv-governor-unsent').innerText()).includes('Live: 60.00 Hz'), 'FPV engineer governor draft shows the live value');
  await page.getByTestId('fpv-governor-reset').click();
  await waitFor(
    page,
    'governor draft reset to live',
    () => {
      const input = document.querySelector('[data-testid="fpv-governor"]');
      return Boolean(input && Number(input.value) === 60 && !document.querySelector('[data-testid="fpv-governor-unsent"]'));
    },
    null,
    8000,
  );
  await setRangeValue(page.getByTestId('fpv-governor'), 59.97);
  await waitFieldText(page, 'GOVERNOR SET-POINT · 59.97 Hz');

  // Hacker: unsent terminal command.
  await openFieldRole(page, 'Cybersecurity Analyst', 'hacker');
  await page.waitForSelector('.fpv-laptop-bezel .ws-term-form input');
  await page.locator('.fpv-laptop-bezel .ws-term-form input').fill('quarantine edge-');
  assert(await page.getByTestId('fpv-hacker-draft-unsent').isVisible(), 'FPV hacker draft shows an unsent mark');
  assert(await page.getByTestId('fpv-hacker-draft-reset').isVisible(), 'FPV hacker draft shows a clear button');
  await page.getByTestId('button-view-console').click();
  await page.waitForSelector('[data-testid="console-view"]');
  assert(
    (await page.locator('.mission-workstation-host .ws-term-form input').inputValue()) === 'quarantine edge-',
    'FPV hacker draft command stays in the terminal after switching to the console view',
  );
  await page.getByTestId('button-view-field').click();
  await page.waitForSelector('[data-testid="field-view-hacker"] .fpv-stage');
  assert(
    (await page.locator('.fpv-laptop-bezel .ws-term-form input').inputValue()) === 'quarantine edge-',
    'FPV hacker draft command stays in the terminal after returning to the field view',
  );
  assert(await page.getByTestId('fpv-hacker-draft-unsent').isVisible(), 'FPV hacker draft keeps its unsent mark after view changes');
  await page.locator('.fpv-laptop-bezel .ws-term-form input').fill('');

  // Technician: bench fields, chemical selection, dose, and VFD setting.
  await openFieldRole(page, 'Water Quality Technician', 'technician');
  await host.getByPlaceholder('Sample ID (e.g. GC-RW-041)').fill('DRAFT-GC-011');
  await host.getByPlaceholder('Tamper Seal # (e.g. SEAL-8841)').fill('DRAFT-SEAL-01');
  await host.getByPlaceholder('Cond Low (µS/cm)').fill('1400');
  await host.getByPlaceholder('Cond High (µS/cm)').fill('12800');
  await host.getByPlaceholder('Turb Zero (NTU)').fill('1');
  await host.getByPlaceholder('Turb Span (NTU)').fill('19');
  await host.getByPlaceholder('pH Low Buffer').fill('4.1');
  await host.getByPlaceholder('pH Mid Buffer').fill('7.2');
  await page.locator('.fpv-panel select').selectOption('alum');
  await page.locator('.fpv-panel input[placeholder="Mass (lb)"]').fill('1234');
  await setRangeValue(page.locator('[data-testid="fpv-vfd"]'), 64);
  await waitFieldText(page, 'P-204 VFD (64%');
  for (const id of ['fpv-custody-unsent', 'fpv-calibration-unsent', 'fpv-chemical-unsent', 'fpv-vfd-unsent']) {
    assert(await page.getByTestId(id).isVisible(), `FPV technician draft shows ${id}`);
  }
  assert(
    (await page.getByTestId('fpv-vfd-unsent').innerText()).includes('0% · stopped'),
    'FPV stopped pump VFD draft shows the server 0% value as live',
  );
  await page.getByTestId('fpv-vfd-reset').click();
  await waitFor(
    page,
    'stopped pump VFD reset to server 0%',
    () => {
      const input = document.querySelector('[data-testid="fpv-vfd"]');
      return Boolean(input && Number(input.value) === 0 && !document.querySelector('[data-testid="fpv-vfd-unsent"]'));
    },
    null,
    8000,
  );
  await setRangeValue(page.locator('[data-testid="fpv-vfd"]'), 64);
  await waitFieldText(page, 'P-204 VFD (64%');
  await page.getByTestId('fpv-chemical-reset').click();
  await waitFor(
    page,
    'chemical draft reset to live',
    () => {
      const select = document.querySelector('.fpv-panel select');
      const dose = document.querySelector('.fpv-panel input[placeholder="Mass (lb)"]');
      return Boolean(select && dose && select.value === 'hypochlorite' && dose.value === '');
    },
    null,
    8000,
  );
  await page.locator('.fpv-panel select').selectOption('alum');
  await page.locator('.fpv-panel input[placeholder="Mass (lb)"]').fill('1234');

  // Strategist: map selections and radio handset.
  await openFieldRole(page, 'Incident Commander', 'strategist');
  await page.locator('.fpv-map-pin').filter({ hasText: 'SOUTH UNDERPASS' }).click();
  await page.locator('.fpv-site').filter({ hasText: 'Bayou Oaks Care Home' }).click();
  const bravoRadio = page.locator('.fpv-radio-card').filter({ hasText: 'High-Water Rescue Bravo' });
  await bravoRadio.getByRole('button', { name: 'GRAB THIS RADIO' }).click();
  await waitFieldText(page, 'RADIO SELECTED');
  assert(await page.getByTestId('fpv-map-unsent').isVisible(), 'FPV strategist map selection shows an unsent mark');
  assert(await page.getByTestId('fpv-radio-unsent').isVisible(), 'FPV strategist radio selection shows an unsent mark');

  // Toggle to the console view and back. The field view remounts.
  await page.getByTestId('button-view-console').click();
  await page.waitForSelector('[data-testid="console-view"]');
  await page.getByTestId('button-view-field').click();
  await page.waitForSelector('[data-testid="field-view-strategist"] .fpv-stage');
  assert(
    (await page.locator('.fpv-map-pin.is-selected').innerText()).includes('SOUTH UNDERPASS'),
    'FPV strategist route stays selected after switching to the console view and back',
  );
  assert(
    (await page.locator('.fpv-site.is-selected').innerText()).includes('Bayou Oaks Care Home'),
    'FPV strategist facility stays selected after switching to the console view and back',
  );
  assert(
    (await page.locator('.fpv-radio-card.is-selected').innerText()).includes('High-Water Rescue Bravo'),
    'FPV strategist radio stays selected after switching to the console view and back',
  );
  assert(await page.getByTestId('fpv-map-unsent').isVisible(), 'FPV strategist map draft keeps its unsent mark after view changes');

  // Switch roles and check the other drafts.
  await openFieldRole(page, 'Power Systems Engineer', 'engineer');
  assert((await page.getByTestId('fpv-governor').inputValue()) === '59.97', 'FPV engineer governor draft stays after switching roles');
  assert((await page.getByTestId('fpv-avr').inputValue()) === '1.01', 'FPV engineer AVR draft stays after switching roles');
  await setRangeValue(page.getByTestId('fpv-governor'), 59.98);
  await setRangeValue(page.getByTestId('fpv-avr'), 1.0);

  await openFieldRole(page, 'Water Quality Technician', 'technician');
  const technicianDrafts = [
    ['Sample ID (e.g. GC-RW-041)', 'DRAFT-GC-011'],
    ['Tamper Seal # (e.g. SEAL-8841)', 'DRAFT-SEAL-01'],
    ['Cond Low (µS/cm)', '1400'],
    ['Cond High (µS/cm)', '12800'],
    ['Turb Zero (NTU)', '1'],
    ['Turb Span (NTU)', '19'],
    ['pH Low Buffer', '4.1'],
    ['pH Mid Buffer', '7.2'],
  ];
  for (const [placeholder, value] of technicianDrafts) {
    assert(
      (await host.getByPlaceholder(placeholder).inputValue()) === value,
      `FPV technician draft "${placeholder}" stays after switching roles`,
    );
  }
  assert((await page.locator('.fpv-panel select').inputValue()) === 'alum', 'FPV technician chemical selection stays after switching roles');
  assert((await page.locator('.fpv-panel input[placeholder="Mass (lb)"]').inputValue()) === '1234', 'FPV technician dose draft stays after switching roles');
  assert((await page.getByTestId('fpv-vfd').inputValue()) === '64', 'FPV technician VFD draft stays after switching roles');

  // Restore Alpha as the selected radio so the later dispatch flow uses Alpha first.
  await openFieldRole(page, 'Incident Commander', 'strategist');
  const alphaRadio = page.locator('.fpv-radio-card').filter({ hasText: 'High-Water Rescue Alpha' });
  await alphaRadio.getByRole('button', { name: 'GRAB THIS RADIO' }).click();
  await waitFor(
    page,
    'alpha radio reselected',
    () => {
      const card = [...document.querySelectorAll('.fpv-radio-card')].find((el) =>
        (el.textContent || '').includes('High-Water Rescue Alpha'),
      );
      return Boolean(card && (card.textContent || '').includes('RADIO SELECTED'));
    },
    null,
    8000,
  );
  console.log('  ok  FPV unsent field input and selections survive role and view switches');
}

async function checkFieldLayouts(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const fieldRoles = [
    ['Power Systems Engineer', 'engineer'],
    ['Cybersecurity Analyst', 'hacker'],
    ['Water Quality Technician', 'technician'],
    ['Incident Commander', 'strategist'],
  ];
  for (const [label, role] of fieldRoles) {
    await openFieldRole(page, label, role);
    const problems = await page.evaluate(() => {
      const issues = [];
      const host = document.querySelector('.mission-workstation-host');
      const card = host?.querySelector('.fpv-card');
      if (!host || !card) return ['field view card missing'];
      if (!card.querySelector('[data-testid="fpv-guide"]')) issues.push('field guide missing');
      if (!(card.querySelector('[data-testid="fpv-next-step"]')?.textContent || '').trim()) {
        issues.push('next field step missing');
      }
      const viewportWidth = window.innerWidth;
      if (document.documentElement.scrollWidth > viewportWidth + 1) {
        issues.push(`page scrollWidth ${document.documentElement.scrollWidth} > viewport ${viewportWidth}`);
      }
      if (host.scrollWidth > host.clientWidth + 1) {
        issues.push(`workstation host scrollWidth ${host.scrollWidth} > ${host.clientWidth}`);
      }
      if (card.scrollWidth > card.clientWidth + 1) {
        issues.push(`field card scrollWidth ${card.scrollWidth} > ${card.clientWidth}`);
      }
      const containers = card.querySelectorAll(
        '.fpv-panel, .fpv-guide, .fpv-feedback, .fpv-soc-layout, .fpv-laptop-bezel',
      );
      for (const container of containers) {
        if (container.scrollWidth > container.clientWidth + 1) {
          issues.push(`${container.className.split(' ')[0]} scrollWidth ${container.scrollWidth} > ${container.clientWidth}`);
        }
      }
      const cardRect = card.getBoundingClientRect();
      const controls = [...card.querySelectorAll('button, input, select')].filter((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      });
      const controlName = (el) =>
        el.getAttribute('placeholder') ||
        el.getAttribute('aria-label') ||
        (el.textContent || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 36) ||
        el.tagName;
      for (const el of controls) {
        const rect = el.getBoundingClientRect();
        const name = controlName(el);
        const hasName = Boolean(
          el.getAttribute('aria-label') ||
            el.getAttribute('placeholder') ||
            (el.textContent || '').trim() ||
            (el.labels && el.labels.length),
        );
        if (!hasName) issues.push(`"${name}" missing accessible name`);
        if (rect.left < -0.5 || rect.right > viewportWidth + 0.5) {
          issues.push(`"${name}" outside viewport (${rect.left.toFixed(1)}..${rect.right.toFixed(1)})`);
        }
        if (rect.left < cardRect.left - 1 || rect.right > cardRect.right + 1) {
          issues.push(`"${name}" outside card (${rect.left.toFixed(1)}..${rect.right.toFixed(1)})`);
        }
        if ((el.tagName === 'INPUT' || el.tagName === 'SELECT') && el.type !== 'range' && el.scrollWidth > el.clientWidth + 2) {
          issues.push(`"${name}" content clipped (${el.scrollWidth} > ${el.clientWidth})`);
        }
        if (el.tagName === 'BUTTON' && rect.height < 43.5) {
          issues.push(`button "${name}" touch height ${rect.height.toFixed(1)}px < 44px`);
        }
        if ((el.tagName === 'INPUT' && el.type !== 'range') || el.tagName === 'SELECT') {
          if (rect.height < 39.5) issues.push(`"${name}" field height ${rect.height.toFixed(1)}px < 40px`);
        }
        if (el.classList.contains('fpv-hold-btn') && getComputedStyle(el).touchAction !== 'none') {
          issues.push(`hold control "${name}" does not block touch scrolling`);
        }
      }
      return [...new Set(issues)];
    });
    if (problems.length > 0) {
      throw new Error(`fpv: ${label} layout at ${width}px has issues: ${problems.join('; ')}`);
    }
    console.log(`  ok  fpv: ${label} layout at ${width}px`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function runFpvExercise(browser, baseUrl) {
  console.log('\nFirst-person field view exercise');
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const { page, errors } = await openPage(context, 'fpv');
  try {
    await openHome(page, baseUrl);
    await page.getByTestId('button-start-solo').click();
    await page.getByTestId('input-callsign-solo').fill('FPV-TEST');
    await page.getByTestId('button-confirm-solo').click();
    await waitFor(
      page,
      'FPV solo lobby ready',
      () => {
        const button = document.querySelector('[data-testid="button-start-operation"]');
        return Boolean(button && !button.disabled);
      },
      null,
      15000,
    );
    await page.getByTestId('button-start-operation').click();
    await page.waitForSelector('[data-testid="field-view-engineer"] .fpv-stage');
    console.log('  ok  FPV exercise opens in first-person field view');
    assert(await page.getByTestId('fpv-guide').isVisible(), 'FPV engineer shows a step guide');
    assert(
      clean(await page.getByTestId('fpv-next-step').innerText()).includes('Open utility breaker 52-EF1 and bus tie 52-BT1'),
      'FPV guide starts with the first engineer step',
    );
    const soundToggle = page.getByTestId('fpv-sound-toggle');
    assert((await soundToggle.getAttribute('aria-pressed')) === 'true', 'FPV sound is on by default');
    await soundToggle.click();
    assert((await soundToggle.getAttribute('aria-pressed')) === 'false', 'FPV sound toggles off');
    assert((await page.evaluate(() => localStorage.getItem('blackout-field-sound'))) === 'off', 'FPV sound preference saves off');
    await soundToggle.click();
    assert((await soundToggle.getAttribute('aria-pressed')) === 'true', 'FPV sound toggles on');
    assert((await page.evaluate(() => localStorage.getItem('blackout-field-sound'))) === 'on', 'FPV sound preference saves on');
    console.log('  ok  FPV sound toggle works and saves its setting');

    await page.getByTestId('fpv-52-EF1').click();
    await page.waitForTimeout(650);
    await waitFieldText(page, 'HOLD LEVER: OPEN 52-EF1');
    console.log('  ok  quick click does not actuate a hold control');

    // Engineer: hold levers, check inline errors and parity toggles, then restore power.
    await holdFieldControl(page, 'fpv-52-EF1');
    await waitFieldText(page, '52-EF1 OPEN');
    await waitFor(
      page,
      'FPV inline success feedback',
      () => (document.querySelector('[data-testid="fpv-feedback"]')?.textContent || '').includes('Accepted'),
      null,
      8000,
    );
    await pressHeldControl(page, 'fpv-52-EF1');
    await waitFor(
      page,
      'FPV inline close rejection',
      () => (document.querySelector('[data-testid="fpv-feedback"]')?.textContent || '').includes('RELAY BLOCK'),
      null,
      8000,
    );
    await page.getByLabel('Dismiss field feedback').click();
    await waitFor(
      page,
      'FPV inline feedback dismissed',
      () => !document.querySelector('[data-testid="fpv-feedback"]'),
      null,
      5000,
    );
    console.log('  ok  FPV shows a rejected close reason inline and dismisses it');

    await pressHeldControl(page, 'fpv-52-BT1');
    await waitFieldText(page, '52-BT1 OPEN');
    await holdFieldControl(page, 'fpv-52-BT1');
    await waitFieldText(page, 'HOLD LEVER: OPEN 52-BT1');
    await holdFieldControl(page, 'fpv-52-BT1');
    await waitFieldText(page, '52-BT1 OPEN');
    await waitFor(
      page,
      'FPV guide advances after isolation',
      () => (document.querySelector('[data-testid="fpv-next-step"]')?.textContent || '').includes('Rack out DS-EF1 and apply LOTO'),
      null,
      8000,
    );
    console.log('  ok  FPV engineer can close and reopen the bus tie and the guide advances');

    await holdFieldControl(page, 'fpv-DS-EF1');
    await waitFieldText(page, 'DS-EF1 RACKED OUT');
    await holdFieldControl(page, 'fpv-LOTO');
    await waitFieldText(page, 'LOTO PADLOCK LOCKED');
    await holdFieldControl(page, 'fpv-prove-before');
    await waitFieldText(page, 'DMM PROVED ON 120 V');
    for (const phase of ['A', 'B', 'C']) {
      await holdFieldControl(page, `fpv-phase-${phase}`);
      await waitFieldText(page, `Ø${phase} 0.2 V`);
    }
    await holdFieldControl(page, 'fpv-prove-after');
    await waitFieldText(page, 'DMM RE-PROVED ON 120 V');
    await holdFieldControl(page, 'fpv-ES-EF1');
    await waitFieldText(page, 'ES-EF1 CLOSED');
    await holdFieldControl(page, 'fpv-52-SH');
    await waitFieldText(page, '52-SH SHED');
    for (const feeder of ['52-HOSP', '52-WTP', '52-COMM']) {
      await holdFieldControl(page, `fpv-${feeder}`);
      await waitFieldText(page, `${feeder} CLOSED`);
    }
    await holdFieldControl(page, 'fpv-load-sheet');
    await waitFieldText(page, '15 MW LOAD SHEET LOCKED');
    await holdFieldControl(page, 'fpv-start-gen');
    await waitFieldText(page, 'GEN-1 RUNNING');
    await setRangeValue(page.locator('[data-testid="fpv-governor"]'), 59.98);
    await setRangeValue(page.locator('[data-testid="fpv-avr"]'), 1.0);
    await waitFieldText(page, 'GOVERNOR SET-POINT · 59.98 Hz');
    await holdFieldControl(page, 'fpv-engage-gen');
    await waitFor(
      page,
      'FPV generator set-points applied',
      () => {
        const text = document.querySelector('.fpv-synchro-metrics')?.textContent || '';
        return text.includes('FREQ: 59.98 Hz') && text.includes('VOLT: 1.00 pu');
      },
      null,
      10000,
    );
    await page.getByTestId('fpv-52-G1').scrollIntoViewIfNeeded();
    const syncResult = await page.evaluate(async () => {
      const deadline = Date.now() + 60000;
      while (Date.now() < deadline) {
        const banner = document.querySelector('.ws-error-banner')?.textContent?.trim();
        if (banner) return { ok: false, error: banner };
        const text = document.querySelector('.fpv-synchro-metrics')?.textContent || '';
        const match = text.match(/PHASE:\s*(-?\d+(?:\.\d+)?)°/);
        if (match && Math.abs(Number(match[1])) <= 3.5) {
          return { ok: true, phase: Number(match[1]) };
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      return { ok: false, error: 'synchroscope did not reach the phase window in 60s' };
    });
    if (!syncResult.ok) throw new Error(`FPV synchroscope failed: ${syncResult.error}`);
    console.log(`  ok  FPV synchroscope window reached at ${syncResult.phase.toFixed(1)}°`);
    await holdFieldControl(page, 'fpv-52-G1', 520);
    await waitFieldText(page, 'MICROGRID ENERGIZED & SYNCHRONIZED');
    console.log('  ok  FPV engineer restored power with hold controls');

    await checkFieldDraftRetention(page);

    // Hacker: run the terminal inside the field laptop.
    await openFieldRole(page, 'Cybersecurity Analyst', 'hacker');
    await page.waitForSelector('.fpv-laptop-bezel .ws-term-form input');
    const shell = page.locator('.fpv-laptop-bezel .ws-term-form input');
    const run = async (command) => {
      await shell.fill(command);
      await shell.press('Enter');
    };
    await run('iptables -A INPUT -s 198.51.100.24 -p tcp --dport 20000 -j DROP');
    await waitFieldText(page, 'RULE STAGED');
    await run('quarantine edge-relay-02');
    await waitFieldText(page, 'ACL ISOLATED');
    await run('radio-ctl --chan 7 --cipher AES-256 --key INCIDENT-26');
    await waitFieldText(page, 'CH-7 AES-256 SYNC');
    await waitFieldText(page, 'OT NETWORK & DISPATCH CRYPTO SECURED');
    console.log('  ok  FPV hacker restored telemetry and radio from the field laptop');

    // Technician: turn valves, run P-204, work the bench, and open XV-305.
    await openFieldRole(page, 'Water Quality Technician', 'technician');
    await waitFieldText(page, '13.8 kV ONLINE');
    await holdFieldControl(page, 'fpv-XV-101');
    await waitFieldText(page, 'XV-101 SHUT');
    await holdFieldControl(page, 'fpv-XV-202');
    await waitFieldText(page, 'XV-202 OPEN');
    await setRangeValue(page.locator('[data-testid="fpv-vfd"]'), 72);
    await waitFieldText(page, 'P-204 VFD (72%');
    await holdFieldControl(page, 'fpv-apply-vfd');
    await waitFor(
      page,
      'FPV pump running and flow check enabled',
      () => {
        const control = document.querySelector('[data-testid="fpv-prove-flow"]');
        return Boolean(control && !control.disabled);
      },
      null,
      10000,
    );
    await holdFieldControl(page, 'fpv-prove-flow');
    await waitFieldText(page, 'BYPASS FLOW VERIFIED');
    const fieldHost = page.locator('.mission-workstation-host');
    await fieldHost.getByPlaceholder('Sample ID (e.g. GC-RW-041)').fill('GC-RW-041');
    await fieldHost.getByPlaceholder('Tamper Seal # (e.g. SEAL-8841)').fill('SEAL-8841');
    await fieldHost.getByPlaceholder('Cond Low (µS/cm)').fill('1400');
    await fieldHost.getByPlaceholder('Cond High (µS/cm)').fill('12800');
    await fieldHost.getByPlaceholder('Turb Zero (NTU)').fill('0.05');
    await fieldHost.getByPlaceholder('Turb Span (NTU)').fill('20.2');
    await fieldHost.getByPlaceholder('pH Low Buffer').fill('4.02');
    await fieldHost.getByPlaceholder('pH Mid Buffer').fill('7.03');
    await holdFieldControl(page, 'fpv-log-custody');
    await waitFieldText(page, 'CUSTODY LOGGED');
    await holdFieldControl(page, 'fpv-calibrate');
    await waitFieldText(page, 'BENCH CALIBRATED');
    assert(
      (await page.getByTestId('fpv-calibration-unsent').count()) === 0,
      'FPV valid calibration values inside server tolerance are not marked unsent',
    );
    await fieldHost.getByPlaceholder('Cond Low (µS/cm)').fill('1500');
    await waitFor(
      page,
      'changed calibration draft marked unsent',
      () => Boolean(document.querySelector('[data-testid="fpv-calibration-unsent"]')),
      null,
      5000,
    );
    await page.getByTestId('fpv-calibration-reset').click();
    await waitFor(
      page,
      'calibration reset to live standards',
      () => {
        const input = document.querySelector('.fpv-bench-panel input[placeholder="Cond Low (µS/cm)"]');
        return Boolean(input && input.value === '1413' && !document.querySelector('[data-testid="fpv-calibration-unsent"]'));
      },
      null,
      5000,
    );
    console.log('  ok  FPV calibration tolerance keeps valid drafts clean and resets to live standards');
    await holdFieldControl(page, 'fpv-analyze-raw');
    await waitFieldText(page, 'RAW SAMPLE ANALYZED');
    await page.locator('.fpv-panel select').selectOption('hypochlorite');
    await page.locator('.fpv-panel input[placeholder="Mass (lb)"]').fill('2085');
    await holdFieldControl(page, 'fpv-inject-chemical');
    await waitFieldText(page, 'CHEMICAL BATCH INJECTED');
    await holdFieldControl(page, 'fpv-turb-assay');
    await waitFieldText(page, 'TURB ASSAY DONE');
    await holdFieldControl(page, 'fpv-cond-assay');
    await waitFieldText(page, 'COND ASSAY DONE');
    await holdFieldControl(page, 'fpv-cl2-assay');
    await waitFieldText(page, 'CL2 ASSAY DONE');
    await holdFieldControl(page, 'fpv-sign-release');
    await waitFieldText(page, 'QC RELEASE SIGNED');
    await holdFieldControl(page, 'fpv-XV-305');
    await waitFieldText(page, 'XV-305 OPEN');
    await waitFieldText(page, 'POTABLE WATER CERTIFIED & ONLINE');
    await holdFieldControl(page, 'fpv-XV-305');
    await waitFieldText(page, 'HOLD WHEEL: OPEN XV-305');
    await holdFieldControl(page, 'fpv-XV-305');
    await waitFieldText(page, 'XV-305 OPEN');
    await waitFieldText(page, 'POTABLE WATER CERTIFIED & ONLINE');
    console.log('  ok  FPV technician restored potable water with hold controls and can close and reopen XV-305');

    // Incident Commander: plot the route, use the radios, and stamp the census.
    await openFieldRole(page, 'Incident Commander', 'strategist');
    await page.locator('.fpv-map-pin').filter({ hasText: 'NORTH RIDGE ROAD' }).click();
    await page.locator('.fpv-site').filter({ hasText: 'Dialysis Clinic' }).click();
    await holdFieldControl(page, 'fpv-ptt-dispatch');
    await waitFieldText(page, 'EN_ROUTE');
    const bravoRadio = page.locator('.fpv-radio-card').filter({ hasText: 'High-Water Rescue Bravo' });
    await bravoRadio.getByRole('button', { name: 'GRAB THIS RADIO' }).click();
    await page.locator('.fpv-site').filter({ hasText: 'Bayou Oaks Care Home' }).click();
    await holdFieldControl(page, 'fpv-ptt-dispatch');
    await waitFor(
      page,
      'FPV units on scene',
      () => {
        const cards = [...document.querySelectorAll('.fpv-radio-card')];
        return cards.length === 2 && cards.every((card) => /Status:\s*ON_SCENE/.test(card.textContent || ''));
      },
      null,
      30000,
    );
    await holdFieldControl(page, 'fpv-order-rtb-UNIT-ALPHA');
    await holdFieldControl(page, 'fpv-order-rtb-UNIT-BRAVO');
    await waitFor(
      page,
      'FPV all 49 evacuees at shelter',
      () => (document.querySelector('.mission-workstation-host')?.innerText || '').includes('49/49 AT SHELTER'),
      null,
      30000,
    );
    const censusInputs = page.locator('.fpv-field-label input');
    await censusInputs.nth(0).fill('18');
    await censusInputs.nth(1).fill('31');
    await censusInputs.nth(2).fill('49');
    await page.getByTestId('button-view-console').click();
    await page.waitForSelector('[data-testid="console-view"]');
    await page.getByTestId('button-view-field').click();
    await page.waitForSelector('[data-testid="field-view-strategist"] .fpv-stage');
    assert(
      (await page.locator('.fpv-field-label input').nth(0).inputValue()) === '18' &&
        (await page.locator('.fpv-field-label input').nth(1).inputValue()) === '31' &&
        (await page.locator('.fpv-field-label input').nth(2).inputValue()) === '49',
      'FPV strategist census drafts stay after switching to the console view and back',
    );
    await holdFieldControl(page, 'fpv-certify-census');
    await page.waitForSelector('[data-testid="after-action-report"]');
    await waitFieldText(page, 'EVACUATION ACCOUNTED FOR');
    const fpvAar = await readAar(page);
    const fpvOverall = checkAarShape(fpvAar, ['FPV-TEST'], 'fpv');
    console.log(`  ok  FPV strategist completed the exercise: ${fpvOverall}`);

    // Check every field view at the narrow 681px and phone 390px layouts.
    await checkFieldLayouts(page, 681);
    await checkFieldLayouts(page, 390);

    await page.getByTestId('button-save-leave').click();
    await waitForSavedList(page, 'FPV exercise saved on menu');
    const savedRow = page.locator('.saved-exercise-row').first();
    const savedId = await savedRow.getAttribute('data-testid');
    const roomCode = savedId.replace('saved-exercise-', '');
    await page.getByTestId(`button-resume-exercise-${roomCode}`).click();
    await page.waitForSelector('[data-testid="field-view-engineer"] .fpv-stage');
    await waitFor(
      page,
      'field drafts restored after resume',
      () => {
        const governor = document.querySelector('[data-testid="fpv-governor"]');
        const avr = document.querySelector('[data-testid="fpv-avr"]');
        return Boolean(governor && avr && Number(governor.value) === 59.98 && Number(avr.value) === 1);
      },
      null,
      15000,
    );
    const restoredDrafts = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((item) => item.startsWith('blackout-field-drafts:'));
      return key ? JSON.parse(localStorage.getItem(key) || 'null') : null;
    });
    assert(restoredDrafts?.technician?.sampleId === 'GC-RW-041', 'FPV technician draft persists after save and resume');
    assert(restoredDrafts?.technician?.pumpIndex === 72, 'FPV VFD draft persists after save and resume');
    assert(
      restoredDrafts?.strategist?.medicalCount === '18' && restoredDrafts?.strategist?.shelterCount === '49',
      'FPV strategist census draft persists after save and resume',
    );
    console.log('  ok  FPV unsent drafts persist after save and resume');
    await page.getByTestId('button-save-leave').click();
    await waitForSavedList(page, 'FPV exercise saved again after resume');
    await page.getByTestId(`button-discard-exercise-${roomCode}`).click();
    await waitFor(
      page,
      'FPV saved exercise removed from menu',
      () => !document.querySelector('[data-testid="saved-exercises"]'),
      null,
      10000,
    );
    const leftoverDraftKeys = await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith('blackout-field-drafts:')),
    );
    assert(
      leftoverDraftKeys.length === 0,
      `FPV discard clears stored field drafts${leftoverDraftKeys.length ? `: ${leftoverDraftKeys.join(', ')}` : ''}`,
    );
    const fpvStatus = await (await fetch(`${baseUrl}/api/operation/status`)).json();
    assert(fpvStatus.activeSimulationTimers === 0, `FPV discard leaves ${fpvStatus.activeSimulationTimers} active timers`);
    console.log('  ok  FPV exercise saved, resumed, and discarded cleanly');
    assert(errors.length === 0, `fpv browser logged no console or page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    return fpvAar;
  } finally {
    await context.close();
  }
}

async function startServer() {
  if (!fs.existsSync(distDir) || !fs.existsSync(opsBundle)) {
    throw new Error('Built UI or server bundle is missing. Run npm run build:desktop first.');
  }
  const opsModule = require(opsBundle);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-browser-data-'));
  const instance = createDesktopServer({
    distDir,
    opsModule,
    opsError: null,
    lanEnabled: false,
    dataDir,
    SocketServer,
  });
  const { port } = await instance.listen(0);
  const baseUrl = `http://127.0.0.1:${port}`;
  const health = await (await fetch(`${baseUrl}/api/healthz`)).json();
  if (health.status !== 'online') throw new Error(`Test server health is ${health.status}`);
  return { instance, baseUrl, dataDir };
}

let browser = null;
let serverInstance = null;
let exitCode = 0;
try {
  serverInstance = await startServer();
  console.log(`Started test server at ${serverInstance.baseUrl}`);
  try {
    browser = await chromium.launch({ headless: true });
  } catch (error) {
    throw new Error(`Could not start Chromium. Run "npx playwright install chromium". ${error.message}`);
  }

  await runSoloExercise(browser, serverInstance.baseUrl);
  await runMultiplayerExercise(browser, serverInstance.baseUrl);
  await runFpvExercise(browser, serverInstance.baseUrl);

  const status = await (await fetch(`${serverInstance.baseUrl}/api/operation/status`)).json();
  assert(status.activeSimulationTimers === 0, 'all simulation timers stopped after completion');
  console.log('\nBROWSER TEST PASSED');
} catch (error) {
  exitCode = 1;
  console.error(`\nBROWSER TEST FAILED: ${error?.stack || error}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (serverInstance) await serverInstance.instance.close().catch(() => {});
  if (serverInstance?.dataDir) fs.rmSync(serverInstance.dataDir, { recursive: true, force: true });
}
process.exit(exitCode);
