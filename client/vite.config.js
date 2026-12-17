import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the React app runs on :5173 and the API on :5050. The proxy forwards
// every /api request to the backend, so the browser sees one origin (no CORS issues)
// and the code can always call "/api/...".
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:5050',
    },
  },
});
