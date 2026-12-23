import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [react(), VitePWA({ registerType: 'autoUpdate', includeAssets: ['icons/icon-192.png'], manifest: {
    name: 'LeScan – Quét tài liệu', short_name: 'LeScan', description: 'Quét tài liệu và tạo PDF ngay trên thiết bị.', theme_color: '#102b25', background_color: '#f4f7f5', display: 'standalone', orientation: 'portrait', start_url: '/', icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }
    ]
  }, workbox: { globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'], maximumFileSizeToCacheInBytes: 5 * 1024 * 1024 } })]
})