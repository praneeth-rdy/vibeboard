# vibeboard

An infinite, local-first whiteboard. Live at https://vibeboard.praneeth-rdy.com.

## Working on this repo

- Don't guess or invent facts. When a request is unclear, ask before building.
- Commit and push to `origin` at logical checkpoints. Do not add a Claude `Co-Authored-By` trailer (or any Claude attribution) to commits.
- Use subagents when they help, for example for independent parallel work.
- Before committing, run `npm run typecheck`, `npm test` and `npm run build`.

## Product constraints

- Client-only. No backend, no accounts, no server calls for user data. Boards live in the visitor's browser (IndexedDB via Dexie), and the app works offline as a PWA.
- URLs are plain paths (`/`, `/b/<id>`), never `#` routes. GitHub Pages has no rewrites, so the build copies the app shell to `404.html`; keep that working so a refresh or a deep link opens the board.
- Google Tag Manager is injected into production builds only (`GTM_ID` in `vite.config.ts`). Never send board content to it or anywhere else.
- Licensed under PolyForm Noncommercial 1.0.0. It is source-available: never call it "open source".

## Design and brand

- `brand/` (brand book PDF, `vibeboard-brand-brief.txt`, tokens, logo, icons, animations) is the source of truth for colour, type, voice and motion. Read the brief before changing UI or copy.
- Keep it classy, not funky: graphite and paper chrome, one accent (Indigo on light, Periwinkle on dark), light shadows. No pink, neon, gradients or emoji decoration. Colour belongs to the board, not the chrome.
- The name is always lowercase "vibeboard". The only brand line is "think out loud, infinitely." Follow the brief's voice and its list of words to avoid. Say "Saved in this browser", never imply sync or a cloud.
- Icons: toolbar and UI use lucide-react. Brand icons (`src/brand/icons.tsx`, generated from `brand/icons/svg`) are for templates, docs and onboarding. Import shows an arrow into a tray, Export an arrow out of it.
- Motion uses the brand tokens (`--vb-quick`, `--vb-settle`, `--vb-land`, `--vb-wave-draw`). Pan and zoom stay 1:1. Respect reduced motion. The logo-build splash in `index.html` plays on every page load. The other loaders live in `src/brand/motion.tsx`.

## Testing in the browser

- Do end-to-end checks with Claude in Chrome in Brave, which the user calls the "PracBook Browser". The other connected browser is the "AIrambh Browser"; don't use it unless asked.
- Dev server: `npm run dev` (http://localhost:5173/). Stop any server you start when you're done.

## Deploy

Pushing to `main` runs `.github/workflows/build-export.yaml`. It tests, builds and publishes `dist/` to the `build` branch with `praneeth-rdy/static-build-export-action`. GitHub Pages serves the `build` branch on the domain in `public/CNAME`.
