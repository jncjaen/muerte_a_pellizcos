import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  // Desactivado auto-open dentro de contenedor para evitar Error: spawn xdg-open ENOENT
  open: false
  }
});
