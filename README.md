<div align="center">
  <img src="./src/assets/logo-icon.svg" alt="Antara" width="80" height="80" />
  <h1>Antara</h1>
  <p>
    <strong>Lightweight WhatsApp Web for desktop.</strong><br />
    A desktop client for <strong>Linux, Windows, and macOS</strong>, built with <strong>Tauri 2</strong> as a more memory-efficient alternative to ZapZap.
  </p>
  <p>
    Manage multiple accounts in isolated profiles, receive native notifications, and enjoy desktop integration without bundling Chromium.
  </p>

  <p>
    <a href="https://github.com/rakhathegreat/ditto/actions/workflows/ci.yml">
      <img src="https://github.com/rakhathegreat/ditto/actions/workflows/ci.yml/badge.svg" alt="CI & Release" />
    </a>
    <img src="https://img.shields.io/badge/version-0.2.1--beta.1-facc15?labelColor=18181b" alt="Version 0.2.1-beta.1" />
    <img src="https://img.shields.io/badge/tauri-2-24c8db?labelColor=18181b" alt="Tauri 2" />
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/license-GPL--3.0--or--later-18181b?labelColor=27272a" alt="License GPL-3.0-or-later" />
    </a>
  </p>

  <p>
    <a href="#features">Features</a> ·
    <a href="#platforms-and-downloads">Platforms &amp; downloads</a> ·
    <a href="#development">Development</a> ·
    <a href="#security-and-privacy">Security &amp; privacy</a> ·
    <a href="#releases">Releases</a> ·
    <a href="./CHANGELOG.md">Changelog</a>
  </p>
</div>

---

> [!NOTE]
> **Status: Closed Beta (`0.2.1-beta.1`)**  
> Core functionality is in place: multi-account support, profile isolation, security hardening, and CI builds for Linux and Windows. Manual testing across Linux desktop environments, verification on Windows/macOS devices, and full memory benchmarking are still underway ahead of the stable release.

---

## Features

- **Multi-account with isolated profiles** — Each account runs in a dedicated, isolated child webview with its own profile directory; account and settings data are stored in `accounts.db`. Unread badges are available per account.
- **Lower memory and storage usage** — Disable *Keep inactive accounts loaded* to release roughly 0.6–1 GB of RAM per inactive account. Clear cache per profile or reset local account data at any time.
- **Desktop integration** — System tray, close-to-tray, the `Ctrl+Shift+H` shortcut, single-instance mode that focuses the active window, plus platform-aware User-Agent and file paths.
- **Configurable notifications** — Native OS notifications, per-account Do Not Disturb (DND), sender-name masking, and separate notification sounds for each account (`public/sounds/*.ogg`).
- **Appearance and customization** — Light and dark themes that follow the app or system, zoom controls, and per-profile **Custom CSS / JavaScript** injection.
- **Privacy and download controls** — Per-account proxy, WebRTC protection (*WebRTC shield*), session lock, automatic downloads or *Ask every time*, and remembering the last save folder.

---

## Platforms and downloads

