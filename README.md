# BLACKOUT PROTOCOL

A multiplayer emergency operations training simulator. Specialists work a
shared, server-authoritative incident together: Power Systems Engineer,
Cybersecurity Analyst, Water Quality Technician, Incident Commander, and an
optional Exercise Controller.

> Status: training-development prototype. The procedures and models have not
> been validated by qualified professionals and are not an operational
> decision-support system or a substitute for certified training.

## Not built yet

- Photorealistic art, audio, maps, weather effects, and animations.
- Historical playback.
- Validated HSEEP evaluation criteria. The after-action report uses simple
  rules built from recorded actions; it is not a validated HSEEP method.
- A default code-signing certificate. The Windows workflow signs the installer
  when repository certificate secrets are set and keeps it unsigned when they
  are not. An unsigned installer may trigger Windows SmartScreen warnings.
- A click-through check of the Windows Start menu and taskbar on a physical
  desktop. The shortcut and window icon were checked on the Windows CI runner;
  see the desktop build section below.

## Architecture

There is one authoritative simulation:

- `simulation-engine.ts` — simulation state, specialist operations, interlocks,
  the 1 Hz tick loop, scenario starting conditions, and timed injects.
- `operations.ts` — Socket.IO rooms, role authority, the server-driven mission
  loop, the action/inject audit log, and after-action report generation.

Both backends load that same code:

- The Electron desktop shell bundles the root `operations.ts` (see
  `.github/workflows/release.yml`).
- `api-server/src/index.ts` mounts the API and Socket.IO server and imports
  `api-server/src/lib/operations.ts`, which only re-exports the root
  `operations.ts`. The older grid-based mission implementation was removed.

The client (`src/`) fetches `/api/operation/config` and `/api/healthz`, then
connects to Socket.IO at `/socket.io` on the same origin.

## Run locally

```bash
npm install
npm --prefix api-server install
npm run build:server
PORT=3001 node api-server/dist/index.mjs   # API + Socket.IO on :3001
npm run dev                                 # Vite on :3000, proxies /api and /socket.io to :3001
```

For the desktop build path, `desktop/main.cjs` serves the frontend bundle and
loads the compiled root operations module.

## Desktop app (Electron)

```bash
npm install
npm run start:desktop        # build desktop bundles and run with Electron
npm run package:desktop      # build an unpacked app in release/linux-unpacked
npm run dist:desktop         # build the configured installer (AppImage on Linux)
npm run test:desktop         # check file containment, the LAN gate, and Socket.IO rules
```

`desktop/main.cjs` starts a local HTTP and Socket.IO server on a random port,
serves the bundled UI, loads `artifacts/api-server/dist/lib/operations.cjs`, and
opens a window at `http://127.0.0.1:<port>`. The server binds to `127.0.0.1` by
default, so other devices cannot connect. `desktop/server.cjs` resolves every
static request inside the UI bundle, rejects path traversal and symlink
escapes, checks the host and socket origin, and does not expose server error
details to network clients. The packaged `app.asar` includes
`desktop/main.cjs`, `desktop/preload.cjs`, `desktop/server.cjs`, the UI bundle,
the operations bundle, the app icon, and production modules such as `socket.io`.
Browser-only packages are development dependencies because Vite bundles them
into the UI.

### Classroom network mode

For classroom use, open **System settings** and turn on **Classroom network**.
Restart the app to apply the change. The server then binds to all local network
interfaces (`0.0.0.0`) on the same random port. The settings panel shows every
usable local IPv4 address (`http://<lan-ip>:<port>`) with its interface label
and copy button, so the host can pick an address that guests can reach. It
also shows a random 8-character access code. The code is generated for each
launch and stays in memory.

Guests open the classroom address in a browser and enter the access code. The
server rejects unauthenticated file, API, and Socket.IO requests, rate limits
wrong codes, and requires same-origin Socket.IO connections. The host window on
`127.0.0.1` does not need the code. The setting is saved in the desktop app's
user data folder. Use this mode only on a trusted local network: classroom
traffic uses plain HTTP, not HTTPS. The server does not enable classroom mode
unless the host turns it on.

