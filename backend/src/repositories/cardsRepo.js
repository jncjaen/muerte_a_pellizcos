// Data access for cards (prompts and fills)
import { query } from '../db/pool.js';

export async function listPrompts() {
  return query(`SELECT id, text, blanks, is_active FROM cards_prompt WHERE is_active = 1 ORDER BY id DESC`);
}

export async function listFills(limit = 200) {
  return query(`SELECT id, text, is_active, category FROM cards_fill WHERE is_active = 1 ORDER BY id DESC LIMIT :limit`, { limit });
}

export async function randomPrompt(maxBlanks) {
  // Only prompts with blanks < cardsPerHand
  const rows = await query(
    `SELECT id, text, blanks FROM cards_prompt
     WHERE is_active = 1 AND blanks < :maxBlanks
     ORDER BY RAND() LIMIT 1`,
    { maxBlanks }
  );
  return rows[0] || null;
}

export async function randomFills(n) {
  return query(
    `SELECT id, text FROM cards_fill WHERE is_active = 1 ORDER BY RAND() LIMIT :n`,
    { n }
  );
}

export async function getPromptById(promptId) {
  const rows = await query(
    `SELECT id, text, blanks FROM cards_prompt WHERE id = :promptId`,
    { promptId }
  );
  return rows[0] || null;
}

export async function getFillsByIds(ids = []) {
  if (!ids.length) return [];
  const placeholders = ids.map((_, idx) => `:id${idx}`).join(', ');
  const params = ids.reduce((acc, id, idx) => {
    acc[`id${idx}`] = id;
    return acc;
  }, {});
  return query(
    `SELECT id, text FROM cards_fill WHERE id IN (${placeholders})`,
    params
  );
}

export async function randomAvailableFills(roomId, n) {
  // Excluye fills ya usados y los que están actualmente en manos de jugadores para evitar duplicados simultáneos
  let rows = await query(
    `SELECT cf.id, cf.text FROM cards_fill cf
     LEFT JOIN room_used_fill uf ON uf.fill_id = cf.id AND uf.room_id = :roomId
     LEFT JOIN player_hand ph ON ph.fill_id = cf.id AND ph.room_id = :roomId
     WHERE cf.is_active = 1 AND uf.fill_id IS NULL AND ph.fill_id IS NULL
     ORDER BY RAND() LIMIT :n`,
    { roomId, n }
  );
  if (rows.length < n) {
    // Si nos quedamos sin cartas nuevas, permitimos reutilizar descartadas (se reinicia el conjunto de usadas)
    // Limpieza de room_used_fill para la sala y reintento (esto permite reciclar todo el mazo)
    await query(`DELETE FROM room_used_fill WHERE room_id = :roomId`, { roomId });
    rows = await query(
      `SELECT cf.id, cf.text FROM cards_fill cf
       LEFT JOIN player_hand ph ON ph.fill_id = cf.id AND ph.room_id = :roomId
       WHERE cf.is_active = 1 AND ph.fill_id IS NULL
       ORDER BY RAND() LIMIT :n`,
      { roomId, n }
    );
  }
  return rows;
}

export async function getFillTexts(ids = []) {
  if (!ids.length) return [];
  const placeholders = ids.map((_, idx) => `:fid${idx}`).join(', ');
  const params = ids.reduce((acc, id, idx) => { acc[`fid${idx}`] = id; return acc; }, {});
  return query(
    `SELECT id, text FROM cards_fill WHERE id IN (${placeholders})`,
    params
  );
}