Beta builds are available on the [Releases](https://github.com/rakhathegreat/ditto/releases) page. Antara uses the operating system's built-in webview instead of bundling Chromium, resulting in smaller packages and WebRTC support that follows the system engine.

| Platform | Available packages | Webview engine | Voice and video calls |
|---|---|---|---|
| **Linux** | `.deb`, `.rpm`, `.AppImage` | WebKitGTK 4.1 | **Not supported** — WebKitGTK packages from most distributions are built without WebRTC (`RTCPeerConnection` is unavailable). |
| **Windows** | NSIS (`.exe`), MSI* | WebView2 (Chromium) | **Engine support ready** — WebRTC, audio autoplay, and media permissions are configured; pending verification on physical devices. |
| **macOS** | Local build (`npm run tauri build`) | WKWebView | **Engine support ready** — Host User-Agent and media permissions have been configured; depends on the macOS/WKWebView version. |

<sub>* For beta versions with a non-numeric suffix such as `-beta.1`, CI only builds the `.exe` installer (NSIS) because WiX rejects that suffix. `.msi` packages are available for supported stable/numeric versions.</sub>

<details>
<summary>Why are voice and video calls not available on Linux?</summary>

Antara already enables `enable-media-stream`, `enable-webrtc`, `media_playback_requires_user_gesture(false)`, and camera, microphone, and screen-sharing permissions for the `https://web.whatsapp.com` origin. However, runtime settings cannot add the WebRTC API if the WebKitGTK binary from the distribution repositories (Ubuntu/Debian/Fedora, including 2.52.x) is compiled without WebRTC support. In the meantime, use your phone or the official WhatsApp client if you need calling on Linux.

</details>

---

## Development

### Prerequisites

All platforms require **Rust (stable + Cargo)** and **Node.js 22+** (`npm`).

<details>
<summary>Linux-specific dependencies (Debian / Ubuntu)</summary>

```bash
sudo apt install libwebkit2gtk-4.1-dev libsoup-3.0-dev libgtk-3-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf build-essential
```

Optional, recommended for recording voice notes and screen sharing when supported by the system WebKitGTK:

```bash
sudo apt install gstreamer1.0-plugins-base gstreamer1.0-plugins-good \
  gstreamer1.0-plugins-bad gstreamer1.0-libav gstreamer1.0-nice \
  gstreamer1.0-pipewire xdg-desktop-portal
```

</details>

<details>
<summary>Windows and macOS-specific dependencies</summary>

- **Windows:** WebView2 Runtime (already included in Windows 10/11; the NSIS installer includes a bootstrapper), Visual Studio Build Tools (MSVC + Windows SDK), and camera/microphone permissions under **Windows Settings → Privacy & security**.
- **macOS:** Xcode Command Line Tools and the system-provided WKWebView.

</details>

### Quick start

```bash
npm install
npm run tauri dev
```

Want to preview the UI in a browser without Tauri? Run `npm run dev`; data is persisted temporarily in `localStorage`.

### Common commands

| Command | Purpose |
|---|---|
| `npm run tauri dev` | Run the full Antara desktop app in development mode. |
| `npm run dev` | Start the Vite development server for browser UI previews. |
| `npm run build` | Generate `cn-tables.ts`, run type checking (`tsc --noEmit`), and build the frontend to `dist/`. |
| `npm run test:e2e` | Run Playwright shell UI smoke tests (`tests/e2e/shell.spec.ts`). |
| `npm run tauri build` | Build the app and installers for the current OS. |
| `cd src-tauri && cargo test` | Run all Rust unit tests (database, URL/CSP security, diagnostics, webview). |
| `cd src-tauri && cargo clippy --tests -- -D warnings` | Run strict Rust linting with warnings treated as errors. |
| `cd src-tauri && cargo fmt --all -- --check` | Check Rust formatting with `rustfmt`. |

---

## Security and privacy

- **Local data** — Antara does not use telemetry. Accounts, settings, and profile data are stored locally.
- **Hardened shell** — `tauri.conf.json` enforces `script-src 'self'`, blocks `object-src`/`frame-src`, restricts the shell to the local app origin (`tauri://localhost` / `tauri.localhost`), and denies new windows from the shell.
- **Restricted WhatsApp Web access** — Account webviews only allow HTTPS to WhatsApp hosts on default ports. Camera, microphone, notification, clipboard, and screen-sharing permissions are limited to `https://web.whatsapp.com`; external links open in the system browser only over HTTPS.
- **Safe shutdown and account deletion** — Exiting via the tray or window follows a single idempotent flow: reject new downloads, close child webviews, clean up partial files, and run `PRAGMA wal_checkpoint(TRUNCATE)`. Account deletion waits for the webview process to fully stop before removing the profile directory, with retry logic.
- **Rotating logs and crash recovery** — Logs are stored in `logs/antara.log` (max 1 MiB, 3 archives) with redacted URLs; message and notification content is never logged (`ANTARA_LOG` / `RUST_LOG`). A panic hook writes `logs/last-crash.json` so the next startup can display a recovery dialog.

---

## Releases

The [CI workflow](./.github/workflows/ci.yml) runs all checks (TypeScript, Vite, Playwright E2E, `rustfmt`, `clippy`, and `cargo test`), then builds Linux (`.deb`, `.rpm`, `.AppImage`) and Windows (`.exe` NSIS, plus `.msi` when the version is supported) packages. CI also generates `SHA256SUMS`, adds an optional GPG signature (`.asc`) when the `GPG_PRIVATE_KEY` secret is available, and automatically uploads assets to a **GitHub Release** when a `v*` tag is pushed or the workflow is triggered manually via `workflow_dispatch`.

Build and verify checksums locally:

```bash
npm run tauri build -- --bundles deb,rpm,appimage
node scripts/checksums.mjs src-tauri/target/release/bundle
cd src-tauri/target/release/bundle && sha256sum -c SHA256SUMS
```

---

## Project structure

```text
.
├── .github/workflows/ci.yml   # Frontend/Rust CI, Linux/Windows packaging, and automated releases
├── src/
│   ├── assets/                # Brand icon assets
│   ├── components/            # React UI components and dialogs
│   ├── lib/                   # IPC client, presets, audio, and utilities
│   └── views/                 # Main pages (Onboarding, Overview, Workspace, Settings)
├── src-tauri/
│   ├── capabilities/          # Tauri capabilities for shell and webview
│   ├── icons/                 # Desktop app icons (PNG, ICO, ICNS)
│   └── src/                   # Rust core (lib.rs, whatsapp.rs, db.rs, diagnostics.rs, storage.rs)
├── public/                    # Favicon and bundled notification sounds (.ogg)
├── scripts/                   # SHA256SUMS, GPG signing, and audio generator scripts
├── tests/e2e/                 # Playwright smoke tests for the shell UI
├── CHANGELOG.md
└── LICENSE                    # GPL-3.0-or-later
```

---

## License

Released under the [GPL-3.0-or-later](./LICENSE) license.  
Antara is an independent project and is not an official WhatsApp application; WhatsApp is a trademark of Meta Platforms, Inc.
