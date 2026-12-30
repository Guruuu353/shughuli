import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const API = process.env.VITE_DEV_API || 'http://localhost:4010'
export default defineConfig({
  server: { proxy: { '/api': API, '/uploads': API, '/socket.io': { target: API, ws: true } } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.png', 'apple-touch-icon.png'],
      manifest: {
        id: '/?source=pwa',
        name: 'Shughuli – Errands in Nakuru',
        short_name: 'Shughuli',
        description: 'Laundry, shopping, building, farming and every errand in Nakuru — tracked live.',
        theme_color: '#0E1512', // Android paints its bottom bar with this; the top bar follows the light/dark meta tag
        background_color: '#F6F7F5',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        launch_handler: { client_mode: 'navigate-existing' },
        orientation: 'any',
        start_url: '/',
        scope: '/',
        categories: ['lifestyle', 'shopping', 'business'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        screenshots: [
          { src: 'screenshots/wide.png', sizes: '1280x800', type: 'image/png', form_factor: 'wide', label: 'Shughuli on desktop' },
          { src: 'screenshots/narrow.png', sizes: '390x844', type: 'image/png', form_factor: 'narrow', label: 'Shughuli on phone' }
        ],
        shortcuts: [
          { name: 'Book an errand', url: '/explore' },
          { name: 'My orders', url: '/orders' }
        ]
      },
      workbox: {
        importScripts: ['push-sw.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/uploads/, /^\/socket\.io/],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/tile\.openstreetmap\.org\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'osm-tiles', expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 14 } }
          }
        ]
      }
    })
  ]
})
