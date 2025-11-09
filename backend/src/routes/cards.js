import { Router } from 'express';
import { listPrompts, listFills } from '../repositories/cardsRepo.js';

const router = Router();

// Public read-only endpoints to help the client (admin CRUD will come later)
router.get('/cards/prompts', async (_req, res, next) => {
  try {
    const prompts = await listPrompts();
    res.json(prompts);
  } catch (e) {
    next(e);
  }
});

router.get('/cards/fills', async (req, res, next) => {
  try {
    const limit = Number(req.query.limit || 200);
    const fills = await listFills(limit);
    res.json(fills);
  } catch (e) {
    next(e);
  }
});

export default router;
