# vibeboard

An infinite, local-first whiteboard. Live at https://vibeboard.praneeth-rdy.com.

## Working on this repo

- Don't guess or invent facts. When a request is unclear, ask before building.
- Commit and push to `origin` at logical checkpoints. Do not add a Claude `Co-Authored-By` trailer (or any Claude attribution) to commits.
- Use subagents when they help, for example for independent parallel work.
- Before committing, run `npm run typecheck`, `npm test` and `npm run build`.

## Product constraints

- Local-first. Boards live in the visitor's browser (IndexedDB via Dexie), and the app works fully offline and signed out as a PWA. No account needed: that is the product line. Account sync is optional (see "Sync" below); signed-out visitors make no network calls to Supabase and see nothing of it except a quiet "Sign in to sync" entry.
- URLs are plain paths (`/`, `/b/<id>`), never `#` routes. GitHub Pages has no rewrites, so the build copies the app shell to `404.html`; keep that working so a refresh or a deep link opens the board.
- Google Tag Manager is injected into production builds only (`GTM_ID` in `vite.config.ts`). Never send board content to it or anywhere else.
- Licensed under PolyForm Noncommercial 1.0.0. It is source-available: never call it "open source".

## Design and brand

- `brand/` (brand book PDF, `vibeboard-brand-brief.txt`, tokens, logo, icons, animations) is the source of truth for colour, type, voice and motion. Read the brief before changing UI or copy.
- Keep it classy, not funky: graphite and paper chrome, one accent (Indigo on light, Periwinkle on dark), light shadows. No pink, neon, gradients or emoji decoration. Colour belongs to the board, not the chrome.
- The name is always lowercase "vibeboard". The only brand line is "think out loud, infinitely." Follow the brief's voice and its list of words to avoid. Signed out: say "Saved in this browser" and give no hint of sync or a cloud beyond the "Sign in to sync" entry. Signed in: sync wording ("Synced", "stored with your account") is allowed. Never say "cloud".
- Icons: toolbar and UI use lucide-react. Brand icons (`src/brand/icons.tsx`, generated from `brand/icons/svg`) are for templates, docs and onboarding. Import shows an arrow into a tray, Export an arrow out of it.
- Motion uses the brand tokens (`--vb-quick`, `--vb-settle`, `--vb-land`, `--vb-wave-draw`). Pan and zoom stay 1:1. Respect reduced motion. The logo-build splash in `index.html` plays on every page load. The other loaders live in `src/brand/motion.tsx`.

## Testing in the browser

