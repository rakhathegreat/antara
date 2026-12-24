<div align="center">
  <img src="./src/assets/logo-icon.svg" alt="Antara" width="72" height="72" />
  <h1>Antara</h1>
  <p>
    Klien desktop WhatsApp Web yang ringan untuk <strong>Linux, Windows, dan macOS</strong>.<br />
    Dibangun dari nol dengan <strong>Tauri 2 + React 19</strong> sebagai alternatif lebih hemat memori dari ZapZap.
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
    <a href="#fitur">Fitur</a> ·
    <a href="#dukungan-platform">Dukungan Platform</a> ·
    <a href="#pengembangan">Pengembangan</a> ·
    <a href="#keamanan--reliabilitas">Keamanan</a> ·
    <a href="#paket--rilis">Rilis</a> ·
    <a href="./CHANGELOG.md">Changelog</a>
  </p>
</div>

---

> [!NOTE]
> **Status: Closed Beta (`0.2.1-beta.1`)** — Fondasi inti, multi-akun, isolasi profil, proteksi keamanan, dan build CI Linux/Windows sudah berjalan. Uji asap manual lintas Desktop Environment Linux, verifikasi perangkat Windows/macOS, dan benchmark memori penuh masih berlangsung sebelum rilis stabil.

---

## Fitur

| Area | Kemampuan Utama |
|---|---|
| **Multi-Akun & Memori** | Child webview terisolasi per akun (`accounts.db` + direktori profil terpisah), badge unread per akun, *Keep inactive accounts loaded* untuk melepas RAM (~0,6–1 GB/akun saat nonaktif), hapus cache per profil, dan reset data lokal per akun. |
| **Integrasi Desktop** | System tray, *close-to-tray*, pintasan cepat (`Ctrl+Shift+H`), mode *single-instance* (membuka jendela yang sudah aktif tanpa konflik DB), serta identitas browser & jalur OS-native. |
| **Notifikasi & Fokus** | Notifikasi native OS, Do Not Disturb (DND) per akun, penyamaran nama pengirim, dan nada notifikasi terpisah per akun (`public/sounds/*.ogg`). |
| **Tampilan & Kustomisasi** | Tema terang/gelap mengikuti shell atau sistem, penyesuaian zoom, serta injeksi **Custom CSS / JavaScript** per profil. |
| **Privasi & Unduhan** | Proxy per akun, proteksi WebRTC (*WebRTC shield*), kunci sesi, mode unduhan otomatis maupun *Ask every time*, serta ingat folder simpan terakhir. |

---

## Dukungan Platform

Antara memanfaatkan webview bawaan sistem operasi alih-alih membundel Chromium, sehingga ukuran distribusi jauh lebih kecil dan dukungan WebRTC mengikuti engine OS.

| Platform | Engine | Paket CI | Panggilan Suara & Video |
|---|---|---|---|
| **Linux** | WebKitGTK 4.1 | `.deb`, `.rpm`, `.AppImage` | **Belum didukung** — WebKitGTK distro umumnya dikompilasi tanpa WebRTC (`RTCPeerConnection` tidak tersedia). |
| **Windows** | WebView2 (Chromium) | NSIS (`.exe`), MSI* | **Siap di engine** — WebRTC, autoplay nada, dan izin media sudah dikonfigurasi; menunggu verifikasi perangkat fisik. |
| **macOS** | WKWebView | Build lokal (`tauri build`) | **Siap di engine** — User-Agent & izin media host telah disesuaikan; bergantung versi macOS/WKWebView. |

<sub>*Installer `.exe` (NSIS) dibuat di setiap build Windows; paket `.msi` (WiX) dibangun pada versi stabil/numerik penuh karena aturan WiX menolak akhiran pre-release non-numerik seperti `-beta.1`.</sub>

<details>
<summary>Catatan teknis dukungan panggilan Linux &amp; batasan WebKitGTK</summary>

Antara sudah mengaktifkan `enable-media-stream`, `enable-webrtc`, `media_playback_requires_user_gesture(false)`, serta izin kamera/mikrofon/display-capture untuk origin `https://web.whatsapp.com`. Namun, setelan runtime tidak dapat menambahkan API WebRTC apabila binary WebKitGTK dari repositori distro (Ubuntu/Debian/Fedora, termasuk 2.52.x) dikompilasi tanpa dukungan WebRTC. Untuk sementara gunakan ponsel atau klien resmi apabila membutuhkan panggilan di Linux.

</details>

---

## Pengembangan

### Prasyarat

Semua platform membutuhkan **Rust (stable + Cargo)** dan **Node.js 22+** (`npm`).

<details>
<summary>Dependensi khusus Linux (Debian / Ubuntu)</summary>

```bash
sudo apt install libwebkit2gtk-4.1-dev libsoup-3.0-dev libgtk-3-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf build-essential
```

Opsional (disarankan untuk capture voice note & berbagi layar apabila didukung WebKitGTK sistem):

```bash
sudo apt install gstreamer1.0-plugins-base gstreamer1.0-plugins-good \
  gstreamer1.0-plugins-bad gstreamer1.0-libav gstreamer1.0-nice \
  gstreamer1.0-pipewire xdg-desktop-portal
```

</details>

