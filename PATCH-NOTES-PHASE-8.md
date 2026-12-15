# BLACKOUT PROTOCOL — Phase 8 Patch Notes

## 1. Windows NSIS installer workflow

- Replaced the pnpm-based release workflow with a Windows `windows-latest` job
  that runs `npm ci`, `npm run build:desktop`, and
  `npx electron-builder --win nsis --x64 --publish never`.
- The workflow runs on pushes to `main` and `freebuff/**`, tags `v*`, pull
  requests, and manual dispatch.
- Added NSIS settings in `package.json`:
  - one-click, per-user installer;
  - desktop and Start Menu shortcuts;
  - shortcut name `Blackout Protocol`;
  - installer and uninstaller icon `build/icon.ico`;
  - artifact name `Blackout-Protocol-Setup-${version}.${ext}`.
- Added `build/icon.ico` to the packaged `app.asar`.
- `desktop/main.cjs` now uses `build/icon.ico` for the window icon on Windows
  and `build/icon.png` on other platforms.
- Added `scripts/windows-verify.ps1` and `scripts/windows-app-check.mjs`. The
  workflow uploads the installer and verification images as the
  `blackout-protocol-windows` artifact.

## 2. Verification performed on Windows CI

The job passed all checks. The workflow run was on a GitHub Actions
`windows-latest` runner.

- Installer: `Blackout-Protocol-Setup-1.0.0.exe`, 123,177,604 bytes, valid
  Windows PE file.
- Silent install: exit code 0. Installed to
  `C:\Users\runneradmin\AppData\Local\Programs\blackout-protocol-client`.
- Uninstall registry entry: `BLACKOUT PROTOCOL`, version `1.0.0`.
- Installed app contains `resources\app.asar`.
- Start Menu entry:
  `C:\Users\runneradmin\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Blackout Protocol.lnk`,
  targeting
  `C:\Users\runneradmin\AppData\Local\Programs\blackout-protocol-client\blackout-protocol.exe`,
  with icon location `<installed exe>,0`.
- Installed executable icon: 32x32 pixels, 860 non-transparent, 533 dark, and
  163 orange pixels.
- Taskbar/window icon: the running app returns a big window icon from
  `WM_GETICON`; its 32x32 pixels have the same counts (860 non-transparent,
  533 dark, 163 orange). These counts match the 32x32 frame in
  `build/icon.ico`, so the taskbar uses the custom icon.
- Installed app check: title `BLACKOUT PROTOCOL`, local health `online`, 5
  roles, 3 scenarios, `UPLINK ONLINE`, no error banner, and clean exit when
  the window closes.
- The installer and verification images (installer icon, exe icon, window
  icon, and app screenshot) are in the workflow artifact.

## 3. Not verified

- The installer is not code-signed. Windows SmartScreen was not tested.
- The Start Menu shortcut was checked by reading the shortcut file and its
  target, not by opening the Start menu and clicking the entry.
- The taskbar icon was checked from the running window's icon handle and the
  installed executable icon, not by viewing the Windows taskbar on a physical
  display.
- The desktop screenshot step is best-effort and did not fail the job.
