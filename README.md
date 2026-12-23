# Antara

Aplikasi desktop WhatsApp Web yang ringan untuk Linux, dibangun ulang dari nol dengan **Tauri 2 + React 19** sebagai alternatif lebih ringan dari ZapZap.

Lihat [PRD.md](./PRD.md) untuk lingkup, arsitektur, dan rencana fitur lengkap.

## Status

Tahap 0 — scaffold selesai:

- Tauri 2 + React 19 + TypeScript + Vite
- SQLite (`accounts.db`) dengan skema awal `accounts` dan `settings`
- Ikon aplikasi dasar
- UI shell masih placeholder, menunggu `design.md`

## Prasyarat (Linux)

- Rust (stable) + Cargo
- Node.js 20+ dan npm
- WebKitGTK 4.1, libsoup 3, GTK 3, ayatana-appindicator (paket `-dev` untuk build)

Contoh di Debian/Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev libsoup-3.0-dev libgtk-3-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf build-essential
```

## Perintah

```bash
npm install               # pasang dependensi frontend
npm run dev               # jalankan Vite saja
npm run build             # type-check + build frontend ke dist/
npm run tauri dev         # jalankan aplikasi Tauri (dev)
npm run tauri build       # build paket Linux (deb, rpm, appimage)
cd src-tauri && cargo test
```

## Struktur

```text
.
├── PRD.md
├── index.html
├── src/                  # shell React (placeholder)
├── src-tauri/
│   ├── src/lib.rs        # setup Tauri, state aplikasi, command IPC
│   ├── src/db.rs         # koneksi & skema SQLite
│   ├── capabilities/     # izin Tauri (scoped ke window "main")
│   └── tauri.conf.json
├── package.json
└── vite.config.ts
```

## Lisensi

GPL-3.0-or-later. Antara bukan aplikasi resmi WhatsApp; WhatsApp adalah merek dagang Meta.
