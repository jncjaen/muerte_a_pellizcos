import { Router } from 'express';
import { pool } from '../db/pool.js';

const router = Router();

// Simple health and db check
router.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'up' });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.get('/version', (_req, res) => {
  res.json({ name: 'cardgame-backend', version: '0.1.0' });
});

export default router;
