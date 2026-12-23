# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Aplikasi desktop Linux berbentuk native wrapper (Tauri 2); lapisan antarmuka yang dirancang adalah webview shell React.

## Stack

React 19 + TypeScript + Vite untuk shell UI; Rust + Tauri 2 (multi-webview) untuk backend; SQLite (`rusqlite`) untuk data akun dan setelan. Keputusan pengguna.

## Users

Pengguna desktop Linux yang ingin WhatsApp Web terpisah dari browser, termasuk pengguna multi-akun (pribadi dan kerja) yang membutuhkan sesi terisolasi, notifikasi native, dan pergantian akun cepat.

## Product Purpose

Membungkus WhatsApp Web dalam aplikasi desktop yang jauh lebih ringan daripada ZapZap (PyQt6 + QtWebEngine) tanpa mengorbankan fitur: multi-akun, tray, notifikasi native, kustomisasi, pengaturan lengkap, dan paket distribusi Linux.

## Positioning

Dibangun ulang dengan Tauri 2 dan WebKitGTK sistem, bukan membundel Chromium dan runtime Python/Qt. Ringan, lokal, tanpa telemetri.

## Operating Context

Aplikasi dipakai sepanjang hari di desktop sebagai klien pesan utama. Pengguna membuka banyak akun sekaligus, mengandalkan tray dan notifikasi, serta mengatur tampilan, unduhan, privasi, dan spellcheck dari halaman Setelan. Sesi login WhatsApp tetap dikelola WhatsApp Web.

## Capabilities and Constraints

- Lingkup rilis: Linux (x86_64, aarch64); paket DEB, RPM, AppImage, Flatpak.
- Fase saat ini: scaffold selesai; integrasi child webview WhatsApp Web dan fitur native menyusul.
- Shell UI mencakup: sidebar akun, ikhtisar akun, ruang kerja akun, onboarding, tambah/edit/hapus akun, dan halaman Setelan (tampilan, notifikasi, unduhan, bahasa & kamus, performa, privasi & jaringan, pintasan, tentang).
- Data akun dan setelan dipersistensi ke SQLite di mode Tauri, dengan fallback localStorage untuk pratinjau di browser.
- Tema visual yang mengikat: `DESIGN.md` (Ramp — sistem editorial monokrom dengan satu aksen kuning penanda, tema terang).
- Batasan WebKitGTK terdokumentasi di `PRD.md` §11.

## Brand Commitments

Nama produk: Antara. Lisensi GPL-3.0-or-later. Gaya visual mengikuti `DESIGN.md`: kanvas Bone, kartu putih bergaris rambut tanpa bayangan, tipografi Inter satu bobot (400), aksi utama dan status aktif memakai Highlighter Yellow.

## Evidence on Hand

- `PRD.md` — kebutuhan produk dan fungsional lengkap.
- `DESIGN.md` — sistem visual Ramp yang dijadikan acuan gaya.
- Kode scaffold di `src/` dan `src-tauri/`.
- Tidak ada aset merek, tangkapan layar asli, atau data pengguna nyata; konten contoh di UI adalah sintetis dan diberi label pratinjau.

## Product Principles

1. Ringan dan tenang: setiap layar terasa lapang, tanpa kemewahan visual yang tidak berfungsi.
2. Jelas saat digunakan: kontrol dan status konsisten di seluruh layar agar pengguna cepat menyelesaikan tugas.
3. Lokal dan privat: data tersimpan di perangkat, tanpa telemetri.
4. Jujur pada keadaan: pratinjau dan data sintetis diberi label; fitur yang belum aktif tidak berpura-pura berjalan.

## Accessibility & Inclusion

Kontrol dapat diakses keyboard, memiliki nama dan peran aksesibel, kontras teks memadai, serta fokus terlihat jelas di seluruh permukaan.
