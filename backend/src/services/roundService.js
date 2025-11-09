// Round lifecycle and state transitions
import { getPlayers, updateScore, getRoomById } from '../repositories/roomsRepo.js';
import {
  createRound,
  getLastRound,
  getRoundById,
  getSubmissionById,
  insertSubmission,
  listSubmissions,
  setWinner,
  setRoundState
} from '../repositories/roundsRepo.js';
import { getFillsByIds, getPromptById } from '../repositories/cardsRepo.js';
import { drawPrompt } from './deckService.js';
import { randomAvailableFills } from '../repositories/cardsRepo.js';
import { getHand, addCardsToHand, removeCardsFromHand, markUsed, countHand } from '../repositories/handsRepo.js';
import { query } from '../db/pool.js';

const DEFAULT_BLANKS = 1;

function normalizeCardsPerHand(roomRules) {
  return roomRules?.cardsPerHand ?? roomRules?.cards_per_hand ?? 1;
}

function parseChosenIds(raw) {
  if (Array.isArray(raw)) {
    return raw.map(Number).filter(Number.isFinite);
  }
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

export async function startRound(room, roomRules = room) {
  if (!room) {
    const error = new Error('Room not found');
    error.status = 404;
    throw error;
  }
  const roomId = room.id ?? room.roomId;
  const last = await getLastRound(roomId);
  const roundNo = last ? last.round_no + 1 : 1;

  const players = await getPlayers(roomId);
  if (!players.length) {
    const e = new Error('No players in room');
    e.status = 409;
    throw e;
  }

  const leaderSeat = (roundNo - 1) % players.length;
  const leader = players.find(p => p.seat === leaderSeat) || players[0];

  const cardsPerHand = normalizeCardsPerHand(roomRules);
  const prompt = await drawPrompt(cardsPerHand);

  const roundId = await createRound({
    roomId,
    roundNo,
    leaderNickname: leader.nickname,
    promptId: prompt.id,
    state: 'submitting'
  });

  // Reparto inicial de manos si es primera ronda
  if (roundNo === 1) {
    const perHand = cardsPerHand;
    for (const p of players) {
      const fills = await randomAvailableFills(roomId, perHand);
      await addCardsToHand(roomId, p.nickname, fills.map(f => f.id));
      // No marcamos usados todavía, solo cuando se consuman
    }
  }
  return {
    roundId,
    roundNo,
    leaderNickname: leader.nickname,
    prompt: { id: prompt.id, text: prompt.text, blanks: prompt.blanks }
  };
}

export async function submitPlay({ roundId, playerNickname, chosenFillIds, promptBlanks }) {
  const normalizedIds = (chosenFillIds || []).map(Number);
  if (normalizedIds.some(id => !Number.isFinite(id))) {
    const e = new Error('Submission contains invalid card identifiers');
    e.status = 400;
    throw e;
  }

  let blanks = typeof promptBlanks === 'number' ? promptBlanks : null;
  if (blanks === null) {
    const round = await getRoundById(roundId);
    if (!round) {
      const e = new Error('Round not found');
      e.status = 404;
      throw e;
    }
    const prompt = await getPromptById(round.prompt_id);
    blanks = prompt?.blanks ?? DEFAULT_BLANKS;
  }

  if (normalizedIds.length !== blanks) {
    const e = new Error(`Submission must have exactly ${blanks} card(s)`);
    e.status = 400;
    throw e;
  }

  // Validar que cartas están en mano del jugador
  const round = await getRoundById(roundId);
  if (!round) { const e = new Error('Round not found'); e.status = 404; throw e; }
  // Verificar duplicado
  const existing = await listSubmissions(roundId);
  if (existing.some(s => s.player_nickname === playerNickname)) {
    const e = new Error('Player already submitted');
    e.status = 409;
    throw e;
  }
  const handCards = await getHand(round.room_id, playerNickname);
  const handIds = new Set(handCards.map(c => c.id));
  for (const id of normalizedIds) {
    if (!handIds.has(id)) { const e = new Error('Card not in hand'); e.status = 400; throw e; }
  }
  // Obtener tamaño objetivo de mano desde room
  const room = await getRoomById(round.room_id);
  const targetHandSize = room?.cards_per_hand || 0;
  // Insert submission
  const submissionId = await insertSubmission({ roundId, playerNickname, chosenFillIds: normalizedIds });
  // Consumir cartas y marcarlas como usadas
  await removeCardsFromHand(round.room_id, playerNickname, normalizedIds);
  await markUsed(round.room_id, roundId, normalizedIds);
  // Reponer cartas para mantener tamaño mano (sin reutilizar usadas)
  const handAfter = await getHand(round.room_id, playerNickname);
  const need = targetHandSize - handAfter.length;
  if (need > 0) {
    const newCards = await randomAvailableFills(round.room_id, need);
    await addCardsToHand(round.room_id, playerNickname, newCards.map(c => c.id));
  }
  return submissionId;
}

export async function computeOptionsForJudging(roundId) {
  const subs = await listSubmissions(roundId);
  if (!subs.length) return [];

  const normalized = subs.map(sub => ({
    submissionId: sub.id,
    fillIds: parseChosenIds(sub.chosen_fill_ids)
  }));
  const uniqueIds = [...new Set(normalized.flatMap(s => s.fillIds))];
  const fills = await getFillsByIds(uniqueIds);
  const fillMap = new Map(fills.map(f => [f.id, f.text]));

  return normalized.map(entry => ({
    submissionId: entry.submissionId,
    fillIds: entry.fillIds,
    texts: entry.fillIds.map(id => fillMap.get(id) || '')
  }));
}

export async function pickWinner({ roomId, roundId, winnerNickname, submissionId }) {
  let resolvedWinner = winnerNickname;
  if (!resolvedWinner) {
    const submission = await getSubmissionById(submissionId);
    if (!submission) {
      const e = new Error('Submission not found');
      e.status = 404;
      throw e;
    }
    resolvedWinner = submission.player_nickname;
  }

  await setWinner({ roundId, winnerNickname: resolvedWinner, submissionId });
  await updateScore(roomId, resolvedWinner, 1);
  return { winnerNickname: resolvedWinner };
}

export async function progressToJudging(roundId) {
  await setRoundState(roundId, 'judging');
}

export async function concludeRound({ roomId, roundId }) {
  await setRoundState(roundId, 'revealed');
  // Obtener puntos objetivo
  const [room] = await query(`SELECT points_to_win FROM rooms WHERE id = :roomId`, { roomId });
  if (!room) return { gameEnded: false };
  const players = await getPlayers(roomId);
  const winnerReached = players.find(p => p.score >= room.points_to_win);
  if (winnerReached) {
    await setRoundState(roundId, 'ended');
    await query(`UPDATE rooms SET is_active = 0 WHERE id = :roomId`, { roomId });
    return { gameEnded: true, finalWinner: winnerReached.nickname };
  }
  return { gameEnded: false };
}

export async function voidRound(roundId) {
  await setRoundState(roundId, 'void');
  return { voided: true };
}
