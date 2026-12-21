import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  // The Flask backend (python run.py) serves /data (web client) and /api
  server: {
    proxy: {
      '/data': process.env.BACKEND_URL || 'http://localhost:5000',
      '/api': process.env.BACKEND_URL || 'http://localhost:5000',
    },
  },
});