<details>
<summary>Dependensi khusus Windows &amp; macOS</summary>

- **Windows:** WebView2 Runtime (bawaan Windows 10/11; installer NSIS menyertakan bootstrapper), Visual Studio Build Tools (MSVC + Windows SDK), serta izin kamera/mikrofon pada **Windows Settings → Privacy & security**.
- **macOS:** Xcode Command Line Tools dan WKWebView bawaan sistem.

</details>

### Perintah Umum

```bash
npm install
npm run dev
```

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Jalankan server pengembangan Vite (mode pratinjau browser via `localStorage`). |
| `npm run build` | Generate `cn-tables.ts`, type-check (`tsc --noEmit`), dan build frontend ke `dist/`. |
| `npm run test:e2e` | Jalankan smoke test shell UI dengan Playwright (`tests/e2e/shell.spec.ts`). |
| `npm run tauri dev` | Jalankan aplikasi desktop Antara lengkap dalam mode dev. |
| `npm run tauri build` | Build aplikasi dan paket installer untuk OS yang aktif. |
| `cd src-tauri && cargo test` | Jalankan seluruh unit test Rust (DB, keamanan URL/CSP, diagnostik, webview). |
| `cd src-tauri && cargo clippy --tests -- -D warnings` | Pemeriksaan lint Rust ketat tanpa warning. |
| `cd src-tauri && cargo fmt --all -- --check` | Cek format kode Rust (`rustfmt`). |

---

## Keamanan & Reliabilitas

- **CSP & Navigasi Shell Terkunci:** `tauri.conf.json` menerapkan `script-src 'self'`, memblokir `object-src`/`frame-src`, mengunci shell ke origin lokal aplikasi (`tauri://localhost` / `tauri.localhost`), dan menolak pembukaan jendela baru dari shell.
- **Batasan Origin WhatsApp Web:** Webview akun hanya mengizinkan HTTPS ke host WhatsApp pada port default. Izin sensitif (kamera, mikrofon, notifikasi, clipboard, display-capture) dibatasi khusus ke origin `https://web.whatsapp.com`; tautan eksternal dibuka melalui browser sistem hanya bila berskema HTTPS.
- **Shutdown & Hapus Akun Aman:** Keluar aplikasi lewat tray maupun jendela menggunakan satu alur idempoten — menolak unduhan baru, menutup child webview, membersihkan file parsial, dan menjalankan `PRAGMA wal_checkpoint(TRUNCATE)`. Penghapusan akun menunggu proses webview benar-benar berhenti sebelum membersihkan direktori profil dengan mekanisme retry.
- **Log Berotasi & Crash Recovery:** Log disimpan ke `logs/antara.log` (maks. 1 MiB, 3 arsip) dengan URL ter-redact tanpa mencatat isi pesan maupun notifikasi (`ANTARA_LOG` / `RUST_LOG`). Panic hook menulis `logs/last-crash.json` agar startup berikutnya menampilkan dialog pemulihan.

---

## Paket & Rilis

Workflow [.github/workflows/ci.yml](./.github/workflows/ci.yml) menjalankan seluruh pengecekan (TypeScript, Vite, Playwright E2E, `rustfmt`, `clippy`, `cargo test`), membangun paket Linux (`.deb`, `.rpm`, `.AppImage`) serta Windows (`.exe` NSIS / `.msi`), menghasilkan `SHA256SUMS` (+ tanda tangan GPG `.asc` opsional bila secret `GPG_PRIVATE_KEY` tersedia), dan otomatis mengunggah aset ke **GitHub Release** saat tag `v*` di-push atau dipicu manual via `workflow_dispatch`.

Untuk build & verifikasi checksum secara lokal:

```bash
npm run tauri build -- --bundles deb,rpm,appimage
node scripts/checksums.mjs src-tauri/target/release/bundle
cd src-tauri/target/release/bundle && sha256sum -c SHA256SUMS
```

---

## Struktur Proyek

```text
.
├── .github/workflows/ci.yml   # CI frontend, Rust, packaging Linux/Windows, & rilis otomatis
├── src/
│   ├── assets/                # Aset ikon brand
│   ├── components/            # Komponen UI & dialog React
│   ├── lib/                   # IPC client, presets, audio, & utilitas
│   └── views/                 # Halaman utama (Onboarding, Overview, Workspace, Settings)
├── src-tauri/
│   ├── capabilities/          # Capability Tauri untuk shell & webview
│   ├── icons/                 # Ikon aplikasi desktop (PNG, ICO, ICNS)
│   └── src/                   # Core Rust (lib.rs, whatsapp.rs, db.rs, diagnostics.rs, storage.rs)
├── public/                    # Favicon & nada notifikasi bawaan (.ogg)
├── scripts/                   # Script SHA256SUMS, GPG signing, & generator audio
├── tests/e2e/                 # Smoke test Playwright untuk UI shell
├── CHANGELOG.md
└── LICENSE                    # GPL-3.0-or-later
```

---

## Lisensi

Dirilis di bawah lisensi [GPL-3.0-or-later](./LICENSE).  
Antara adalah proyek independen dan bukan aplikasi resmi WhatsApp; WhatsApp adalah merek dagang Meta Platforms, Inc.
