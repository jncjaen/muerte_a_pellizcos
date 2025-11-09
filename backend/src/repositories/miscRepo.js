import { query } from '../db/pool.js';

function parseIds(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map(Number).filter(Number.isFinite);
    }
    return [];
  } catch {
    return [];
  }
}

export async function getRoomState(roomId) {
  const roomRows = await query(
    `SELECT id, token, points_to_win, cards_per_hand, is_active, created_at
     FROM rooms
     WHERE id = :roomId`,
    { roomId }
  );
  const room = roomRows[0];
  if (!room) return null;

  const players = await query(
    `SELECT nickname, seat, score, is_host
     FROM room_players
     WHERE room_id = :roomId
     ORDER BY seat ASC`,
    { roomId }
  );

  const roundRows = await query(
    `SELECT *
     FROM rounds
     WHERE room_id = :roomId
     ORDER BY round_no DESC
     LIMIT 1`,
    { roomId }
  );
  const lastRound = roundRows[0] || null;

  let submissions = [];
  if (lastRound) {
    const submissionRows = await query(
      `SELECT id, player_nickname, chosen_fill_ids
       FROM submissions
       WHERE round_id = :roundId`,
      { roundId: lastRound.id }
    );
    submissions = submissionRows.map(row => ({
      id: row.id,
      playerNickname: row.player_nickname,
      fillIds: parseIds(row.chosen_fill_ids)
    }));
  }

  return {
    room,
    players,
    lastRound,
    submissions
  };
}
