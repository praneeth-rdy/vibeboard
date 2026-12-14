# vibeboard

**Live:** https://vibeboard.praneeth-rdy.com

**think out loud, infinitely.** vibeboard is an infinite, local-first whiteboard for brainstorms, flowcharts, database schemas, mind maps, logic circuits, sticky notes, to-dos and habit trackers. No account needed: boards are saved in this browser (IndexedDB) and it works offline. Signing in to sync boards across devices is optional.

## Features

- **Infinite canvas.** Pan with the scroll wheel, Space-drag or the middle mouse button. Zoom from 2% to 3200% at the cursor or with a pinch. Dot or line grid, snap to grid, alignment guides and a minimap.
- **Drawing.** Rectangle, rounded rectangle, ellipse, diamond, triangle, hexagon, parallelogram, cylinder, cloud and star. Also pen, highlighter, text, eraser and laser pointer. Shapes can be sketchy (rough.js) or clean.
- **Connectors.** They attach to shapes and follow them when moved. Routing can be straight, elbow or curved. Ends can be arrows, triangles, dots, bars, diamonds or ER crow's-foot markers. Connectors can carry a text label.
- **Widgets:**
  - To-do lists with progress.
  - Habit tracker (habits × days) with streaks.
  - ER/schema tables with PK/FK flags.
  - Mind maps: Tab adds a child, Enter adds a sibling, and layout is automatic.
  - Logic gates (AND/OR/NOT/NAND/NOR/XOR/XNOR/IN/OUT) that simulate live.
  - Frames.
- **Templates.** Flowchart, database schema, mind map, kanban, sprint retro, SWOT, habit tracker, half-adder circuit and brainstorm.
- **Export.** PNG at 1–4×, SVG with fonts embedded, PDF (whole board or one page per frame), and JSON or XML that can be imported again.
- **Import.** vibeboard JSON and XML, Excalidraw (`.excalidraw` files and clipboard), draw.io / diagrams.net (`.drawio` and `.xml`, compressed or not), Mermaid, SVG and images. Use the file picker, drag and drop, or paste.
- Editing: undo/redo, copy/paste, duplicate, group, lock, z-order, align/distribute.
- **Optional sync.** Sign in with a praneeth-rdy account to sync boards across devices. Signed out, nothing leaves the browser and no sync code is loaded. See CLAUDE.md, "Sync", for the design.
- Command palette (⌘K), keyboard shortcuts (`?`), light and dark themes. Works offline after the first load (PWA).

## Stack

Vite, React 19, TypeScript, Zustand + Immer, Dexie (IndexedDB), Supabase (optional sync, lazy-loaded), rough.js, perfect-freehand, `@excalidraw/mermaid-to-excalidraw`, jsPDF, Tailwind CSS v4, lucide-react and zod. The whole scene is rendered as SVG, so exports use the same renderer as the editor.

## Develop

```bash
cp .env.example .env.local   # optional: Supabase URL and publishable key for sync
npm install
npm run dev        # http://localhost:5173/
npm test           # vitest
npm run build      # outputs dist/
```

## Deploy (GitHub Pages)

`.github/workflows/build-export.yaml` runs on every push to `main`: it tests, builds, and publishes `dist/` to the **`build`** branch using [static-build-export-action](https://github.com/praneeth-rdy/static-build-export-action).

1. In **Settings → Pages**, choose **Deploy from a branch**, branch `build`, folder `/ (root)`.
2. Optional sync: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` repository secrets. Without them the build works and sync is hidden.
3. Pushes made with the default `GITHUB_TOKEN` do not trigger a Pages build. To have Pages redeploy on every export, add a `TOKEN` repository secret: a fine-grained PAT with *Contents: read & write* on this repo. The workflow uses it when it is present.

The app is served at the root of https://vibeboard.praneeth-rdy.com: `public/CNAME` sets the domain and `public/robots.txt` points crawlers at the sitemap. Old `praneeth-rdy.com/vibeboard/` links redirect there. URLs are plain paths (`/b/<board-id>`), with no `#`. Pages has no rewrite rules, so the build also ships the app shell as `404.html`. A refresh or a shared deep link then loads the app, which reads the path. Old `#/b/<id>` links are redirected.

## File format

`*.vibeboard.json` holds `{ type: "vibeboard", version: 1, name, settings, elements: [...] }`, with elements in back-to-front order. The XML export maps the same document losslessly: `t="n"` marks numbers, `t="b"` booleans, `t="a"` arrays of `<i>`, and `t="o"` objects. See `src/model/types.ts` for the element schema.

## Brand

`brand/` holds the brand book (`vibeboard-brand-book.pdf`), a plain-text brief, the logo in SVG and PNG, favicons, social cards, animated loaders, brand icons and CSS tokens. The app's own values live in `src/brand`, `src/index.css` and `src/model/factory.ts`; the favicons and social card in `public/` are copies from `brand/`.

## License

vibeboard is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). You may use, modify and share it for any noncommercial purpose, including personal projects, research, education, and charitable or government organisations. Commercial use is not permitted. If you want to use it commercially, contact the author about a separate licence.

Third-party libraries and fonts keep their own licences: the runtime npm dependencies are MIT, ISC or Apache-2.0, and the bundled IBM Plex and Caveat fonts are under the SIL Open Font License.
