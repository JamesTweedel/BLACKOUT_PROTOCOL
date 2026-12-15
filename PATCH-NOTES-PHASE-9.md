# BLACKOUT PROTOCOL — Phase 9 Patch Notes

## 1. Optional Windows code signing

The Windows CI job now signs the app executable and NSIS installer when the
repository has both code signing secrets. If the secrets are absent, the job
keeps building and checking an unsigned installer.

Repository secrets:

- `WIN_CSC_LINK` — the base64-encoded `.pfx` code signing certificate.
- `WIN_CSC_KEY_PASSWORD` — the certificate password.

These values go to `electron-builder` as the `WIN_CSC_LINK` and
`WIN_CSC_KEY_PASSWORD` environment variables. The workflow does not write the
certificate or password into repository files.

Behavior:

| Secrets | Result |
| --- | --- |
| Both set | The app and installer are signed. CI checks that both signatures are valid. |
| Neither set | The app and installer stay unsigned. CI checks that both are unsigned. |
| Only one set | The workflow stops with an error before packaging. |

The signing check runs in `.github/workflows/release.yml`. The signature
checks and the `Code signing` check annotation are in
`scripts/windows-verify.ps1`.

## 2. Verification

- Unsigned CI path: ran on `windows-latest` with no signing secrets. The
  installer and installed executable reported `NotSigned`. All installer,
  Start Menu, icon, and app checks passed.
- Signed CI path: ran on `windows-latest` with a temporary self-signed
  certificate generated only for that test run. The installer and installed
  executable reported `Valid` with signer
  `CN=Blackout Protocol CI Self-Test`. The silent install, Start Menu, icon,
  and app checks passed. The temporary test workflow and certificate were not
  kept.
- A real certificate authority certificate and Windows SmartScreen reputation
  were not tested. Add the two repository secrets to enable real signing.
- The installer is signed only if the supplied certificate is trusted by
  Windows. An untrusted or expired certificate fails the signature check.
- Windows SmartScreen warnings depend on the certificate reputation. Signing
  alone does not guarantee that Windows removes the warning.