The app icon lives in `build/` (`icon.svg`, `icon.png` for Linux, and
`icon.ico` for Windows). The Linux desktop entry is
`blackout-protocol.desktop` with the name `Blackout Protocol` and window class
`blackout-protocol`.

The `.github/workflows/release.yml` workflow builds the unsigned Windows NSIS
installer on `windows-latest` with `npm ci`, `npm run build:desktop`, and
`npx electron-builder --win nsis --x64 --publish never`. It produces
`release/Blackout-Protocol-Setup-<version>.exe`.

On Windows, `desktop/main.cjs` uses `build/icon.ico` as the window icon. The
installer creates a Start Menu shortcut named `Blackout Protocol` that targets
the installed `blackout-protocol.exe`. The workflow runs
`scripts/windows-verify.ps1` to install the app silently and check the
uninstall registry entry, installed files, Start Menu shortcut, app and
window icons, app launch, local health, Socket.IO link, and clean exit. It
uploads the installer and verification images as the
`blackout-protocol-windows` artifact. See `PATCH-NOTES-PHASE-8.md`.

Windows code signing is optional. Add two repository secrets:

- `WIN_CSC_LINK` — the base64-encoded `.pfx` code signing certificate.
- `WIN_CSC_KEY_PASSWORD` — the certificate password.

When both secrets are present, CI signs the app and the NSIS installer and
checks that both signatures are valid. When both secrets are absent, CI builds
and checks an unsigned installer. If only one secret is set, the workflow
stops with an error. Keep the certificate and password in repository secrets,
not in the repository files. See `PATCH-NOTES-PHASE-9.md`.

## Scenarios and injects

- `gulf_coast_cascade` — Gulf Coast Cascade Failure (flagship exercise).
- `substation_intrusion` — cyber-physical intrusion with degraded generation.
- `chemical_spill_blackout` — acetic acid rail spill with a faulted utility feeder.

The unit lead selects the scenario in the lobby. `start_operation` also
accepts an optional `durationSec` (1–7200 seconds) for short drills; the
default response window is 1200 seconds (20 minutes).

Each scenario loads three timed injects (for example, the NOAA surge update,
secondary road flooding, and a clearwell saltwater plume in Gulf Coast). Each
inject has a message, severity, evaluation area, evaluation prompt, and
optional state effects. Due injects fire automatically on the exercise clock,
add radio traffic and an incident-log entry, and apply their state effect once.

## Exercise Controller mode

Select **Exercise Controller** in the lobby. In a multiplayer room the
controller takes one seat, so a two-player room is one controller and one
responder. The controller opens an Exercise Control console:

- View the inject schedule and deliver any pending scenario inject early
  (`DELIVER NOW`).
- Add controller injects with a title, message, severity, evaluation area,
  delay in seconds, optional state effect preset, and evaluation prompt.
- Follow the evaluation inject log and recorded action count.
- Review the after-action report when the exercise ends.

Controllers cannot operate specialist workstations, even unassigned ones or
workstations in a solo room. Responders cannot deliver injects. Both limits
are enforced on the server. Controller workstation attempts never change
workstation state, never enter the evaluation action log, and never appear in
trainee reports, errors, or safety violations in the after-action report.

When an exercise finalizes, either by meeting all objectives or by response
window expiry, the server stops the room tick timer. `GET /api/operation/status`
returns `{ activeRooms, activeSimulationTimers }` for health checks and smoke
tests.

## Save and resume

Exercises save automatically on the server after each state change and each
simulation tick. The saved state includes the clock, workstation state,
recorded actions, injects, player seats, and the after-action report when the
exercise is complete.

- In an active or completed exercise, **Save & leave** keeps the player's seat
  and returns to the main menu. When that was the last connected player, the
  simulation pauses so the state stays the same.
