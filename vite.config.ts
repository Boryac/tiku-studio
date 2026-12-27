import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/bi/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      scope: '/bi/',
      base: '/bi/',
      includeAssets: ['icon.svg', 'pwa-192.png', 'pwa-512.png'],
      manifest: {
        name: 'Tiku Studio · 期末刷题工作台',
        short_name: 'Tiku Studio',
        description: '多科目横竖屏适配刷题网站，支持 FSRS 智能复习与云同步',
        start_url: '/bi/',
        scope: '/bi/',
        display: 'standalone',
        background_color: '#F4F5F8',
        theme_color: '#0000FF',
        lang: 'zh-CN',
        icons: [
          { src: '/bi/icon.svg', sizes: 'any', type: 'image/svg+xml' },
          { src: '/bi/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/bi/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/bi/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,ttf}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/bi/index.html',
        navigateFallbackDenylist: [/^\/bi\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^\/bi\/api\/.*/,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  build: {
    target: 'esnext',
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/echarts') || id.includes('node_modules/zrender')) return 'vendor-echarts';
          if (id.includes('node_modules/katex')) return 'vendor-katex';
          if (id.includes('node_modules/motion') || id.includes('node_modules/framer-motion')) return 'vendor-motion';
          if (id.includes('node_modules/fuse.js') || id.includes('node_modules/cmdk')) return 'vendor-search';
          if (id.includes('node_modules/ts-fsrs')) return 'vendor-fsrs';
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/scheduler')) return 'vendor-react';
          return undefined;
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
  },
});
