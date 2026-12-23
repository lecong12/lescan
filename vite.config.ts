import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [react(), VitePWA({ registerType: 'autoUpdate', includeAssets: ['icons/icon.svg'], manifest: {
    name: 'LeScan – Quét tài liệu', short_name: 'LeScan', description: 'Quét tài liệu và tạo PDF ngay trên thiết bị.', theme_color: '#102b25', background_color: '#f4f7f5', display: 'standalone', orientation: 'portrait', start_url: '/', icons: [
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }
    ]
  }, workbox: {
    globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
    maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    runtimeCaching: [{
      urlPattern: /^https:\/\/docs\.opencv\.org\/4\.x\/(opencv\.js|opencv_js\.wasm)$/,
      handler: 'CacheFirst',
      options: { cacheName: 'lescan-opencv', expiration: { maxEntries: 2, maxAgeSeconds: 2592000 }, cacheableResponse: { statuses: [0, 200] } }
    }]
  } })]
})