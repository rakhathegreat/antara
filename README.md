# Antara

Aplikasi desktop WhatsApp Web yang ringan untuk Linux, Windows, dan macOS, dibangun ulang dari nol dengan **Tauri 2 + React 19** sebagai alternatif lebih ringan dari ZapZap.

Lihat [PRD.md](./PRD.md) untuk lingkup, arsitektur, dan rencana fitur lengkap, serta [TASK.md](./TASK.md) untuk daftar pekerjaan menuju rilis stabil.

## Status

**Alpha / closed beta** — belum layak rilis publik stabil.

Fondasi dan fitur inti sudah berjalan:

- Tauri 2 + React 19 + TypeScript + Vite, dengan SQLite (`accounts.db`) untuk akun dan setelan
- Multi-akun dengan child webview dan profil terisolasi per akun
- Sidebar akun, onboarding, CRUD akun, tray, close-to-tray, dan unread badge
- Single-instance: peluncuran kedua memfokuskan window yang sudah berjalan tanpa membuka `accounts.db` atau profil webview kedua
- Notifikasi native, DND per akun, penyamaran nama, serta nada notifikasi per akun
- Unduhan, proxy per akun, zoom, tema WhatsApp, custom CSS/JS, shortcut, dan kunci sesi
- Identitas browser serta jalur OS-specific (tautan eksternal, direktori unduhan, izin media) yang mengikuti Linux, Windows, atau macOS
- Hardening keamanan: CSP ketat untuk shell, navigasi shell terkunci ke aset lokal, validasi URL webview, dan izin sensitif yang dibatasi ke origin utama WhatsApp
- Reliabilitas & diagnosa: shutdown bersih (tutup webview, hentikan unduhan, flush SQLite), log lokal berotasi tanpa isi pesan, dialog pemulihan setelah crash, dan penghapusan profil akun yang aman saat webview masih aktif

Tahap saat ini berada di transisi dari Fase 2 (fitur penuh) menuju Fase 3–4 PRD. Paket Linux (`.deb`, `.rpm`, `.AppImage`) dan Windows (NSIS, MSI) sudah dibangun oleh CI, dengan artefak rilis yang disertai checksum SHA-256 dan signature GPG opsional. QA otomatis sudah tersedia: CI GitHub Actions menjalankan type-check, build frontend, smoke test shell Playwright, format/clippy/test Rust, serta build paket. Pekerjaan utama yang tersisa adalah benchmark, pengujian manual di sesi grafis nyata, dan fitur P2 (lihat `TASK.md`).

## Prasyarat

- Rust (stable) + Cargo
- Node.js 20+ dan npm

### Linux

- WebKitGTK 4.1, libsoup 3, GTK 3, ayatana-appindicator (paket `-dev` untuk build)

Contoh di Debian/Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev libsoup-3.0-dev libgtk-3-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf build-essential
```

Plugin GStreamer berikut disarankan untuk capture media (misalnya voice note) dan berbagi layar bila WebKitGTK sistem mendukungnya:

```bash
sudo apt install gstreamer1.0-plugins-base gstreamer1.0-plugins-good \
  gstreamer1.0-plugins-bad gstreamer1.0-libav gstreamer1.0-nice \
  gstreamer1.0-pipewire xdg-desktop-portal
```

### Windows

- WebView2 Runtime (sudah tersedia di Windows 10/11; installer Antara menyertakan bootstrapper)
- Visual Studio Build Tools dengan toolchain MSVC dan Windows SDK
- Izin mikrofon/kamera untuk aplikasi desktop di **Windows Settings → Privacy & security**

### macOS

- Xcode Command Line Tools
- WKWebView dari sistem (WebRTC tersedia pada macOS versi terbaru)

## Keamanan

- **CSP ketat pada shell webview** (`tauri.conf.json`): skrip hanya boleh berasal dari aset aplikasi (`script-src 'self'`, tanpa `'unsafe-inline'`/`'unsafe-eval'` di build produksi), `object-src`/`frame-src` diblokir, dan koneksi keluar dibatasi ke IPC Tauri serta endpoint cek update GitHub. Mode pengembangan memakai `devCsp` terpisah yang mengizinkan Vite HMR.
- **Navigasi shell terkunci** ke origin lokal aplikasi (`tauri://localhost` atau `tauri.localhost`; `http://localhost:1420` hanya saat dev). Permintaan jendela baru dari shell ditolak.
- **Navigasi webview WhatsApp** hanya mengizinkan HTTPS ke host WhatsApp pada port default (ditambah `about:blank` sebagai dokumen awal). Navigasi top-level `data:`/`blob:` ditolak; tautan eksternal hanya dibuka di browser sistem bila berskema HTTPS.
- **Izin sensitif** (kamera, mikrofon, display-capture, notifikasi, clipboard) hanya diberikan otomatis ke origin utama `https://web.whatsapp.com`; origin lain, subdomain, port non-standar, dan `data:`/`blob:` ditolak.
- **Isolasi akun**: setiap akun memakai direktori profil webview sendiri, dan capability Tauri untuk webview remote tidak memberi akses filesystem/shell/process.

