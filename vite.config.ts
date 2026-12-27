import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

export default defineConfig({
  // Chemins relatifs : l'app fonctionne sous /FitProject/ comme en local.
  base: './',
  plugins: [
    react(),
    VitePWA({
      // « prompt » : jamais de rechargement surprise au milieu d'une séance.
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'icon.svg'],
      manifest: {
        name: 'FitCoach',
        short_name: 'FitCoach',
        description: 'Coach sportif personnel',
        lang: 'fr',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        background_color: '#0e1116',
        theme_color: '#0e1116',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,json,woff2}'] },
    }),
  ],
})
