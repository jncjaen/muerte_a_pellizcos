// Business logic: rooms and players
import { insertRoom, getRoomByToken, addPlayer, getPlayers, getPlayer } from '../repositories/roomsRepo.js';
import { hashPassword, verifyPassword } from '../utils/crypto.js';

// Ensures a 6-digit numeric token
function generateRoomToken() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function nextSeat(roomId) {
  const players = await getPlayers(roomId);
  return players.length; // 0-based seat order
}

export async function createRoom({ nickname, pointsToWin, cardsPerHand, password }) {
  const token = generateRoomToken();
  const passwordHash = hashPassword(password);
  const roomId = await insertRoom({
    token,
    passwordHash,
    createdByNickname: nickname,
    pointsToWin,
    cardsPerHand
  });
  // Add host as first player
  await addPlayer({ roomId, nickname, seat: 0, isHost: true });

  return { roomId, token };
}

export async function joinRoom({ nickname, token, password }) {
  const room = await getRoomByToken(token);
  if (!room) {
    const e = new Error('Room not found');
    e.status = 404;
    throw e;
  }
  if (!verifyPassword(room.password_hash, password)) {
    const e = new Error('Invalid password');
    e.status = 401;
    throw e;
  }
  // If player already exists (rejoin), just return roomId
  const existing = await getPlayer(room.id, nickname);
  if (!existing) {
    const seat = await nextSeat(room.id);
    await addPlayer({ roomId: room.id, nickname, seat, isHost: false });
  }
  return { roomId: room.id };
}