- Do end-to-end checks with Claude in Chrome in Brave, which the user calls the "PracBook Browser". The other connected browser is the "AIrambh Browser"; don't use it unless asked.
- Dev server: `npm run dev` (http://localhost:5173/). Stop any server you start when you're done.

## Deploy

Pushing to `main` runs `.github/workflows/build-export.yaml`. It tests, builds and publishes `dist/` to the `build` branch with `praneeth-rdy/static-build-export-action`. GitHub Pages serves the `build` branch on the domain in `public/CNAME`.

## Sync (added 2026-12-14)

Optional account sync across devices, built on the shared praneeth-rdy auth (Supabase project `open-tools`, spec in the auth repo's `docs/SYNC.md` and `docs/DATABASE.md`). IndexedDB stays the source the UI reads; sync copies changes up and down in the background.

- **No requests when signed out.** `src/main.tsx` calls `startSync()` (`src/sync/state.ts`), which checks `document.cookie` for `sb-<project ref>-auth-token` (or chunked `.0`). Only then does it `import('./engine')`. Supabase lives only in that lazy chunk (`dist/assets/engine-*.js`); never import `@supabase/*` or `src/sync/engine.ts` statically from app code. Keep it that way. The chunk is excluded from the service-worker precache (`globIgnores` in `vite.config.ts`), so signed-out visitors never download it. Opened offline, the import fails and `startSync` retries on `online`, focus and visibility; on start the engine pushes everything newer than the `synced` table (`src/sync/pending.ts`), so edits made while it wasn't loaded still sync.
- **Env vars:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (`.env.local` for dev, see `.env.example`; repo secrets of the same names in the workflow). If either is missing, `SYNC_CONFIGURED` is false and all sync UI is hidden. Only the publishable key, never a secret key.
- **Files:** `src/sync/config.ts` (env, cookie check, URLs), `src/sync/state.ts` (zustand UI state, lazy loader, sign out), `src/sync/merge.ts` (pure decisions, unit-tested), `src/sync/engine.ts` (Supabase client and the push/pull loop), `src/ui/SyncMenu.tsx` (menu entry, account panel), `src/persistence/changes.ts` (local change feed the engine listens to).
- **Client:** `createBrowserClient` from `@supabase/ssr` with cookie domain `.praneeth-rdy.com` on praneeth-rdy hosts (undefined elsewhere), path `/`, `sameSite: 'lax'`, `secure` on https. Versions are pinned exactly. Sign in links to `https://auth.praneeth-rdy.com/?return=<current URL>`. Sign out is `signOut({ scope: 'local' })`: it signs out of every praneeth-rdy app on this device; local boards stay.
- **Account checks each cycle:** `profiles.delete_after` set → stop ("Your account is set to be deleted."). Register with an insert-only upsert on `app_states` (`app = 'vibeboard'`, `ignoreDuplicates`); `deleted_at` set → stop with the restore note. Stopping keeps local data and clears the sync bookkeeping so a restore resumes with a full merge. `app_states.last_synced_at` is updated after a successful cycle.
- **Kinds:** one, `board`. `sync_items` row id = board id, `updated_at` = the board's `updatedAt` (or the tombstone's `deletedAt`), `data` = `{ name, createdAt, docUpdatedAt, tooLarge? }`. Deletes are tombstone rows (`deleted: true`, `data: null`), never row deletes. Thumbnails and summaries are not synced; each device renders its own.
- **Storage:** private bucket `sync`, one file per content version: `<userId>/vibeboard/<boardId>/<docUpdatedAt>.json` = `{ type: 'vibeboard-board', version: 1, doc }` (the `docs` record without `viewport`, images embedded). The path starts `<uid>/vibeboard/` to match the Storage RLS (folder[1] = uid, folder[2] = app). The row's `data.docUpdatedAt` names the exact version, and pulls download exactly that file, so a row is never paired with another device's content. Push order: upload the new version, upsert the row with `.select('id')` (the server returns only rows it accepted; it skips stale ones), then remove the version the accepted row replaced, or our fresh upload if the row was rejected (`versionsToDelete` in `merge.ts`). An accepted delete removes the board's last version. Over 25 MB: not uploaded, row gets `tooLarge`, the board card shows "Too large to sync".
- **Cycle:** pull (rows with `server_updated_at` newer than the last pull minus a minute of overlap, paged) then push (boards whose `updatedAt` or doc `updatedAt` is newer than what the `synced` table says this device last synced). Pull runs first, also on first sign-in, so an older local file never overwrites a newer one in Storage. Runs on load, 2 s after a local change, on focus (at most every 30 s), every 3 minutes and when back online; failures retry with backoff. A pulled row applies only if strictly newer than the local board or tombstone (last writer wins); content is downloaded only when its `docUpdatedAt` is newer. The local viewport is kept. If the open board has unsaved edits, the remote change is skipped (the local push wins); otherwise the open board reloads.
- **Dexie v2** (`src/persistence/db.ts`): `docs.updatedAt` (indexed, filled from the board's `updatedAt` on upgrade), `tombstones` (deleted boards), `synced` (per-board sync bookkeeping, with the owning `userId`) and `syncMeta` (`lastPulled:<userId>`).
- **Accounts on one browser:** a board belongs to the account it was first synced with (`synced.userId`). When a different account signs in, only boards never synced to any account merge into it. Boards of the earlier account stay in this browser, are never pushed into (or overwritten from) the new account, and show "Synced with another account" on their card while the new account is signed in; edits and deletes to them sync when their own account signs in again. Stopping sync (data deleted, account being deleted) keeps ownership but forgets what the account has, so a restore re-pushes that account's boards.
- **Timestamps:** content edits (`saveBoard`, `createBoard`) bump board and doc `updatedAt`; `renameBoard` bumps only the board. `saveViewport` and `saveThumbnail` are not edits and don't sync. Keep new writes in `db.ts` and call `emitLocalChange` for anything that should sync.
- **Copy:** signed out, nothing changes except "Sign in to sync" (board menu and dashboard header). Signed in: email, "Synced" / "Syncing" / "Offline", "Manage account and data" (https://auth.praneeth-rdy.com/account), "Sign out", and privacy: boards are also stored with your account (https://auth.praneeth-rdy.com/privacy).
- **Tests:** `tests/sync-merge.test.ts`, `tests/sync-config.test.ts`, `tests/db.test.ts` (Dexie upgrade with `fake-indexeddb`), `tests/sync-engine.test.ts` (the engine against an in-memory fake of the Supabase tables and Storage: account ownership across sign-ins).
- Stale cached copy: After a deploy, a signed-in visitor still on an old cached copy asks for an engine file the server no longer has; online, `src/sync/staleBuild.ts` activates the new service worker and reloads once (a sessionStorage flag prevents loops, cleared when the engine starts) instead of showing "Offline".
- Updates: new versions apply on the next reload (`skipWaiting`, `clientsClaim`, `cleanupOutdatedCaches` in `vite.config.ts`). A page that was already open may then fail to load one of its old lazy files; `src/lib/staleChunks.ts` reloads it once into the new version (online only, per-tab flag, owner decided 2026-12-17).
