import { Router } from 'express';
import { validate, createRoomSchema, joinRoomSchema } from '../utils/validation.js';
import { createRoom, joinRoom } from '../services/roomService.js';
import { query } from '../db/pool.js';

const router = Router();

// Create room (host) - body: { nickname, pointsToWin, cardsPerHand, password }
router.post('/rooms', async (req, res, next) => {
  try {
    const data = validate(createRoomSchema, req.body);
    const { roomId, token } = await createRoom(data);
    res.status(201).json({ roomId, token });
  } catch (e) {
    next(e);
  }
});

// Join room - body: { nickname, token, password }
router.post('/rooms/join', async (req, res, next) => {
  try {
    const data = validate(joinRoomSchema, req.body);
    const result = await joinRoom(data);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

// Get room detail (public-safe)
router.get('/rooms/:id', async (req, res, next) => {
  try {
    const [room] = await query(
      `SELECT id, token, points_to_win, cards_per_hand, is_active, created_at FROM rooms WHERE id = :id`,
      { id: req.params.id }
    );
    if (!room) return res.status(404).json({ error: 'Not found' });
    const players = await query(
      `SELECT nickname, seat, score, is_host FROM room_players WHERE room_id = :id ORDER BY seat ASC`,
      { id: req.params.id }
    );
    res.json({ room, players });
  } catch (e) {
    next(e);
  }
});
// Lookup by token for spectator or convenience (returns same shape as /rooms/:id)
router.get('/rooms/token/:token', async (req, res, next) => {
  try {
    const [room] = await query(
      `SELECT id, token, points_to_win, cards_per_hand, is_active, created_at FROM rooms WHERE token = :token`,
      { token: req.params.token.toUpperCase() }
    );
    if (!room) return res.status(404).json({ error: 'Not found' });
    const players = await query(
      `SELECT nickname, seat, score, is_host FROM room_players WHERE room_id = :id ORDER BY seat ASC`,
      { id: room.id }
    );
    res.json({ room, players });
  } catch (e) {
    next(e);
  }
});

export default router;
