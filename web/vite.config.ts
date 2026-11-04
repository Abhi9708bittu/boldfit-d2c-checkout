import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy API + webhook calls to the backend so the browser talks same-origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/webhooks': 'http://localhost:4000',
    },
  },
});
