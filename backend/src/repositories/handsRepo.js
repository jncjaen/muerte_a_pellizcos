// Repository for player hands and used fills tracking
import { query } from '../db/pool.js';

export async function getHand(roomId, nickname) {
  return query(
    `SELECT ph.fill_id as id, cf.text
     FROM player_hand ph
     JOIN cards_fill cf ON cf.id = ph.fill_id
     WHERE ph.room_id = :roomId AND ph.nickname = :nickname
     ORDER BY ph.fill_id ASC`,
    { roomId, nickname }
  );
}

export async function addCardsToHand(roomId, nickname, fillIds = []) {
  if (!fillIds.length) return;
  const values = fillIds.map((id, i) => `(:roomId, :nickname, :f${i})`).join(',');
  const params = fillIds.reduce((acc, id, i) => ({ ...acc, [`f${i}`]: id }), { roomId, nickname });
  await query(
    `INSERT IGNORE INTO player_hand (room_id, nickname, fill_id) VALUES ${values}`,
    params
  );
}

export async function removeCardsFromHand(roomId, nickname, fillIds = []) {
  if (!fillIds.length) return;
  const placeholders = fillIds.map((_, i) => `:rid${i}`).join(',');
  const params = fillIds.reduce((acc, id, i) => ({ ...acc, [`rid${i}`]: id }), {});
  await query(
    `DELETE FROM player_hand WHERE room_id = :roomId AND nickname = :nickname AND fill_id IN (${placeholders})`,
    { roomId, nickname, ...params }
  );
}

export async function markUsed(roomId, roundId, fillIds = []) {
  if (!fillIds.length) return;
  const values = fillIds.map((id, i) => `(:roomId, :f${i}, :roundId)`).join(',');
  const params = fillIds.reduce((acc, id, i) => ({ ...acc, [`f${i}`]: id }), { roomId, roundId });
  await query(
    `INSERT IGNORE INTO room_used_fill (room_id, fill_id, used_in_round) VALUES ${values}`,
    params
  );
}

export async function listUsed(roomId) {
  return query(`SELECT fill_id FROM room_used_fill WHERE room_id = :roomId`, { roomId });
}

export async function countHand(roomId, nickname) {
  const rows = await query(
    `SELECT COUNT(*) as c FROM player_hand WHERE room_id = :roomId AND nickname = :nickname`,
    { roomId, nickname }
  );
  return rows[0]?.c || 0;
}
