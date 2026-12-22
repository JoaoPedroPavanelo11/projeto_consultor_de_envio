import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Nada embutido como data: na página, para a CSP poder proibir isso.
  build: { assetsInlineLimit: 0 },
  // Front e API ficam na mesma origem, como em produção: sem CORS.
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
