# PRD — Antara (Rebuild ZapZap dengan Tauri)

| Field | Nilai |
|---|---|
| Nama produk | Antara |
| Versi dokumen | 1.0 (draft) |
| Tanggal | 17 Desember 2026 |
| Status | Disetujui untuk tahap implementasi |
| Platform | Linux (x86_64, aarch64) |
| Referensi | [rafatosta/zapzap](https://github.com/rafatosta/zapzap) |
| Lisensi | GPL-3.0-or-later |

---

## 1. Ringkasan Eksekutif

Antara adalah aplikasi desktop WhatsApp Web untuk Linux yang dibangun ulang dari nol menggunakan **Tauri 2** (Rust) dan **React 19**, sebagai alternatif yang lebih ringan dari ZapZap (PyQt6 + QtWebEngine). Antara mengejar **paritas fitur penuh** dengan ZapZap di Linux, dengan tujuan utama mengurangi ukuran distribusi, konsumsi memori, dan waktu startup dengan memanfaatkan WebKitGTK sistem alih-alih membundel Chromium.

WhatsApp Web tetap berjalan di webview terisolasi per akun. Shell aplikasi (sidebar akun, grid, pengaturan, onboarding) adalah aplikasi React yang berjalan di webview terpisah di dalam window yang sama.

---

## 2. Latar Belakang & Masalah

ZapZap membundel PyQt6 + QtWebEngine (Chromium) di dalam paketnya. Konsekuensinya:

- Ukuran paket distribusi besar (ratusan MB untuk AppImage/Flatpak).
- Konsumsi RAM tinggi karena Chromium bundel + runtime Python/Qt.
- Startup lebih lambat.

Pengguna menginginkan semua fitur ZapZap (multi-akun, tray, notifikasi native, custom CSS/JS, dll.) dengan aplikasi yang jauh lebih ringan.

---

## 3. Tujuan & Metrik Keberhasilan

### Tujuan

1. Paritas fitur dengan ZapZap di Linux.
2. Jejak instalasi dan memori lebih kecil daripada ZapZap.
3. Pengalaman native: tray, notifikasi D-Bus, dialog file, shortcut, autostart.
4. Sesi akun terisolasi penuh dan data pengguna aman secara lokal.
5. Paket distribusi Linux yang siap pasang: DEB, RPM, AppImage, Flatpak.

### Metrik (diukur pada Tahap 0 dan akhir Tahap 5)

| Metrik | Target | Cara ukur |
|---|---|---|
| Ukuran paket terpasang | ≤ 30% dari ZapZap Flatpak/AppImage | Bandingkan `du` paket terpasang / berkas AppImage |
| RSS idle, 1 akun login | Lebih rendah dari ZapZap | `smem`/`ps_mem` setelah 10 menit idle, benchmark di `tools/memory/` |
| RSS idle, 3 akun aktif | Lebih rendah dari ZapZap | Sama seperti di atas |
| Waktu startup sampai UI tampil | ≤ 2 detik (belum termasuk load WhatsApp Web) | `systemd-analyze`/timestamp log aplikasi |
| Crash saat operasi normal | 0 di uji asap | Skenario uji asap tahap 5 |
| Cakupan fitur ZapZap Linux | 100% item daftar fitur di §8 (kecuali batasan WebKitGTK yang didokumentasikan) | Checklist penerimaan |

---

## 4. Non-Goals

- Windows, macOS, iOS, Android (di luar lingkup rilis ini; arsitektur tidak boleh menghalangi porting).
- Klien WhatsApp resmi/API tidak resmi; Antara hanya membungkus WhatsApp Web.
- Migrasi sesi login dari ZapZap/QtWebEngine (format cookie berbeda; pengguna login ulang via QR).
- Fitur panggilan suara/video buatan sendiri (mengandalkan WhatsApp Web; bergantung kemampuan WebKitGTK).
- Layanan server/akun Antara; aplikasi sepenuhnya lokal.
- Auto-update diam-diam tanpa persetujuan pengguna.

---

## 5. Pengguna Sasaran & Persona

- **Pengguna desktop Linux** yang ingin WhatsApp Web terpisah dari browser, dengan notifikasi dan tray native.
- **Pengguna multi-akun** (pribadi + kerja) yang butuh sesi terisolasi dan switch cepat.
- **Pengguna teknis** yang ingin kustomisasi CSS/JS, proxy, dan kontrol privasi.
- **Pengguna paket distro** yang memasang lewat Flatpak, DEB, RPM, atau AppImage.

---

## 6. Lingkup Rilis

Rilis 1.0 mencakup seluruh fitur ZapZap untuk Linux yang terdaftar di §8, dikemas untuk x86_64 dan aarch64. Fitur yang bergantung pada API Chromium spesifik dipetakan ke padanan WebKitGTK atau ditandai sebagai batasan (§11).

---

## 7. Arsitektur Teknis

### 7.1 Stack

| Lapisan | Teknologi |
|---|---|
| Backend / native | Rust (edition 2024), Tauri 2 dengan fitur `unstable` (multi-webview) |
| Shell UI | React 19 + TypeScript + Vite |
| Gaya | CSS variables/design token (tema light/dark/system), tanpa UI kit berat |
| Ikon | `lucide-react` |
| Basis data akun | SQLite via `rusqlite` |
| Setelan | Tabel `settings` di SQLite (key/value bertipe) |
| Notifikasi | `notify-rust` / D-Bus langsung (XDG Desktop Portal atau `org.freedesktop.Notifications`) |
| Tray | API tray Tauri |
| Plugin Tauri | single-instance, dialog, opener, autostart, window-state, notification, store (bila perlu) |
| i18n | react-i18next atau sejenis; katalog en, id, pt |
| Packaging | tauri-bundler (deb, rpm, appimage) + Flatpak manifest |

### 7.2 Diagram Komponen

```text
┌───────────────────────── Tauri Window (main) ─────────────────────────┐
│ ┌──────────────┐  ┌────────────────────────────────────────────────┐  │
│ │ Shell webview│  │ Child webview WhatsApp (akun aktif)            │  │
│ │ (React)      │  │  - WebKitGTK, profil data_directory per akun   │  │
│ │ Sidebar akun │  │  - initialization_script: bridge aman          │  │
│ │ Grid / Setting│ │  - custom CSS/JS, tema, observer unread        │  │
│ └──────────────┘  └────────────────────────────────────────────────┘  │
│   (akun lain: child webview tersembunyi, tetap hidup untuk notifikasi) │
└────────────────────────────────────────────────────────────────────────┘
        │ IPC sempit (capability dibatasi ke https://web.whatsapp.com)
        ▼
┌──────────────────────────── Rust backend ──────────────────────────────┐
│ AccountService (SQLite) │ WebviewManager │ NotificationService (D-Bus) │
│ TrayManager             │ DownloadManager│ ProxyManager               │
│ CustomizationService    │ ShortcutService│ UpdateChecker              │
│ ProfileStore (data dir) │ ThemeService   │ Diagnostics/Logging        │
└────────────────────────────────────────────────────────────────────────┘
```

### 7.3 Model Isolasi Akun

- Setiap akun memiliki `id` (string numerik stabil), nama, ikon (SVG atau PNG 256px), `enabled`, `muted`/DND, dan override User-Agent opsional.
- Setiap akun aktif memiliki satu child webview dengan `data_directory` unik di `$XDG_DATA_HOME/com.antara.app/profiles/<account_id>/` (path final mengikuti identifier Tauri).
- Menonaktifkan akun menghancurkan webview-nya; mengaktifkan kembali membuat webview baru dengan profil yang sama.
- Menghapus akun menghapus baris SQLite dan direktori profilnya.
- Semua akun yang aktif dijalankan otomatis saat startup (kecuali dinonaktifkan).

### 7.4 Bridge Keamanan (WhatsApp Webview)

- Hanya command Rust yang terdaftar di allowlist sempit yang boleh dipanggil dari halaman remote:
  `notify`, `notification_close`, `set_unread_count`, `set_title`, `report_download_progress`, `get_customization`, `log_client_error`.
- Capability Tauri dengan `remote.urls = ["https://web.whatsapp.com"]` dan tanpa permission filesystem/shell/process.
- Semua payload divalidasi di Rust (batas panjang, skema, rate limit).
- Navigasi keluar dari host yang diizinkan dicegah; tautan eksternal dibuka lewat `xdg-open`/plugin opener.
- Permission webview (notifikasi, mikrofon, kamera, clipboard) ditangani eksplisit per akun.

### 7.5 Alur Data Utama

1. **Startup**: single-instance check → buka SQLite → muat setelan → buat window + shell webview → buat child webview untuk tiap akun aktif → restore window state → tentukan tampil di tray atau window.
2. **Notifikasi**: halaman WhatsApp memanggil `new Notification(...)` → script injeksi mencegat dan mengirim event via IPC → Rust memeriksa preferensi global/akun (DND, sembunyikan nama) → tampil via D-Bus → klik memfokuskan window dan akun terkait.
3. **Unread**: script injeksi mengamati judul/DOM → kirim `set_unread_count` → tray counter/badge diperbarui.
4. **Download**: `on_download` di Rust → cek setelan (folder default / tanya / save-as) → dialog file bila perlu → unduh dan tampilkan progres.
5. **Kustomisasi**: saat webview dibuat dan live, Rust menyuntikkan CSS/JS global + per akun; perubahan diterapkan ke webview aktif tanpa restart.

---

## 8. Kebutuhan Fungsional

Prioritas: **W** = wajib untuk 1.0, **S** = sebaiknya ada, deferensi hanya jika terblokir platform (dicatat di §11).

### 8.1 Manajemen Akun (ACC)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| ACC-01 | Tambah akun dengan nama dan ikon (pilihan ikon bawaan SVG atau unggah foto yang dinormalisasi ke PNG ≤256px) | W |
| ACC-02 | Edit nama, ikon, dan override User-Agent per akun | W |
| ACC-03 | Aktifkan/nonaktifkan akun; akun nonaktif tidak memiliki webview dan tidak menampilkan unread | W |
| ACC-04 | Hapus akun beserta profilnya, dengan konfirmasi | W |
| ACC-05 | Mode Jangan Ganggu (DND) per akun; saat DND notifikasi disenyapkan tanpa menghapus preferensi | W |
| ACC-06 | Semua akun aktif dimulai otomatis saat aplikasi dibuka | W |
| ACC-07 | Grid akun menampilkan kartu (nama, avatar, titik aktivitas/unread, status nonaktif grayscale) | W |
| ACC-08 | Sidebar akun menampilkan daftar akun, indikator unread, dan mendukung switch cepat | W |
| ACC-09 | Sinkronisasi foto profil WhatsApp ke ikon akun atas permintaan (opsional, butuh sesi login) | S |
| ACC-10 | Akun yang gagal dibuat webview-nya ditandai error tanpa menghentikan akun lain; bisa dicoba ulang | W |

### 8.2 Browser & Webview (BRW)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| BRW-01 | Menampilkan `https://web.whatsapp.com` di webview yang sesuai dengan akun aktif | W |
| BRW-02 | Hanya satu webview yang terlihat sekaligus; akun lain tetap hidup di latar untuk notifikasi | W |
| BRW-03 | Navigasi ke host selain yang diizinkan dicegah; link eksternal dibuka di browser default dengan validasi skema HTTPS | W |
| BRW-04 | Popup/jendela baru dari WhatsApp: jika host diizinkan, buka sebagai child webview dalam window yang sama dengan profil akun yang sama; jika eksternal, buka di browser sistem | W |
| BRW-05 | Coba ulang otomatis saat load gagal (jeda 5 detik), dengan pengecualian untuk error yang tidak berguna di-retry | W |
| BRW-06 | Tombol kunci layar meneruskan `Ctrl+Alt+L` ke webview WhatsApp | S |
| BRW-07 | Kirim pesan ke nomor: dialog input negara/nomor/pesan, validasi, navigasi ke `web.whatsapp.com/send` | W |
| BRW-08 | Menampilkan halaman error koneksi yang ramah dengan aksi coba lagi | W |
| BRW-09 | Zoom halaman (in/out/reset) dan persistensi zoom per akun | S |
| BRW-10 | Shortcut keyboard aplikasi (lihat §8.11) | W |

### 8.3 Notifikasi (NTF)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| NTF-01 | Meneruskan notifikasi WhatsApp Web ke notifikasi desktop native lewat D-Bus (XDG Portal bila tersedia, fallback `org.freedesktop.Notifications`) | W |
| NTF-02 | Notifikasi menampilkan nama aplikasi, judul, isi, dan ikon pengirim bila tersedia | W |
| NTF-03 | Preferensi notifikasi global (aktif/nonaktif) dan per akun | W |
| NTF-04 | Opsi sembunyikan nama pengirim/pesan di notifikasi | S |
| NTF-05 | Klik notifikasi membuka window aplikasi dan mengaktifkan akun asal | W |
| NTF-06 | Menutup notifikasi saat aplikasi keluar | W |
| NTF-07 | Nada notifikasi bawaan per akun (mengikuti WhatsApp atau Chime/Ping/Drop) | S |
| NTF-07 | Notifikasi akun yang di-DND tidak ditampilkan (suara tetap dikendalikan WhatsApp Web) | W |
| NTF-08 | Batas/rate-limit dan pembersihan notifikasi kedaluwarsa agar tidak menumpuk | S |

### 8.4 Tray & Siklus Hidup Window (TRY)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| TRY-01 | Ikon tray dengan menu: Tampilkan/Sembunyikan, Pilih Akun, Mode Gelap/Terang/Sistem, Setelan, Keluar | W |
| TRY-02 | Menutup window dapat menyembunyikan ke tray (dapat diatur) atau keluar aplikasi; aksi "Keluar" selalu benar-benar keluar | W |
| TRY-03 | Tray menampilkan counter unread total dan badge (bila didukung lingkungan desktop) | W |
| TRY-04 | Single-instance: instance kedua memfokuskan window yang ada | W |
| TRY-05 | Menyimpan dan memulihkan posisi, ukuran, dan status maximize/fullscreen window | W |
| TRY-06 | Mulai tersembunyi di tray sebagai opsi | S |
| TRY-07 | Hapus jejak tray dan bersihkan resource saat keluar | W |

### 8.5 Pengaturan (SET)

Halaman pengaturan dengan navigasi samping:

| ID | Kebutuhan | Prioritas |
|---|---|---|
| SET-01 | Akun: daftar, tambah/edit/hapus/aktifkan, DND | W |
| SET-02 | Tampilan: tema aplikasi (terang/gelap/sistem), tema WhatsApp (terang/gelap/sistem), sidebar tampil/sembunyi, zoom default, ukuran font | W |
| SET-03 | Notifikasi: aktif/nonaktif global, opsi per akun, sembunyikan nama | W |
| SET-04 | Unduhan: folder tujuan, perilaku (simpan otomatis / tanya setiap kali / save-as), ingat direktori save-as | W |
| SET-05 | Bahasa & Kamus: bahasa UI, pilih bahasa spellcheck | W |
| SET-06 | Performa: akselerasi hardware, model cache, cookie persisten, preset Default/Kompatibilitas (§11) | W |
| SET-07 | Privasi & Jaringan: proxy global (HTTP/SOCKS5, host, port, user/pass, no-proxy), strict proxy, WebRTC shield | S |
| SET-08 | Shortcut: daftar shortcut dan pengaturan ubahannya bila memungkinkan | S |
| SET-09 | Tentang: versi, versi WebKitGTK, tautan proyek, cek update | W |
| SET-10 | Reset bagian pengaturan ke default | S |
| SET-11 | Setiap baris kontrol memiliki label aksesibel dan status perubahan tersimpan | W |

### 8.6 Tema & Tampilan (THM)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| THM-01 | Tema shell: terang, gelap, ikut sistem; diterapkan langsung tanpa restart | W |
| THM-02 | Tema WhatsApp Web mengikuti preferensi (terang/gelap/sistem) via injeksi CSS/`prefers-color-scheme`, dengan fallback force-dark | W |
| THM-03 | Ikon dan warna shell konsisten dengan tema | W |
| THM-04 | Tema efektif disinkronkan ke semua webview akun saat berubah | W |

### 8.7 Kustomisasi (CST)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| CST-01 | CSS kustom global dan per akun, diterapkan ulang setelah reload | W |
| CST-02 | JavaScript kustom global dan per akun, berjalan pada `document-start`/ready | W |
| CST-03 | Editor kustomisasi dengan validasi/feedback error dasar | W |
| CST-04 | Mengaktifkan/menonaktifkan kustomisasi tanpa menghapus isinya | W |
| CST-05 | Fitur injeksi bawaan ZapZap: chat list resizable (lebar 85px–maks, mode compact <200px, persistensi di localStorage akun) | S |
| CST-06 | Selector akun terintegrasi di sidebar WhatsApp (tombol `view_grid`, popover daftar akun, unread) | S |
| CST-07 | Panel monitoring melayang (mode always / when_hidden / on_demand, on-top, remember position, lock position) | S |

### 8.8 Unduhan (DLD)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| DLD-01 | Mendeteksi unduhan dari WhatsApp Web dan menyimpannya sesuai setelan | W |
| DLD-02 | Mode "tanya setiap kali" menampilkan dialog simpan file native | W |
| DLD-03 | Nama file disanitasi dan konflik nama ditangani | W |
| DLD-04 | Progres unduhan dan akses ke file yang baru diunduh (buka folder) | W |
| DLD-05 | Ingat direktori save-as terakhir per akun dalam memori (tidak persisten); reset bila opsi dimatikan | S |
| DLD-06 | Membatalkan unduhan yang sedang berjalan | S |

### 8.9 Spellcheck & Kamus (SPL)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| SPL-01 | Aktifkan/nonaktifkan spellcheck pada webview | W |
| SPL-02 | Pilih bahasa spellcheck dari kamus sistem yang terdeteksi (enchant/hunspell) | W |
| SPL-03 | Menu klik kanan pada area teks: toggle spellcheck dan pilih bahasa | S |
| SPL-04 | Instal/unduh kamus tambahan dari dalam aplikasi (setara pengelola kamus ZapZap) | S — dievaluasi, bergantung dukungan WebKitGTK |

### 8.10 Onboarding & Bahasa (ONB/I18N)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| ONB-01 | Onboarding pertama kali: pilih bahasa, tema, dan buat akun pertama | W |
| ONB-02 | Onboarding bisa dilewati dan dibuka ulang dari Setelan | S |
| I18N-01 | Katalog bahasa en, id, pt untuk seluruh teks shell | W |
| I18N-02 | Placeholder, URL, dan shortcut tidak berubah saat diterjemahkan | W |

### 8.11 Shortcut, Startup, Update (SHC/STR/UPD)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| SHC-01 | Shortcut: navigasi akun (Ctrl+1..9), tampil/sembunyi window, setelan, keluar, zoom, mute | W |
| SHC-02 | Daftar shortcut dapat dilihat di Setelan | W |
| STR-01 | Autostart saat login (XDG autostart `.desktop`), dapat diaktifkan/dimatikan dari Setelan | W |
| UPD-01 | Cek update pasif ke rilis GitHub (tanpa mengirim data pribadi), tampilkan versi terbaru + tautan unduh | W |
| UPD-02 | Pemberitahuan update tidak mengganggu dan tidak memblokir startup | W |

### 8.12 Donasi (DON)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| DON-01 | Halaman donasi berisi tautan resmi metode donasi proyek | S |
| DON-02 | Semua tautan donasi HTTPS dan dibuka di browser eksternal | W |

### 8.13 Diagnostik (DGN)

| ID | Kebutuhan | Prioritas |
|---|---|---|
| DGN-01 | Log aplikasi lokal (rotasi ukuran) untuk troubleshooting, tanpa merekam isi pesan | W |
| DGN-02 | Penanganan panic/crash Rust: log + dialog ramah saat startup berikutnya | S |

---

## 9. Kebutuhan Non-Fungsional

### 9.1 Performa

- Target pada §3. Pengukuran memakai skrip benchmark yang menghasilkan laporan perbandingan Antara vs ZapZap.
- Tidak ada polling berat di script injeksi; observasi DOM dibatasi pada node yang relevan dan didebounce.
- Akun nonaktif tidak mengalokasikan webview.

### 9.2 Keamanan & Privasi

- Profil webview terisolasi per akun; tidak ada data bersama antar akun.
- Tidak ada telemetri, analitik, atau pengiriman data ke server pihak ketiga. Satu-satunya permintaan jaringan keluar dari aplikasi (di luar WhatsApp Web) adalah cek update GitHub dan pengunduhan kamus (bila diaktifkan).
- IPC dari halaman remote dibatasi allowlist ketat; tidak ada akses filesystem/shell dari webview remote.
- Semua tautan eksternal divalidasi (HTTPS) sebelum dibuka.
- Proxy strict mencegah kebocoran koneksi non-proxy semaksimal yang didukung WebKitGTK (§11).
- Data pengguna (SQLite, profil, log) hanya di direktori data XDG aplikasi.

### 9.3 Reliabilitas

- Shutdown bersih: hentikan semua unduhan, tutup webview, hapus notifikasi, simpan state window, flush SQLite.
- Crash satu webview akun tidak menjatuhkan proses utama; akun bisa dimuat ulang.
- Perubahan setelan bersifat atomik; nilai tidak valid jatuh ke default tanpa crash.

### 9.4 Aksesibilitas

- Semua kontrol dapat diakses keyboard, memiliki nama dan peran aksesibel, kontras memadai di kedua tema.

### 9.5 Kompatibilitas

- Lingkungan desktop: GNOME, KDE Plasma, XFCE, Cinnamon, sway/Hyprland (X11 dan Wayland via WebKitGTK).
- Paket: DEB (Debian/Ubuntu), RPM (Fedora), AppImage, Flatpak.
- Arsitektur: x86_64, aarch64.

---

## 10. Model Data

### 10.1 SQLite (`accounts.db`)

```sql
CREATE TABLE accounts (
  id           TEXT PRIMARY KEY,   -- stabil, numerik string
  name         TEXT NOT NULL,
  icon         TEXT,               -- SVG id atau PNG base64
  icon_kind    TEXT NOT NULL DEFAULT 'svg', -- 'svg' | 'png'
  enabled      INTEGER NOT NULL DEFAULT 1,
  dnd          INTEGER NOT NULL DEFAULT 0,
  user_agent   TEXT,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL              -- JSON bertipe, divalidasi per domain
);
```

### 10.2 Direktori Data

| Path (XDG) | Isi |
|---|---|
| `$XDG_DATA_HOME/com.antara.app/` | `accounts.db`, `profiles/<account_id>/`, `dictionaries/`, `logs/` |
| `$XDG_CONFIG_HOME/com.antara.app/` | Opsional, bila diperlukan konfigurasi non-DB |
| `$XDG_CACHE_HOME/com.antara.app/` | Cache sementara |

### 10.3 Kunci Setelan Awal (domain)

- `appearance/*`: `theme`, `whatsapp_theme`, `sidebar_visible`, `zoom`, `font_size`
- `notifications/*`: `enabled`, `hide_names`, per-akun override ada di tabel akun
- `downloads/*`: `directory`, `mode` (`auto`/`ask`), `remember_save_as_directory`
- `language/*`: `ui_locale`
- `spellcheck/*`: `enabled`, `languages[]`
- `performance/*`: `hardware_acceleration`, `cache_model`, `persistent_cookies`, `preset` (`default`/`compatibility`)
- `privacy/*`: `proxy/*`, `strict_proxy`, `webrtc_shield`
- `system/*`: `quit_on_close`, `start_minimized`, `autostart`, `tray_counter`, `window_state`
- `customizations/*`: `global_css`, `global_js`, `enabled`
- `onboarding/*`: `completed`

---

## 11. Pemetaan WebKitGTK & Batasan Diketahui

| Fitur ZapZap (Chromium/QtWebEngine) | Padanan WebKitGTK / keputusan |
|---|---|
| Flag Chromium GPU/renderer | Map ke `hardware-acceleration-policy` WebKit; preset Default/Kompatibilitas disesuaikan |
| Ukuran cache HTTP maksimum | Map ke `cache-model` (`WEBKIT_CACHE_MODEL_WEB_BROWSER` / dokumen); batas MiB tidak tersedia langsung |
| Batas memori JS | Tidak ada padanan langsung; opsi disembunyikan/dinonaktifkan |
| `persistent_cookies` | Map ke kebijakan cookie WebKit / data manager persisten |
| Proxy global per proses | WebKitGTK `WebKitNetworkProxySettings` per `WebsiteDataManager`; jika API wry belum terekspos, tambahkan jalur Rust/platform-specific |
| Strict proxy (`disable_non_proxied_udp`) | Tidak ada padanan 1:1; dokumentasikan sebagai best-effort + WebRTC shield |
| Force dark mode | Injeksi CSS / `prefers-color-scheme`; tanpa mode force-dark native |
| Kamus `.bdic` Qt | Gunakan enchant/hunspell sistem; unduh kamus tambahan hanya jika memungkinkan |
| Notifikasi WebEngine | Bridge `Notification` via IPC ke notifikasi D-Bus native |
| Panggilan suara/video | Bergantung WhatsApp Web + codec/gst WebKitGTK; divalidasi di spike dan didokumentasikan bila terbatas |
| Badge dock/taskbar | `com.canonical.Unity.LauncherEntry` / tray counter; bergantung dukungan lingkungan desktop |

Risiko utama divalidasi pada Tahap 0 (spike). Jika fitur inti (login, pesan, notifikasi, media dasar) tidak berfungsi di WebKitGTK, proyek dihentikan untuk evaluasi ulang sebelum investasi fitur.

---

## 12. Paket Distribusi & Rilis

- **Identifier**: `com.antara.app` (final saat scaffold).
- **Paket**: `.deb`, `.rpm`, `.AppImage`, Flatpak (`com.antara.app`).
- **CI**: GitHub Actions — lint Rust (`clippy`), `cargo test`, `tsc`, build frontend, build paket Linux x86_64; aarch64 bila runner tersedia.
- **Rilis**: tag semver, catatan rilis, artefak terlampir.
- **Desktop integration**: `antara.desktop`, ikon hicolor, MIME/URL handler bila diperlukan.

---

## 13. Milestone & Fase

| Fase | Isi | Gate / Deliverable |
|---|---|---|
| **0. Fondasi & Spike** | Scaffold Tauri 2 + React + SQLite; buktikan di WebKitGTK: login QR, kirim/terima pesan, media, notifikasi, download, popup, 2 akun terisolasi, proxy, panggilan (uji); benchmark RAM/ukuran | Laporan spike + angka benchmark vs ZapZap; keputusan lanjut/evaluasi |
| **1. Inti Akun & Window** | Window utama + shell React, child webview per akun, sidebar/grid, CRUD akun, tray, single-instance, window state, close-to-tray, notifikasi D-Bus, unread, link eksternal, download dasar | MVP terpakai harian, 1+ akun |
| **2. Fitur Penuh** | Semua halaman Setelan, tema, custom CSS/JS, DND, popup internal, shortcut, lock, kirim ke nomor, onboarding, i18n, spellcheck, autostart, cek update, donasi, logging | Checklist §8 terpenuhi (W) |
| **3. Fitur Lanjutan** | Selector akun terintegrasi, chat list resizable/compact, panel monitoring melayang, quick accounts, proxy + strict, WebRTC shield, sinkron foto profil | Paritas penuh item S |
| **4. Packaging & Hardening** | DEB/RPM/AppImage/Flatpak, CI, ikon/desktop, benchmark final, uji asap, dokumentasi pengguna & developer | Rilis 1.0 |

Setiap fase dianggap selesai bila: kode lolos lint/test, kriteria penerimaan fase terpenuhi, dan changelog diperbarui.

---

## 14. Definisi Selesai (DoD)

- Semua kebutuhan prioritas W di §8 terimplementasi dan teruji manual di sesi grafis nyata (X11 dan Wayland).
- Kebutuhan S terimplementasi atau terdokumentasi alasannya di §11/catatan rilis.
- Performa memenuhi target §3.
- Paket terpasang dan berjalan di Debian/Ubuntu, Fedora, dan Flatpak.
- Tidak ada data sensitif (isi pesan) di log.
- Dokumentasi: README pengguna, `docs/architecture.md`, panduan build.

---

## 15. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| WhatsApp Web tidak kompatibel penuh dengan WebKitGTK (mis. panggilan, codec) | Tinggi | Spike Tahap 0 menjadi gate; dokumentasikan batasan; fallback bila perlu dibahas terpisah |
| API proxy per-webview belum terekspos wry/Tauri | Sedang | Investigasi awal; kontribusi/patch kecil atau konfigurasi level platform |
| Multi-webview Tauri masih `unstable` | Sedang | Pin versi, bungkus di satu modul `WebviewManager`, siapkan rencana fallback (window terpisah per akun) |
| Isolasi cookies/profile di Linux tidak sesempurna yang diharapkan | Tinggi | Uji dua akun di spike; verifikasi `data_directory` WebKitGTK benar-benar memisahkan IndexedDB/localStorage/service worker |
| Notifikasi D-Bus berbeda antar desktop/Flatpak | Sedang | Utamakan XDG Portal saat Flatpak; fallback freedesktop; uji di GNOME/KDE |
| Injeksi script rapuh terhadap perubahan DOM WhatsApp | Sedang | Gunakan selektor stabil/atribut `data-*`, fallback aman bila elemen tidak ditemukan, minimalkan observer |
| Regresi performa karena banyak webview hidup | Sedang | Benchmark 1 vs 3 akun, pertimbangkan suspend akun tidak terlihat bila aman |
| Nama/lisensi | Rendah | Nama baru `antara`, lisensi GPL-3.0, tanpa menyalin aset/kode ZapZap |

---

## 16. Pertanyaan Terbuka

1. Identifier final aplikasi (`com.antara.app` vs domain lain) — diputuskan saat scaffold.
2. Apakah fitur panggilan suara/video dianggap blocker rilis bila terbatas di WebKitGTK? (default: tidak, didokumentasikan sebagai batasan platform)
3. Metode donasi yang ditampilkan di halaman Donasi (tautan proyek Antara atau milik ZapZap) — default: tautan proyek Antara.
4. Perlu impor setelan dari ZapZap? — default: tidak untuk 1.0.

---

## 17. Lisensi & Atribusi

- Antara dilisensikan di bawah **GPL-3.0-or-later**.
- Antara adalah implementasi ulang; tidak menyalin kode atau aset ZapZap. Nama dan fitur ZapZap dirujuk sebagai inspirasi dan pembanding perilaku.
- WhatsApp adalah merek dagang Meta; Antara bukan aplikasi resmi WhatsApp.
