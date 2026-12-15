# BLACKOUT PROTOCOL — Phase 7 Patch Notes

## 1. App icon and desktop entry

- Added a custom app icon source at `build/icon.svg`: a dark rounded tile with
  an orange power ring and lightning bolt. It matches the web favicon, which now
  uses the same SVG.
- Generated `build/icon.png` (1024x1024) for Linux and `build/icon.ico` with
  16, 32, 48, 64, 128, and 256 pixel images for Windows.
- `package.json` sets `linux.icon`, `win.icon`, and `directories.buildResources`
  to `build`.
- `desktop/main.cjs` passes `build/icon.png` as the window icon. The icon is
  included in `app.asar`.
- `package.json` sets `desktopName` to `blackout-protocol.desktop` and
  `linux.syncDesktopName` to `true`. The AppImage desktop entry is now
  `blackout-protocol.desktop` with `Name=Blackout Protocol`,
  `Comment=Multiplayer emergency operations training simulator`,
  `StartupWMClass=blackout-protocol`, and the custom icon. This removes the
  electron-builder warning about window association.

## 2. Moving browser-only packages to devDependencies

The UI bundle is built by Vite, so browser packages are not needed at runtime.
These packages moved from `dependencies` to `devDependencies`:
`@tanstack/react-query`, `lucide-react`, `react`, `react-dom`,
`socket.io-client`, and `wouter`.

`socket.io` stays in `dependencies` because `desktop/main.cjs` loads it at
runtime. `package-lock.json` was updated, and the Windows release workflow now
installs the browser packages as development dependencies.

Measured on Linux with `npm run dist:desktop`:

| Artifact | Before | After | Change |
| --- | --- | --- | --- |
| `resources/app.asar` | 42,224,145 bytes (40.3 MiB) | 3,700,072 bytes (3.5 MiB) | -38,524,073 bytes (-91.2%) |
| `release/linux-unpacked` | 329,554,615 bytes (314.3 MiB) | 291,030,542 bytes (277.6 MiB) | -38,524,073 bytes (-11.7%) |
| AppImage | 131,618,841 bytes (125.5 MiB) | 128,314,828 bytes (122.4 MiB) | -3,304,013 bytes (-2.5%) |

The asar now has 226 entries and no `lucide-react`, `react`, `react-dom`,
`wouter`, `@tanstack`, or `engine.io-client` modules.

## 3. Verification performed

- `npm run dist:desktop`: passed with exit 0.
- `resources/app.asar` contains `socket.io` and `build/icon.png`.
- Extracted AppImage desktop entry: `blackout-protocol.desktop`, with the
  fields shown above, and the icon at
  `usr/share/icons/hicolor/1024x1024/apps/blackout-protocol.png`.
- `build/icon.png` viewed and checked: dark tile, orange ring and bolt.
- `build/icon.ico` checked: 6 PNG entries, sizes 16 to 256.
- Launched `release/linux-unpacked/blackout-protocol` (headless test
  workaround): title `BLACKOUT PROTOCOL`, health `online`, 5 roles,
  3 scenarios, Socket.IO `UPLINK ONLINE`, no error banner, and the process
  exited on window close.
- Launched the AppImage with `--appimage-extract-and-run`: same results, and
  the process exited on window close.

## 4. Not verified here

- Windows NSIS packaging and the Windows executable icon were not run on this
  Linux machine.
- The `.ico` file was checked by structure only; it was not displayed in
  Windows Explorer.
- The app was not viewed on a physical desktop, so the icon was not checked in
  a Linux application menu or taskbar.
