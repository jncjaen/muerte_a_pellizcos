// HTTP + WS server bootstrap
import http from 'http';
import { createApp } from './app.js';
import { createIO } from './ws/io.js';
import { config } from './config.js';
import { pool } from './db/pool.js';

async function waitForDb() {
  const delayMs = Number(process.env.DB_INIT_DELAY_MS || 2000);
  let attempt = 0;
  while (true) {
    attempt++;
    try {
      await pool.query('SELECT 1');
      console.log(`[backend] DB ready after ${attempt} attempt(s)`);
      return;
    } catch (err) {
      console.warn(`[backend] DB not ready (attempt ${attempt}): ${err.code || err.message}. Retrying in ${delayMs}ms`);
      await new Promise(r => setTimeout(r, delayMs));
    }
  }
}

async function start() {
  await waitForDb();

  const app = createApp();
  const server = http.createServer(app);

  // Attach WebSocket server
  createIO(server);

  server.listen(config.port, () => {
    console.log(`[backend] Listening on port ${config.port}`);
  });
}

start().catch(err => {
  console.error('[backend] Failed to start unexpectedly:', err);
  // Do not exit; allow nodemon to keep process and maybe code edits
});
