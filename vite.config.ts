import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const BASE = process.env.BASE_PATH ?? '/'
// Absolute URL of the deployed site, for Open Graph tags (social previews need absolute image URLs).
const SITE_URL = (process.env.SITE_URL ?? 'https://vibeboard.praneeth-rdy.com').replace(/\/$/, '') + BASE
const siteUrl = (): Plugin => ({
  name: 'site-url',
  transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', SITE_URL),
})

// Google Tag Manager, injected into production builds only so local development isn't tracked.
// Override with GTM_ID=GTM-XXXX at build time, or set GTM_ID= (empty) to build without it.
const GTM_ID = process.env.GTM_ID ?? 'GTM-KTK5L3W4'
const tagManager = (): Plugin => ({
  name: 'google-tag-manager',
  apply: 'build',
  transformIndexHtml() {
    if (!/^GTM-[A-Z0-9]+$/.test(GTM_ID)) return []
    return [
      {
        tag: 'script',
        injectTo: 'head-prepend',
        children: `window.dataLayer=window.dataLayer||[];window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});`,
      },
      { tag: 'script', injectTo: 'head-prepend', attrs: { async: true, src: `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}` } },
    ]
  },
})

// GitHub Pages has no rewrites: it serves 404.html for unknown paths, so ship the app shell
// as 404.html too and deep links like /b/:id survive a refresh. Boards live in the
// visitor's browser, so 404.html is kept out of search results. Also writes sitemap.xml.
const pagesSpaFallback = (): Plugin => {
  let outDir = 'dist'
  return {
    name: 'pages-spa-fallback',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      const html = readFileSync(resolve(outDir, 'index.html'), 'utf8')
      const fallback = html
        .replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex, follow" />')
        .replace(/<link rel="canonical"[^>]*>\s*/, '')
        .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/, '')
      writeFileSync(resolve(outDir, '404.html'), fallback)
      const today = new Date().toISOString().slice(0, 10)
      writeFileSync(
        resolve(outDir, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE_URL}</loc><lastmod>${today}</lastmod></url>\n</urlset>\n`,
      )
    },
  }
}

// Served from the root of vibeboard.praneeth-rdy.com (public/CNAME). Set BASE_PATH to host it under a path.
export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    tailwindcss(),
    siteUrl(),
    tagManager(),
    pagesSpaFallback(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png'],
      workbox: {
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{js,css,html,svg,woff2,png}'],
        // The sync engine (Supabase) is loaded only for signed-in people and only online: never precache it,
        // so signed-out visitors never download it. Offline edits sync once the engine loads back online.
        globIgnores: ['**/engine-*.js'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        // New versions apply on the next reload: the new worker takes over as soon as it's installed
        // instead of waiting for every tab to close. src/main.tsx reloads once if an open old page
        // then can't load one of its own files.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: 'vibeboard',
        short_name: 'vibeboard',
        description: 'An infinite, local-first whiteboard for brainstorms, flowcharts, schemas, mind maps and habit trackers. No account needed.',
        theme_color: '#1F2329',
        background_color: '#F4F4F2',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
})
