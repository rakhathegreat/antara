# Changelog

## Unreleased

### Dukungan lintas platform (OS-aware)

- User-Agent dan `navigator.platform` kini mengikuti OS host (Chrome/Linux, Chrome/Windows, Safari/macOS) dan tetap konsisten dengan override User-Agent per akun.
- Handler izin kamera, mikrofon, notifikasi, clipboard, dan display-capture tetap dibatasi ke origin `https://web.whatsapp.com` untuk semua platform.
- Build Windows/macOS siap: target bundler `all`, ikon `.ico`/`.icns`, pembukaan tautan eksternal per OS, direktori home/download per OS, serta argumen WebView2 untuk autoplay panggilan dan notifikasi.
- Panggilan suara/video didukung di Windows (WebView2/Chromium) dan macOS (WKWebView); Linux tetap terkena batasan WebRTC WebKitGTK.

### Catatan rilis — batasan panggilan suara & video

- Panggilan suara/video belum tersedia di Linux dengan WebKitGTK bawaan distribusi. WebKitGTK 2.52.x (termasuk paket Ubuntu 24.04) dikompilasi tanpa dukungan WebRTC, sehingga `RTCPeerConnection` tidak tersedia dan WhatsApp Web menampilkan pesan browser tidak mendukung panggilan. Ini batasan engine/platform, bukan izin atau konfigurasi aplikasi.
- Antara mengaktifkan `enable-media-stream`, `enable-webrtc`, dan izin kamera/mikrofon/display-capture yang dibatasi ke origin `https://web.whatsapp.com`. Dukungan panggilan penuh memerlukan runtime webview dengan WebRTC (misalnya Chromium/CEF).
- Lihat bagian "Batasan panggilan suara & video" di `README.md`.
