import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const coreUrl = 'http://localhost:8080';
const publicPageProxyPath = '^/(?!admin(?:[/?]|$)|api(?:[/?]|$)|uploads(?:[/?]|$)|themes(?:[/?]|$))';
const publicPagePath = new RegExp(publicPageProxyPath);

export default defineConfig({
  base: '/admin/',
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  plugins: [
    react(),
    {
      name: 'public-page-redirect',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (
            (request.method === 'GET' || request.method === 'HEAD') &&
            request.url &&
            publicPagePath.test(request.url) &&
            request.headers['sec-fetch-dest'] !== 'iframe'
          ) {
            response.writeHead(302, { Location: `${coreUrl}${request.url}` });
            response.end();
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: coreUrl,
        changeOrigin: true,
      },
      '/uploads': {
        target: coreUrl,
        changeOrigin: true,
      },
      '/themes': {
        target: coreUrl,
        changeOrigin: true,
      },
      // Keep navigation inside the Builder preview iframe on the same origin.
      [publicPageProxyPath]: {
        target: coreUrl,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          // Vendor chunks
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'dnd-vendor': [
            '@dnd-kit/core',
            '@dnd-kit/sortable',
            '@dnd-kit/utilities',
          ],
          'quill-vendor': ['quill', 'react-quilljs'],
          'axios-vendor': ['axios'],
        },
      },
    },
  },
});
