// Data access for rounds and submissions
import { query } from '../db/pool.js';

export async function createRound({ roomId, roundNo, leaderNickname, promptId, state }) {
  const res = await query(
    `INSERT INTO rounds (room_id, round_no, leader_nickname, prompt_id, state)
     VALUES (:roomId, :roundNo, :leaderNickname, :promptId, :state)`,
    { roomId, roundNo, leaderNickname, promptId, state }
  );
  return res.insertId;
}

export async function setRoundState(roundId, state) {
  await query(`UPDATE rounds SET state = :state WHERE id = :roundId`, { roundId, state });
}

export async function getRoundById(roundId) {
  const rows = await query(
    `SELECT * FROM rounds WHERE id = :roundId`,
    { roundId }
  );
  return rows[0] || null;
}

export async function getLastRound(roomId) {
  const rows = await query(
    `SELECT * FROM rounds WHERE room_id = :roomId ORDER BY round_no DESC LIMIT 1`,
    { roomId }
  );
  return rows[0] || null;
}

export async function insertSubmission({ roundId, playerNickname, chosenFillIds }) {
  const res = await query(
    `INSERT INTO submissions (round_id, player_nickname, chosen_fill_ids)
     VALUES (:roundId, :playerNickname, :chosenFillIds)`,
    { roundId, playerNickname, chosenFillIds: JSON.stringify(chosenFillIds) }
  );
  return res.insertId;
}

export async function listSubmissions(roundId) {
  return query(
    `SELECT id, player_nickname, chosen_fill_ids FROM submissions WHERE round_id = :roundId`,
    { roundId }
  );
}

export async function getSubmissionById(submissionId) {
  const rows = await query(
    `SELECT id, round_id, player_nickname, chosen_fill_ids FROM submissions WHERE id = :submissionId`,
    { submissionId }
  );
  return rows[0] || null;
}

export async function setWinner({ roundId, winnerNickname, submissionId }) {
  await query(
    `INSERT INTO round_winner (round_id, winner_nickname, submission_id)
     VALUES (:roundId, :winnerNickname, :submissionId)
     ON DUPLICATE KEY UPDATE winner_nickname = VALUES(winner_nickname), submission_id = VALUES(submission_id)`,
    { roundId, winnerNickname, submissionId }
  );
}
