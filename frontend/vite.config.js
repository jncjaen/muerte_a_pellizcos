import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
// Use unified .env values. Vite automatically loads .env.* and exposes VITE_* to client.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ''); // load all (no prefix filter)
  const domain = env.DOMAIN;
  const frontendPort = Number(env.FRONTEND_PORT || 5173);
  const allowedHosts = domain ? [domain] : [];
  return {
    plugins: [react()],
    server: {
      port: frontendPort,
      host: true,
      allowedHosts,
      open: false
    },
    define: {
      __APP_DOMAIN__: JSON.stringify(domain || '')
    }
  };
});
