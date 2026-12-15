# BLACKOUT PROTOCOL — Phase 6 Patch Notes

## 1. Electron packaging fixes

- Root `package.json` now declares `"main": "desktop/main.cjs"`.
- Added runtime dependency `socket.io` for the desktop local server.
- Added dev dependencies `electron` (45.7.0), `electron-builder` (26.18.0), and
  `esbuild` (0.25.8).
- Added desktop build scripts:
  - `npm run build:desktop:client` builds the UI into
    `artifacts/blackout-protocol/dist`.
  - `npm run build:desktop:server` bundles `operations.ts` into
    `artifacts/api-server/dist/lib/operations.cjs`.
  - `npm run build:desktop` runs both builds.
  - `npm run start:desktop` builds and runs the app with Electron.
  - `npm run package:desktop` builds an unpacked app in `release/linux-unpacked`.
  - `npm run dist:desktop` builds the configured distributable (Linux AppImage
    on Linux).
- Added an `electron-builder` configuration in `package.json`:
  - `appId: com.blackoutprotocol.desktop`
  - `productName: BLACKOUT PROTOCOL`
  - `executableName: blackout-protocol`
  - output directory `release`
  - asar archive containing `desktop/main.cjs`, the built UI, the built
    operations module, `package.json`, and production modules
  - Windows NSIS target and Linux AppImage target.
- `desktop/main.cjs` now also serves `GET /api/operation/status` with the
  operations module's status counts. It also handles both old and new Electron
  `console-message` event signatures and logs failed page loads.
- `desktop/main.cjs` clears `serverInstance` on window close.
- Tailwind is now limited to the app sources in `src/index.css` with
  `@import 'tailwindcss' source(none)` plus `@source '../index.html'` and
  `@source './'`. Before this, automatic content scanning read the generated
  `release/` and `artifacts/` folders. That grew the CSS on each build and
  caused a repackage after packaging to be killed during the Vite build.
- Added `.gitignore` for `node_modules/`, `dist/`, `artifacts/`, `release/`,
  `api-server/node_modules/`, `api-server/dist/`, and `*.log`.

## 2. Verification performed

Environment note: the Linux VM had no GTK, X, or font libraries. System
libraries and Xvfb were downloaded and extracted into `/tmp/electron-root`
without root access, and the packaged app was launched with Chromium's
headless ozone platform and a custom fontconfig file. This is a test
environment workaround only. The app and its scripts do not depend on it.

- `npx electron-builder --linux dir --publish never`: passed. Produced
  `release/linux-unpacked`.
- `npm run package:desktop`: passed with exit 0 after adding the package
  description and author (those warnings are gone).
- `npm run dist:desktop`: passed with exit 0. Produced
  `release/BLACKOUT PROTOCOL-1.0.0.AppImage` (126 MB).
- Final Vite client build after limiting Tailwind sources: 1.72 s, CSS 90.60 kB
  (was 16.49 s, CSS 99.87 kB when scanning build output).
- Verified `app.asar` contains `desktop/main.cjs`, the UI bundle, the
  operations bundle, and `socket.io`.
- Launched `release/linux-unpacked/blackout-protocol` (packaged app):
  - window title `BLACKOUT PROTOCOL`;
  - local health reported `status: online` and no operations error;
  - config returned all 5 roles and 3 scenarios;
  - Socket.IO connected (`UPLINK ONLINE`);
  - solo flow worked: create solo session, select Exercise Controller, start
    Gulf Coast, controller console showed `0 / 3` injects, the room timer
    reported active, `DELIVER NOW` changed the counter to `1 / 3`, and the
    evaluation log recorded the NOAA surge inject;
  - no error banner and no page console errors;
  - closing the window exited the process and stopped the local server.
- Launched `release/BLACKOUT PROTOCOL-1.0.0.AppImage` with
  `--appimage-extract-and-run`: page loaded, title `BLACKOUT PROTOCOL`,
  health `online`, config had 5 roles and 3 scenarios, and the app exited
  cleanly on window close.
- Launched the dev app with `npx electron .`: page loaded, title
  `BLACKOUT PROTOCOL`, health `online`, config had 5 roles and 3 scenarios,
  and the app exited cleanly on window close.
- Launched the final rebuilt `release/linux-unpacked/blackout-protocol`:
  health `online`, config loaded, page rendered, and the app exited cleanly
  with no leftover process.
- Screenshots: `shots/desktop-main.png`, `shots/desktop-appimage.png`,
  `shots/desktop-controller.png`.

## 3. Not verified here

- Windows NSIS packaging (configured in `package.json` and the release
  workflow) was not run in this Linux environment.
- The Linux AppImage was run with `--appimage-extract-and-run`, not with FUSE
  mounted.
- The app was not viewed on a physical display or through Xvfb; the packaged
  binaries were driven through the Chromium debugging port in headless mode.
- No custom app icon was set in this phase, so electron-builder used the
  default Electron icon. This was fixed in Phase 7.