- The main menu lists saved exercises with the scenario, channel, callsign,
  role, status, and elapsed time. **Resume exercise** restores the saved state.
  If the player was still connected to another exercise, that old room is
  disconnected, saved, and stopped before the new one opens.
- **Discard** removes a saved exercise from this player's list. If no players
  remain in the saved room, the server also deletes the saved room file and
  stops its tick timer.
- Closing the browser tab or desktop window does not discard the exercise. An
  open browser tab reconnects automatically on reload. In the desktop app,
  saved exercise credentials are kept in the app's user data folder so they
  survive the app restart even though the local port changes.
- In a multiplayer room, other connected players keep working while one player
  is away. A returning player resumes the same seat and role.
- Saved room files use the desktop app's `userData/exercises` folder. The local
  API server uses `OPERATIONS_DATA_DIR` when set, or
  `.blackout-protocol-data/` under the working directory. Files are written
  atomically with owner-only permissions.

## Exercise evaluation

Every operation is scored and audited by the server:

- Each workstation command is recorded with time, responder, role, target, and
  result (accepted, rejected, or blocked by an interlock).
- Delivered injects are recorded in `mission.evaluation.injectLog`.
- Milestones track when telemetry was authenticated, critical load was
  energized, water was released, comms were restored, and evacuees were
  reconciled.
- When all objectives are met, or when the response window expires, the server
  generates an After-Action Report (`mission.aar`): seven evaluation areas
  (decision-making, communications, procedures, leadership, technical skills,
  safety, teamwork), individual responder reports, inject response reviews,
  a chronological timeline, critical decision review, errors, blocked safety
  events, missed opportunities, and corrective actions.
- Clients show the report in the mission screen. It is an AAR-style review
  built from recorded actions, not a certified HSEEP AAR.

## Smoke tests

With the API server running on port 3001:

```bash
npm run smoke
```

This runs three scripts in order (about four minutes total):

- `scripts/smoke-multiplayer.mjs` — two responders complete Gulf Coast and
  receive the same clock, revision, completion, and AAR.
- `scripts/smoke-scenarios.mjs` — Substation Intrusion and Chemical Spill
  Blackout start conditions and completion; fired injects in the evaluation
  log and AAR; a 2-second expired-window drill produces an `incomplete` AAR.
- `scripts/smoke-controller.mjs` — controller role and authority separation
  (including unassigned and solo workstations), no evaluation pollution from
  controller attempts, early scenario inject delivery, delayed controller
  inject with state effect, injects in radio/events/evaluation log/AAR
  timeline, a full controller + responder exercise, and timer stop after
  finalization.

Electron packaging has separate checks: see `PATCH-NOTES-PHASE-6.md` for the
build commands and launch results, `PATCH-NOTES-PHASE-7.md` for the app icon,
desktop entry, and dependency size measurements, and `PATCH-NOTES-PHASE-8.md`
for the Windows NSIS installer and CI verification, and `PATCH-NOTES-PHASE-9.md`
for optional Windows code signing.

Each script exits non-zero on a failed assertion. Run them one at a time with
`node scripts/<name>.mjs` if needed.

## Browser test

Install Chromium once for Playwright, then run the browser test:

```bash
npx playwright install chromium
npm run test:browser
```

The command rebuilds the desktop UI and server bundles, starts its own server
on a free port, and opens real browser contexts. It plays one full solo Gulf
Coast exercise, one full two-player exercise, and one full solo exercise in
the first-person field view. It checks console switching, hold controls for
all four field roles, the field step guide, inline command feedback, breaker and
valve toggles, unsent draft marks with reset-to-live, the field sound toggle,
retention of unsent field input across role and view switches and across save
and resume, draft cleanup when a saved exercise is discarded, workstation
layout at 1280 px, 681 px, and phone width of 390 px,
restored systems, matching after-action reports on both clients, and save and
resume for a solo exercise and for a player who leaves a two-player exercise. It does not need the smoke
test server on port 3001. Run `node scripts/browser-test.mjs` directly after a
desktop build to skip the rebuild.
