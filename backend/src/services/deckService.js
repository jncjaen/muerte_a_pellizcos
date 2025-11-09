// Deck-related helpers (draw hands, replenish, etc.)
// For MVP we draw random fills each time (no per-user persistent hand yet).
// Later we can store hands per player.

import { randomFills, randomPrompt } from '../repositories/cardsRepo.js';

export async function drawPrompt(cardsPerHand) {
  const prompt = await randomPrompt(cardsPerHand);
  if (!prompt) {
    const e = new Error('No valid prompt available');
    e.status = 409;
    throw e;
  }
  return prompt;
}

export async function drawFills(n) {
  const fills = await randomFills(n);
  return fills;
}
