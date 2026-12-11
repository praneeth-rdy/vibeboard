# vibeboard brand assets, v1.1 (December 11, 2026)

Everything here matches the shipped app (`src/brand`, `src/index.css`, `src/model/factory.ts`) and the brand book.

## What's inside
- `README.md`
- `animation/` (7 files)
- `favicon/` (7 files)
- `icons/` (32 files)
- `logo/` (54 files)
- `social/` (2 files)
- `tokens/` (1 files)
- `vibeboard-brand-book.pdf`
- `vibeboard-brand-brief.txt`
- `README.md`

## Folders
- **logo/svg**: the wave mark (default, dark-UI edge, one-color black and white), the wordmark in Ink and Paper, and the horizontal and stacked lockups. Wordmarks are outlined paths, so no fonts are needed.
- **logo/png**: every mark from 16 to 1024 px, and lockups and wordmarks at 1200 px wide.
- **favicon**: favicon.svg, favicon.ico (16/32/48), apple-touch-icon (180), PWA icons (192, 512) and a full-bleed maskable icon.
- **animation**: animated SVGs: logo build (plays once), logo loop, board loading (wave), working (dot ride), inline busy (dots), progress bar, saving to saved. Use them as `<img src>` or inline. Each one stops on its final frame when reduced motion is on.
- **icons**: 16 brand icons, 24 px grid, 2 px stroke, as SVG and 96 px PNG. Recolor them through the `stroke` attribute.
- **social**: Open Graph card, 1200 x 630.
- **tokens**: CSS custom properties (light, dark, motion) and the content palettes.
- **vibeboard-brand-brief.txt**: the whole brand as plain text for AI tools and briefs.
- **vibeboard-brand-book.pdf**: the brand book.

## Fonts
IBM Plex Sans, IBM Plex Mono and Caveat, all under the SIL Open Font License, from Google Fonts or the app bundle.