Validasi URL, kebijakan izin, navigasi shell, dan konfigurasi CSP dicakup oleh test di `src-tauri/src/whatsapp.rs` dan `src-tauri/src/lib.rs` (`cargo test`).

## Reliabilitas & diagnosa

- **Shutdown bersih:** tray Quit, penutupan jendela biasa (saat close-to-tray nonaktif), dan permintaan keluar dari OS memakai satu rutinitas idempoten: menolak unduhan baru, menutup child webview WhatsApp, menghapus berkas unduhan parsial, lalu melakukan checkpoint WAL SQLite (`PRAGMA wal_checkpoint(TRUNCATE)`) sebelum proses keluar. Menu tray tidak lagi memanggil `exit(0)` secara langsung.
- **Log lokal berotasi (DGN-01):** log ditulis ke `logs/antara.log` di direktori data aplikasi (Linux: `~/.local/share/com.antara.app/logs/antara.log`) dan dirotasi pada 1 MiB dengan tiga arsip (`antara.log.1`–`antara.log.3`). Level log dapat diatur lewat `ANTARA_LOG` atau `RUST_LOG` (default `info`). Query string dan fragment URL di-redact, dan isi pesan maupun notifikasi tidak pernah dicatat.
- **Pemulihan crash (DGN-02):** panic hook Rust menulis detail lokasi panic ke log dan penanda `logs/last-crash.json`. Saat startup berikutnya Antara menampilkan dialog pemulihan yang ramah, mencatat kejadian ke log, lalu menghapus penanda tersebut.
- **Hapus akun aman:** `delete_account` menunggu penutupan webview selesai diproses di main thread sebelum menghapus profil di thread terpisah, dengan retry untuk mengatasi berkas profil yang sempat terkunci atau dibuat ulang oleh proses webview yang sedang berhenti. Skenario race ini diuji di `src-tauri/src/whatsapp.rs`.

Rotasi log, penanda crash, redaksi URL, checkpoint WAL SQLite, dan retry penghapusan profil dicakup oleh test di `src-tauri/src/diagnostics.rs`, `src-tauri/src/db.rs`, dan `src-tauri/src/whatsapp.rs`.

## Panggilan suara & video

Antara memakai webview bawaan OS. Dukungan panggilan mengikuti engine tersebut dan belum sama di semua platform:

| Platform | Engine | Status panggilan | Catatan |
|---|---|---|---|
| Linux | WebKitGTK | **Tidak didukung** | WebKitGTK distro (Ubuntu/Debian/Fedora, termasuk 2.52.x) umumnya dikompilasi tanpa WebRTC, sehingga `RTCPeerConnection` undefined. WhatsApp Web menampilkan *“Your browser doesn't support calling. Please update your browser or try another browser.”* |
| Windows | WebView2 (Chromium) | **Siap di engine, perlu verifikasi perangkat** | WebRTC, `getUserMedia`, dan codec panggilan tersedia. Antara menyesuaikan User-Agent/platform Windows, izin kamera/mikrofon, dan autoplay. |
| macOS | WKWebView | **Siap di engine, perlu verifikasi perangkat** | Identitas browser memakai Safari/macOS dan izin media ditangani host. Dukungan WebRTC bergantung pada versi macOS/WKWebView. |

Batasan penting:

- **Linux:** Antara sudah mengaktifkan `enable-media-stream`, `enable-webrtc`, dan `media_playback_requires_user_gesture(false)` serta izin kamera/mikrofon/display-capture, tetapi setelan runtime tidak dapat menghadirkan API WebRTC yang tidak dikompilasi ke dalam engine. Ini batasan platform, bukan masalah izin atau konfigurasi aplikasi. Panggilan membutuhkan penggantian engine webview (misalnya Chromium/CEF) atau WebKitGTK hasil build khusus. Untuk sementara gunakan aplikasi WhatsApp resmi atau ponsel untuk panggilan di Linux.
- **Windows/macOS:** jalur kode sudah disiapkan, tetapi panggilan end-to-end belum diverifikasi pada perangkat fisik di lingkungan pengembangan saat ini. Panggilan tetap bergantung pada ketersediaan mikrofon/kamera, izin privasi OS, dan (untuk berbagi layar) dukungan display-capture platform.
- **Semua platform:** izin kamera, mikrofon, notifikasi, clipboard, dan display-capture Antara selalu dibatasi ke origin `https://web.whatsapp.com`. Antara tidak membundel Chromium, sehingga kualitas panggilan mengikuti webview sistem.

## QA & CI

