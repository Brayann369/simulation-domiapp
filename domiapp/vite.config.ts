/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Color de marca para la barra del sistema y la pantalla de arranque (marca-500, 4.7:1 con blanco).
const COLOR_MARCA = '#c94a0e'

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    // PWA instalable: manifiesto en español, íconos y shell sin conexión (precarga de la app y
    // respuesta con index.html para cualquier ruta). En desarrollo no se registra el service worker.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icono.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'DomiApp',
        short_name: 'DomiApp',
        description: 'Domicilios, mandados, pedidos y acarreos de tu pueblo.',
        lang: 'es-CO',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: COLOR_MARCA,
        background_color: COLOR_MARCA,
        categories: ['food', 'shopping', 'travel'],
        icons: [
          { src: '/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icono-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, host: true, allowedHosts: ['.ngrok-free.app'] },
  build: {
    rolldownOptions: {
      output: {
        // Librerías en chunks propios: cambian poco y quedan en caché entre versiones de la app.
        // Leaflet solo se descarga con la primera pantalla que tiene mapa.
        codeSplitting: {
          groups: [
            { name: 'leaflet', test: /node_modules[\\/]leaflet[\\/]/, priority: 30 },
            { name: 'zod', test: /node_modules[\\/]zod[\\/]/, priority: 20 },
            { name: 'vue', test: /node_modules[\\/](@vue|vue|vue-router|pinia|@vueuse)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    // npm run test:cov: cobertura de las reglas de negocio (V8 pide 90 % o más).
    coverage: {
      provider: 'v8',
      include: ['src/domain/rules/**'],
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      thresholds: { lines: 90 },
    },
  },
})
