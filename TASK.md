# Antara — Task List Menuju Rilis

Status saat ini: **alpha / closed beta** — belum layak rilis publik stabil.

## P0 — Blocker rilis publik

### Fitur
- [x] Investigasi fitur call dan video call: WebKitGTK distro (termasuk 2.52.6 di sistem ini) dikompilasi tanpa WebRTC sehingga `RTCPeerConnection` undefined dan tidak dapat diperbaiki dari sisi aplikasi. `enable-media-stream`, `enable-webrtc`, serta izin khusus origin `web.whatsapp.com` sudah diaktifkan untuk capture media.
- [x] Dokumentasikan batasan call/video call di README dan release notes (`CHANGELOG.md`).
- [x] Audit semua key di `DEFAULT_SETTINGS` terhadap pemakaian di backend Rust.
- [x] Implementasikan untuk setelan yang saat ini tidak berefek:
  - [x] `downloads.mode` ("Ask every time") — saat ini selalu auto-save.
  - [x] `downloads.rememberSaveAsDirectory`.
  - [x] `spellcheck.enabled` dan `spellcheck.language`.
  - [x] `performance.persistentCookies`.
  - [x] `privacy.strictProxy` dan `privacy.webrtcShield`.
- [x] Implementasikan shortcut `Ctrl+Shift+H` (hide to tray) atau hapus dari daftar Shortcuts.
- [x] Implementasikan update checker (UPD-01/UPD-02). — dinonaktifkan sementara di `0.2.0-beta.1` (tanpa pengecekan otomatis, UI, atau izin CSP ke GitHub).

### Stabilitas
- [x] Tambahkan `tauri-plugin-single-instance`; instance kedua fokus ke window yang sudah berjalan.
- [x] Uji menjalankan aplikasi dua kali: tidak boleh membuka `accounts.db`/profil webview yang sama.

### Packaging & rilis
- [ ] Build dan uji paket `.deb`, `.rpm`, `.AppImage` di sistem bersih.
- [ ] Periksa `bundle.linux.deb.depends: []` di `tauri.conf.json`; pastikan dependensi webkit2gtk/gtk tetap terdeklarasi (cek dengan `dpkg -I`).
- [ ] Tambahkan file `LICENSE` (GPL-3.0-or-later).
- [ ] Tambahkan `CHANGELOG.md`, tag semver, dan checksum/signing artefak.
- [ ] Perbarui README (masih menyebut Tahap 0 / UI placeholder).

### Keamanan
- [x] Pasang CSP ketat di `tauri.conf.json` (saat ini `csp: null`).
- [x] Batasi auto-grant kamera/mikrofon/display-capture ke origin WhatsApp utama atau minta izin eksplisit.
- [x] Batasi navigasi top-level `data:`/`blob:` di `is_allowed_whatsapp_url`.
- [x] Pastikan shell webview tidak bisa navigasi ke origin eksternal.
- [x] Tambahkan test keamanan untuk validasi URL dan permission.

### Reliabilitas & diagnosa
- [x] Shutdown bersih saat tray Quit (tutup webview, hentikan download, flush SQLite; jangan langsung `exit(0)`). — rutinitas shutdown idempoten menolak unduhan baru, menutup child webview `wa-*`, menghapus berkas unduhan parsial, dan menjalankan `PRAGMA wal_checkpoint(TRUNCATE)` sebelum keluar; juga dipanggil saat close-to-tray nonaktif dan `ExitRequested`.
- [x] Tambahkan log file lokal dengan rotasi; jangan rekam isi pesan (DGN-01). — `logs/antara.log`, rotasi 1 MiB dengan tiga arsip, level lewat `ANTARA_LOG`/`RUST_LOG`, query/fragment URL di-redact.
- [x] Tangani panic/crash dengan log dan dialog ramah saat startup berikutnya (DGN-02). — panic hook menulis log + `logs/last-crash.json`; startup berikutnya menampilkan dialog pemulihan lalu menghapus penanda.
- [x] Uji hapus akun saat webview masih aktif (race penghapusan direktori profil). — `delete_account` menunggu barrier main thread setelah menutup webview, menghapus profil di thread terpisah dengan retry, dan test race ada di `src-tauri/src/whatsapp.rs`.

## P1 — Wajib sebelum rilis stabil

### CI & QA
- [x] Tambahkan GitHub Actions: `cargo fmt --check`, `cargo clippy`, `cargo test`, `tsc --noEmit`, `vite build`, build paket Linux dan Windows. — `.github/workflows/ci.yml` menjalankan job frontend (type-check, build, smoke test Playwright), job Rust (`cargo fmt --all -- --check`, `cargo clippy --tests -- -D warnings`, `cargo test`), serta matrix build paket Linux (`.deb`, `.rpm`, `.AppImage`) dan Windows (NSIS, MSI) dengan artefak diunggah.
- [x] Tambahkan smoke test Playwright untuk shell UI. — `playwright.config.ts` + `tests/e2e/shell.spec.ts`, dijalankan dengan `npm run test:e2e`; mencakup onboarding, validasi nama akun, overview, setelan tema/proxy, shortcut keyboard, kunci sesi, dan seed akun mode preview.
- [ ] Uji asap manual di X11 dan Wayland (GNOME, KDE Plasma, XFCE, Cinnamon, sway/Hyprland). — belum dijalankan; lingkungan pengembangan saat ini tidak memiliki sesi grafis/display server.
- [ ] Benchmark RAM dan ukuran paket sesuai target PRD. — belum diukur terhadap ZapZap; butuh sesi grafis nyata untuk RSS idle dan pembanding paket ZapZap.
- [ ] Uji multi-akun terisolasi, proxy, notifikasi, download, dan tray di sesi grafis nyata. — belum dijalankan; butuh sesi grafis nyata dan login WhatsApp Web.

## P2 — Fitur PRD yang belum lengkap
- [ ] i18n / pilihan bahasa antarmuka.
- [ ] Kunci sesi persisten setelah restart.
