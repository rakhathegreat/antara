# Changelog

Semua perubahan penting pada Antara dicatat di file ini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) dan versi mengikuti [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Ditambahkan

- Setelan **"Keep inactive accounts loaded"** (`performance.keepAccountsLoaded`, default aktif). Saat dimatikan, akun yang tidak sedang dilihat di-unload (web process dimatikan) setelah pindah akun, sehingga RAM ~0,6–1 GB per akun dikembalikan ke OS; akun dibangun ulang dari profil persisten saat dipilih lagi. Menonaktifkan ini juga mematikan notifikasi latar untuk akun yang tidak aktif.
- Settings → About: laporan **pemakaian disk** dan aksi **"Clear cache"** (hapus `WebKitCache`/`CacheStorage` per profil lalu reload akun; sesi tetap login) serta tombol **"Remove old data"** untuk membuang direktori sisa build lama `com.ditto.app`.
- Overview: setiap kartu akun menampilkan **ukuran profil di disk** dan tombol **"Reset local data"** (ikon rotasi). Reset menutup webview akun lalu menghapus profilnya (IndexedDB 630 MB, cache, cookies) sehingga akun kembali ~0 byte dan perlu scan QR ulang; baris akun tetap ada. Ini satu-satunya cara aman memperkecil store IndexedDB WhatsApp yang membengkak.

### Diubah

- Default `performance.cacheModel` sudah `"browser"` (bukan `"document"`) agar aset WhatsApp Web tidak terus diunduh ulang; `"Documents only"` tetap tersedia untuk menghemat disk.

## [0.2.0-beta.1] - 2026-12-24

### Diubah

- Update checker dinonaktifkan sementara untuk beta: tidak ada pengecekan rilis otomatis, tombol "Check now" dihapus dari Settings, dan CSP tidak lagi mengizinkan koneksi ke `api.github.com`.
- Versi aplikasi dinaikkan ke `0.2.0-beta.1` pada `package.json`, Cargo, dan `tauri.conf.json`.

## [0.1.5] - 2026-12-24

### Ditambahkan

- Single-instance: peluncuran kedua memfokuskan window yang sudah berjalan tanpa membuka `accounts.db` atau profil webview kedua.
- Setelan yang sebelumnya tidak berefek kini bekerja: `downloads.mode` ("Ask every time"), `downloads.rememberSaveAsDirectory`, `spellcheck.enabled`/`language`, `performance.persistentCookies`, `privacy.strictProxy`, dan `privacy.webrtcShield`.
- Shortcut `Ctrl+Shift+H` untuk sembunyikan ke tray dan update checker berbasis rilis GitHub (UPD-01/UPD-02).
- Shutdown bersih idempoten: menolak unduhan baru, menutup webview akun, menghapus unduhan parsial, dan menjalankan `PRAGMA wal_checkpoint(TRUNCATE)`.
- Log lokal berotasi (`logs/antara.log`, 1 MiB, tiga arsip) tanpa isi pesan, panic hook, dan dialog pemulihan setelah crash.
- Hardening keamanan: CSP ketat, navigasi shell/webview dibatasi, izin kamera/mikrofon/display-capture hanya untuk origin utama WhatsApp, serta test keamanan.
- Dukungan lintas platform (OS-aware) untuk Linux, Windows, dan macOS.
- File `LICENSE` (GPL-3.0-or-later) dan tautan lisensi di README.

### Diubah

- Konfigurasi bundle Linux mendeklarasikan dependensi runtime `libwebkit2gtk-4.1-0`, `libgtk-3-0`, dan `libayatana-appindicator3-1` untuk paket `.deb`.
- Paket Linux dan Windows menyertakan `LICENSE` melalui `bundle.licenseFile`.
- Versi aplikasi diselaraskan ke `0.1.5` pada `package.json`, Cargo, dan `tauri.conf.json`.

### CI & rilis

- GitHub Actions membangun paket Linux (`.deb`, `.rpm`, `.AppImage`) dan Windows (NSIS, MSI), lalu mengumpulkan artefak ke satu job rilis.
- Artefak rilis diberi `SHA256SUMS`; signature GPG detached (`.asc`) dibuat otomatis bila secret `GPG_PRIVATE_KEY` (dan opsional `GPG_PASSPHRASE`) tersedia.
- Push tag `v*` memublikasikan GitHub Release beserta seluruh artefak dan checksum/signature-nya.
- Smoke test Playwright untuk shell UI dan pemeriksaan `cargo fmt`, `cargo clippy`, serta `cargo test` berjalan di CI.

### Catatan rilis — batasan panggilan suara & video

- Panggilan suara/video belum tersedia di Linux dengan WebKitGTK bawaan distribusi. WebKitGTK 2.52.x (termasuk paket Ubuntu 24.04) dikompilasi tanpa dukungan WebRTC, sehingga `RTCPeerConnection` tidak tersedia dan WhatsApp Web menampilkan pesan browser tidak mendukung panggilan. Ini batasan engine/platform, bukan izin atau konfigurasi aplikasi.
- Antara mengaktifkan `enable-media-stream`, `enable-webrtc`, dan izin kamera/mikrofon/display-capture yang dibatasi ke origin `https://web.whatsapp.com`. Dukungan panggilan penuh memerlukan runtime webview dengan WebRTC (misalnya Chromium/CEF).
- Lihat bagian "Panggilan suara & video" di `README.md`.
