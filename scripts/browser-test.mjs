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