- **GitHub Actions** (`.github/workflows/ci.yml`): job frontend menjalankan `tsc --noEmit`, `vite build`, dan smoke test Playwright; job Rust menjalankan `cargo fmt --all -- --check`, `cargo clippy --tests -- -D warnings`, dan `cargo test`; matrix packaging membangun bundle Linux (`.deb`, `.rpm`, `.AppImage`) dan Windows (NSIS, MSI) lalu mengunggah artefaknya.
- **Artefak rilis:** job `release-assets` mengumpulkan semua paket, membuat `SHA256SUMS`, dan menandatanganinya secara detached dengan GPG (`SHA256SUMS.asc`) bila secret `GPG_PRIVATE_KEY` (opsional `GPG_PASSPHRASE`) diatur. Push tag semver `v*` memublikasikan GitHub Release beserta seluruh artefak tersebut.
- **Smoke test shell UI** (`tests/e2e/shell.spec.ts`, `playwright.config.ts`): Playwright menjalankan shell dalam mode preview browser (localStorage) dan menguji onboarding, validasi nama akun, overview, setelan tema/proxy, shortcut keyboard, kunci sesi, serta seed akun demo. Jalankan dengan `npm run test:e2e` (setelah `npx playwright install chromium` bila belum ada).
- **Yang masih manual:** uji asap di X11/Wayland (GNOME, KDE Plasma, XFCE, Cinnamon, sway/Hyprland), benchmark RAM/ukuran paket terhadap ZapZap, serta verifikasi multi-akun, proxy, notifikasi, download, dan tray di sesi grafis nyata. Status rinci ada di `TASK.md`.

## Paket & rilis

Paket Linux dibuat dengan `tauri-bundler` dan mendeklarasikan dependensi runtime WebKitGTK/GTK di metadata paket:

- `.deb`: `libwebkit2gtk-4.1-0`, `libgtk-3-0`, `libayatana-appindicator3-1`
- `.rpm`: dibangun dengan metadata dependensi Tauri untuk Fedora/openSUSE
- `.AppImage`: biner portabel dengan ikon dan desktop entry
- Windows: installer NSIS (`.exe`) dan MSI (`.msi`)

```bash
npm run tauri build -- --bundles deb,rpm,appimage   # build paket Linux
node scripts/checksums.mjs src-tauri/target/release/bundle
cd src-tauri/target/release/bundle && sha256sum -c SHA256SUMS
```

Verifikasi metadata `.deb` (termasuk dependensi) dengan `dpkg -I src-tauri/target/release/bundle/deb/*.deb`. Lisensi GPL-3.0-or-later tersedia di `LICENSE` dan disertakan ke dalam bundle.

Rilis mengikuti semver: perbarui versi di `package.json`, `src-tauri/Cargo.toml`, dan `src-tauri/tauri.conf.json`, catat perubahan di `CHANGELOG.md`, lalu buat tag `vX.Y.Z`. CI akan membangun artefak, membuat/menandatangani checksum, dan memublikasikan GitHub Release.

## Perintah

```bash
npm install               # pasang dependensi frontend
npm run dev               # jalankan Vite saja
npm run build             # type-check + build frontend ke dist/
npm run test:e2e          # smoke test shell UI dengan Playwright
npm run tauri dev         # jalankan aplikasi Tauri (dev)
npm run tauri build       # build paket untuk OS yang sedang dipakai
cd src-tauri && cargo test
cd src-tauri && cargo clippy --tests -- -D warnings
cd src-tauri && cargo fmt --all -- --check
```

## Struktur

```text
.
├── PRD.md
├── TASK.md               # task list menuju rilis
├── CHANGELOG.md
├── LICENSE               # GPL-3.0-or-later
├── index.html
├── scripts/              # generator checksum/signature dan suara
│   ├── checksums.mjs     # SHA256SUMS untuk artefak rilis
│   └── sign-checksums.sh # signature GPG opsional
├── playwright.config.ts  # konfigurasi smoke test shell UI
├── tests/e2e/            # smoke test Playwright
├── .github/workflows/    # CI: lint, test, smoke test, build paket
├── src/                  # shell React (views, components, lib)
├── src-tauri/
│   ├── src/lib.rs        # setup Tauri, state aplikasi, command IPC
│   ├── src/whatsapp.rs   # webview WhatsApp, init script, izin, download, notifikasi
│   ├── src/db.rs         # koneksi & skema SQLite
│   ├── src/diagnostics.rs # log berotasi, panic hook, penanda crash
│   ├── capabilities/     # izin Tauri (scoped ke window "main")
│   ├── icons/            # ikon PNG, ICO, ICNS
│   └── tauri.conf.json
├── package.json
└── vite.config.ts
```

## Lisensi

GPL-3.0-or-later. Antara bukan aplikasi resmi WhatsApp; WhatsApp adalah merek dagang Meta.
