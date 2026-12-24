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

Tahap saat ini berada di transisi dari Fase 2 (fitur penuh) menuju Fase 3–4 PRD. Pekerjaan utama yang tersisa adalah reliabilitas dan diagnosa, packaging rilis, CI, serta pengujian manual di sesi grafis nyata (lihat `TASK.md`).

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

## Perintah

```bash
npm install               # pasang dependensi frontend
npm run dev               # jalankan Vite saja
npm run build             # type-check + build frontend ke dist/
npm run tauri dev         # jalankan aplikasi Tauri (dev)
npm run tauri build       # build paket untuk OS yang sedang dipakai
cd src-tauri && cargo test
cd src-tauri && cargo clippy --tests -- -D warnings
```

## Struktur

```text
.
├── PRD.md
├── TASK.md               # task list menuju rilis
├── CHANGELOG.md
├── index.html
├── src/                  # shell React (views, components, lib)
├── src-tauri/
│   ├── src/lib.rs        # setup Tauri, state aplikasi, command IPC
│   ├── src/whatsapp.rs   # webview WhatsApp, init script, izin, download, notifikasi
│   ├── src/db.rs         # koneksi & skema SQLite
│   ├── capabilities/     # izin Tauri (scoped ke window "main")
│   ├── icons/            # ikon PNG, ICO, ICNS
│   └── tauri.conf.json
├── package.json
└── vite.config.ts
```

## Lisensi

GPL-3.0-or-later. Antara bukan aplikasi resmi WhatsApp; WhatsApp adalah merek dagang Meta.
