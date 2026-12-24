<div align="center">
  <img src="./src/assets/logo-icon.svg" alt="Antara" width="80" height="80" />
  <h1>Antara</h1>
  <p>
    <strong>WhatsApp Wrapper yang ringan untuk desktop.</strong><br />
    Klien desktop untuk <strong>Linux, Windows, dan macOS</strong>, dibangun dengan <strong>Tauri 2</strong> sebagai alternatif yang lebih hemat memori dari ZapZap.
  </p>
  <p>
    Kelola beberapa akun dalam profil terpisah, terima notifikasi native, dan nikmati integrasi desktop tanpa membundel Chromium.
  </p>

  <p>
    <a href="https://github.com/rakhathegreat/ditto/actions/workflows/ci.yml">
      <img src="https://github.com/rakhathegreat/ditto/actions/workflows/ci.yml/badge.svg" alt="CI & Release" />
    </a>
    <img src="https://img.shields.io/badge/version-0.2.1--beta.1-facc15?labelColor=18181b" alt="Versi 0.2.1-beta.1" />
    <img src="https://img.shields.io/badge/tauri-2-24c8db?labelColor=18181b" alt="Tauri 2" />
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/license-GPL--3.0--or--later-18181b?labelColor=27272a" alt="Lisensi GPL-3.0-or-later" />
    </a>
  </p>

  <p>
    <a href="#fitur">Fitur</a> ·
    <a href="#platform-dan-unduhan">Platform &amp; unduhan</a> ·
    <a href="#pengembangan">Pengembangan</a> ·
    <a href="#keamanan-dan-privasi">Keamanan &amp; privasi</a> ·
    <a href="#rilis">Rilis</a> ·
    <a href="./CHANGELOG.md">Changelog</a>
  </p>
</div>

---

> [!NOTE]
> **Status: Closed Beta (`0.2.1-beta.1`)**  
> Fitur inti sudah berjalan: multi-akun, isolasi profil, proteksi keamanan, serta build CI untuk Linux dan Windows. Sebelum rilis stabil, masih berlangsung pengujian manual di berbagai lingkungan desktop Linux, verifikasi di perangkat Windows/macOS, dan pengukuran memori menyeluruh.

---

## Fitur

- **Multi-akun dengan profil terpisah** — setiap akun berjalan di child webview terisolasi dengan direktori profil sendiri; data akun dan setelan disimpan di `accounts.db`. Tersedia badge unread untuk setiap akun.
- **Hemat RAM dan penyimpanan** — matikan *Keep inactive accounts loaded* untuk melepas sekitar 0,6–1 GB RAM per akun nonaktif. Hapus cache per profil atau reset data lokal akun kapan saja.
- **Integrasi desktop** — system tray, *close-to-tray*, pintasan `Ctrl+Shift+H`, mode *single-instance* yang memfokuskan jendela aktif, serta User-Agent dan jalur file yang mengikuti OS.
- **Notifikasi yang bisa diatur** — notifikasi native OS, Do Not Disturb (DND) per akun, opsi menyamarkan nama pengirim, dan nada notifikasi terpisah untuk tiap akun (`public/sounds/*.ogg`).
- **Tampilan sesuai selera** — tema terang/gelap mengikuti aplikasi atau sistem, pengaturan zoom, serta injeksi **Custom CSS / JavaScript** per profil.
- **Privasi dan unduhan terkendali** — proxy per akun, proteksi WebRTC (*WebRTC shield*), kunci sesi, mode unduhan otomatis atau *Ask every time*, dan ingat folder simpan terakhir.

---

## Platform dan unduhan

