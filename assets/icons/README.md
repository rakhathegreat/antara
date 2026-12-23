# Antara icon exports

All raster icons here are resized directly from the provided logo files at the
repository root:

- `logo icon.svg` — app icon source (resized for every platform)
- `logo.svg` — full-color logo
- `logo putih.svg` — white monochrome logo

No logo artwork is recreated; the exports are only rasterized/resized.

## Contents

- `android/` — mipmaps, Play Store 512, adaptive layers + XML, extra sizes
- `ios/AppIcon.appiconset/` — iOS icon set + `Contents.json`
- Desktop Linux icons live in `src-tauri/icons/` (same resized exports)

Generated with the `icon-generator` skill from a 1024px raster of
`logo icon.svg`:

```bash
python3 ~/.agents/skills/icon-generator/scripts/icon_generator.py \
  logo-icon-1024.png -o assets/icons --extra-sizes 32 64 128 256 512 1024
```

Android adaptive layers use the same source with background `#161515`.
