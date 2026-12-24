# Changelog

Semua perubahan penting pada Antara dicatat di file ini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) dan versi mengikuti [Semantic Versioning](https://semver.org/).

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
