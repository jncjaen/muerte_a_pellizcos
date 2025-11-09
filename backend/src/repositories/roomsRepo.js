// Data access layer for rooms and players
import { query } from '../db/pool.js';

export async function insertRoom({ token, passwordHash, createdByNickname, pointsToWin, cardsPerHand }) {
  const rows = await query(
    `INSERT INTO rooms (token, password_hash, created_by, points_to_win, cards_per_hand)
     VALUES (:token, :passwordHash, :createdByNickname, :pointsToWin, :cardsPerHand)`,
    { token, passwordHash, createdByNickname, pointsToWin, cardsPerHand }
  );
  return rows.insertId;
}

export async function getRoomById(id) {
  const rows = await query(`SELECT * FROM rooms WHERE id = :id`, { id });
  return rows[0] || null;
}

export async function getRoomByToken(token) {
  const rows = await query(`SELECT * FROM rooms WHERE token = :token`, { token });
  return rows[0] || null;
}

export async function addPlayer({ roomId, nickname, seat, isHost }) {
  await query(
    `INSERT INTO room_players (room_id, nickname, seat, score, is_host)
     VALUES (:roomId, :nickname, :seat, 0, :isHost)`,
    { roomId, nickname, seat, isHost: isHost ? 1 : 0 }
  );
}

export async function getPlayers(roomId) {
  return query(
    `SELECT room_id, nickname, seat, score, is_host FROM room_players WHERE room_id = :roomId ORDER BY seat ASC`,
    { roomId }
  );
}

export async function getPlayer(roomId, nickname) {
  const rows = await query(
    `SELECT room_id, nickname, seat, score, is_host FROM room_players WHERE room_id = :roomId AND nickname = :nickname LIMIT 1`,
    { roomId, nickname }
  );
  return rows[0] || null;
}

export async function updateScore(roomId, nickname, delta) {
  await query(
    `UPDATE room_players SET score = score + :delta WHERE room_id = :roomId AND nickname = :nickname`,
    { roomId, nickname, delta }
  );
}

export async function setSeat(roomId, nickname, seat) {
  await query(
    `UPDATE room_players SET seat = :seat WHERE room_id = :roomId AND nickname = :nickname`,
    { roomId, nickname, seat }
  );
}

export async function removePlayer(roomId, nickname) {
  await query(`DELETE FROM room_players WHERE room_id = :roomId AND nickname = :nickname`, { roomId, nickname });
}

export async function countPlayers(roomId) {
  const rows = await query(`SELECT COUNT(*) as cnt FROM room_players WHERE room_id = :roomId`, { roomId });
  return rows[0]?.cnt || 0;
}

export async function endRoom(roomId) {
  await query(`UPDATE rooms SET is_active = 0 WHERE id = :roomId`, { roomId });
}

export async function updateRoomActivity(roomId) {
  try {
    await query(`UPDATE rooms SET last_activity = CURRENT_TIMESTAMP WHERE id = :roomId`, { roomId });
  } catch (e) {
    if (e.code === 'ER_BAD_FIELD_ERROR') {
      // Attempt to add column dynamically (fallback for missing migration)
      try {
        await query(`ALTER TABLE rooms ADD COLUMN last_activity TIMESTAMP NULL DEFAULT NULL`);
        await query(`UPDATE rooms SET last_activity = created_at WHERE last_activity IS NULL`);
        await query(`UPDATE rooms SET last_activity = CURRENT_TIMESTAMP WHERE id = :roomId`, { roomId });
      } catch (inner) {
        // swallow to avoid crashing
      }
    }
  }
}
