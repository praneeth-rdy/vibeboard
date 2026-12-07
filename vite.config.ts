import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

// GitHub Pages has no rewrites: it serves 404.html for unknown paths, so ship the app shell
// as 404.html too and deep links like /vibeboard/b/:id survive a refresh.
const pagesSpaFallback = (): Plugin => {
  let outDir = 'dist'
  return {
    name: 'pages-spa-fallback',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'))
    },
  }
}

// GitHub Pages serves the app from /<repo>/ — CI sets BASE_PATH from the repo name.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/vibeboard/',
  plugins: [
    react(),
    tailwindcss(),
    pagesSpaFallback(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      workbox: { navigateFallback: 'index.html', globPatterns: ['**/*.{js,css,html,svg,woff2,png}'], maximumFileSizeToCacheInBytes: 8 * 1024 * 1024 },
      manifest: {
        name: 'vibeboard',
        short_name: 'vibeboard',
        description: 'Infinite whiteboard for brainstorms, diagrams, schemas & mind maps. Runs fully in your browser.',
        theme_color: '#1F2329',
        background_color: '#141518',
        display: 'standalone',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
})