Build beta tersedia di halaman [Releases](https://github.com/rakhathegreat/ditto/releases). Antara memakai webview bawaan sistem operasi, bukan membundel Chromium, sehingga paket lebih kecil dan dukungan WebRTC mengikuti engine sistem.

| Platform | Paket tersedia | Engine webview | Panggilan suara dan video |
|---|---|---|---|
| **Linux** | `.deb`, `.rpm`, `.AppImage` | WebKitGTK 4.1 | **Belum didukung** — WebKitGTK dari distro umumnya dikompilasi tanpa WebRTC (`RTCPeerConnection` tidak tersedia). |
| **Windows** | NSIS (`.exe`), MSI* | WebView2 (Chromium) | **Didukung engine** — WebRTC, pemutaran audio otomatis, dan izin media sudah dikonfigurasi; masih menunggu verifikasi di perangkat fisik. |
| **macOS** | Build lokal (`npm run tauri build`) | WKWebView | **Didukung engine** — User-Agent dan izin media host sudah disesuaikan; bergantung pada versi macOS/WKWebView. |

<sub>* Pada versi beta dengan akhiran non-numerik seperti `-beta.1`, CI hanya membangun installer `.exe` (NSIS) karena WiX menolak akhiran tersebut. Paket `.msi` tersedia untuk versi stabil/numerik yang didukung.</sub>

<details>
<summary>Kenapa panggilan suara dan video belum tersedia di Linux?</summary>

Antara sudah mengaktifkan `enable-media-stream`, `enable-webrtc`, `media_playback_requires_user_gesture(false)`, serta izin kamera, mikrofon, dan berbagi layar untuk origin `https://web.whatsapp.com`. Namun, setelan runtime tidak dapat menambahkan API WebRTC jika WebKitGTK dari repositori distro (Ubuntu/Debian/Fedora, termasuk 2.52.x) dikompilasi tanpa dukungan WebRTC. Untuk sementara, gunakan ponsel atau klien resmi WhatsApp jika membutuhkan panggilan di Linux.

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

Opsional, disarankan untuk merekam voice note dan berbagi layar bila didukung WebKitGTK sistem:

```bash
sudo apt install gstreamer1.0-plugins-base gstreamer1.0-plugins-good \
  gstreamer1.0-plugins-bad gstreamer1.0-libav gstreamer1.0-nice \
  gstreamer1.0-pipewire xdg-desktop-portal
```

</details>

<details>
<summary>Dependensi khusus Windows dan macOS</summary>

- **Windows:** WebView2 Runtime (sudah tersedia di Windows 10/11; installer NSIS menyertakan bootstrapper), Visual Studio Build Tools (MSVC + Windows SDK), serta izin kamera/mikrofon di **Windows Settings → Privacy & security**.
- **macOS:** Xcode Command Line Tools dan WKWebView bawaan sistem.

</details>

### Mulai cepat

```bash
npm install
npm run tauri dev
```

Ingin melihat UI di browser tanpa Tauri? Jalankan `npm run dev`; data akan disimpan sementara di `localStorage`.

### Perintah umum

| Perintah | Kegunaan |
|---|---|
| `npm run tauri dev` | Menjalankan aplikasi desktop Antara lengkap dalam mode pengembangan. |
| `npm run dev` | Menjalankan server pengembangan Vite untuk pratinjau UI di browser. |
| `npm run build` | Membuat `cn-tables.ts`, melakukan type-check (`tsc --noEmit`), lalu build frontend ke `dist/`. |
| `npm run test:e2e` | Menjalankan uji cepat (smoke test) shell UI dengan Playwright (`tests/e2e/shell.spec.ts`). |
| `npm run tauri build` | Membangun aplikasi dan installer untuk OS yang sedang aktif. |
| `cd src-tauri && cargo test` | Menjalankan seluruh unit test Rust (DB, keamanan URL/CSP, diagnostik, webview). |
| `cd src-tauri && cargo clippy --tests -- -D warnings` | Menjalankan lint Rust ketat tanpa warning. |
| `cd src-tauri && cargo fmt --all -- --check` | Memeriksa format kode Rust dengan `rustfmt`. |

---

## Keamanan dan privasi

- **Data tetap di perangkat** — Antara tidak menggunakan telemetri. Akun, setelan, dan data profil tersimpan secara lokal.
- **Antarmuka shell terkunci** — `tauri.conf.json` menerapkan `script-src 'self'`, memblokir `object-src`/`frame-src`, membatasi shell ke origin lokal aplikasi (`tauri://localhost` / `tauri.localhost`), dan menolak pembukaan jendela baru dari shell.
- **Akses dibatasi ke WhatsApp Web** — webview akun hanya mengizinkan HTTPS ke host WhatsApp pada port default. Izin kamera, mikrofon, notifikasi, clipboard, dan berbagi layar dibatasi untuk `https://web.whatsapp.com`; tautan eksternal hanya dibuka di browser sistem jika berskema HTTPS.
- **Penutupan aplikasi dan penghapusan akun yang aman** — keluar lewat tray maupun jendela memakai satu alur idempoten: menolak unduhan baru, menutup child webview, membersihkan file parsial, lalu menjalankan `PRAGMA wal_checkpoint(TRUNCATE)`. Penghapusan akun menunggu proses webview benar-benar berhenti sebelum menghapus direktori profil, dengan mekanisme retry.
- **Log terbatas dan pemulihan crash** — log disimpan di `logs/antara.log` (maks. 1 MiB, 3 arsip) dengan URL disensor; isi pesan dan notifikasi tidak dicatat (`ANTARA_LOG` / `RUST_LOG`). Panic hook menulis `logs/last-crash.json` agar startup berikutnya menampilkan dialog pemulihan.

---

## Rilis

Workflow [.github/workflows/ci.yml](./.github/workflows/ci.yml) menjalankan seluruh pemeriksaan (TypeScript, Vite, Playwright E2E, `rustfmt`, `clippy`, dan `cargo test`), lalu membangun paket Linux (`.deb`, `.rpm`, `.AppImage`) dan Windows (`.exe` NSIS, serta `.msi` bila versi didukung). CI juga membuat `SHA256SUMS`, menambahkan tanda tangan GPG `.asc` bila secret `GPG_PRIVATE_KEY` tersedia, dan otomatis mengunggah aset ke **GitHub Release** saat tag `v*` di-push atau workflow dipicu manual lewat `workflow_dispatch`.

Untuk build dan verifikasi checksum secara lokal:

```bash
npm run tauri build -- --bundles deb,rpm,appimage
node scripts/checksums.mjs src-tauri/target/release/bundle
cd src-tauri/target/release/bundle && sha256sum -c SHA256SUMS
```

---

## Struktur proyek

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
