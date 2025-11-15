// Socket event handlers per room
import { query } from '../db/pool.js';
import { startRound, submitPlay, computeOptionsForJudging, pickWinner, progressToJudging, concludeRound, voidRound } from '../services/roundService.js';
import { config } from '../config.js';
import { getHand } from '../repositories/handsRepo.js';
import { listSubmissions, getRoundById } from '../repositories/roundsRepo.js';
import { getPlayers, removePlayer, countPlayers, endRoom, updateRoomActivity } from '../repositories/roomsRepo.js';

export class RoomHub {
  constructor(io) {
    this.io = io;
    this._submissionTimers = new Map(); // roundId -> timeout
    this._judgingTimers = new Map(); // roundId -> timeout
    // Periodic cleanup for stale rooms (>24h inactivity & empty)
    setInterval(async () => {
      try {
        const stale = await query(`SELECT id FROM rooms WHERE is_active = 1 AND (last_activity IS NULL OR last_activity < (NOW() - INTERVAL 1 DAY))`);
        for (const r of stale) {
          const playerCount = await countPlayers(r.id);
          if (playerCount === 0) {
            await endRoom(r.id);
            this.io.to(`room:${r.id}`).emit('game:end', { winner: null, reason: 'inactive-timeout' });
          }
        }
      } catch (e) {
        // Silent
      }
    }, 60 * 60 * 1000); // hourly
  }

  registerSocket(socket) {
    socket.on('identity', ({ nickname, spectator = false }) => {
      socket.data.nickname = nickname;
      socket.data.spectator = !!spectator;
      socket.emit('identity:ack', { ok: true, nickname, spectator: socket.data.spectator });
    });

    socket.on('room:join', async ({ roomId }) => {
      if (!socket.data.nickname) return socket.emit('error', 'Missing identity');
      socket.join(`room:${roomId}`);
      const state = await this._composeRoomState(roomId);
      // Broadcast updated state
      this.io.to(`room:${roomId}`).emit('room:state', state);
      // Send private hand only if player
      if (!socket.data.spectator) {
        const hand = await getHand(roomId, socket.data.nickname);
        socket.emit('hand:state', { cards: hand });
      }
      // If there is an active round in judging, send options to any joining participant (players & spectators)
      const activeRound = await query(`SELECT id FROM rounds WHERE room_id = :roomId AND state = 'judging' ORDER BY round_no DESC LIMIT 1`, { roomId });
      if (activeRound[0]) {
        const roundRow = await getRoundById(activeRound[0].id);
        if (roundRow) {
          const options = await computeOptionsForJudging(roundRow.id);
          socket.emit('judging:options', { roomId, roundId: roundRow.id, options });
        }
      }
      // Rehydrate player's submission if already submitted in current submitting or judging/revealed round
      const currentRoundRow = await query(`SELECT id, state FROM rounds WHERE room_id = :roomId ORDER BY round_no DESC LIMIT 1`, { roomId });
    if (currentRoundRow[0] && !socket.data.spectator) {
        const rid = currentRoundRow[0].id;
        const submissionRows = await query(`SELECT id, chosen_fill_ids FROM submissions WHERE round_id = :rid AND player_nickname = :nick`, { rid, nick: socket.data.nickname });
        if (submissionRows[0]) {
          socket.emit('submission:rehydrate', { roundId: rid, submissionId: submissionRows[0].id, chosenFillIds: JSON.parse(submissionRows[0].chosen_fill_ids) });
        }
        // If round already revealed, emit winner reveal
        if (currentRoundRow[0].state === 'revealed' || currentRoundRow[0].state === 'ended') {
          const winRows = await query(`SELECT winner_nickname, submission_id FROM round_winner WHERE round_id = :rid`, { rid });
          if (winRows[0]) {
            const options = await computeOptionsForJudging(rid);
            const winnerOption = options.find(o => o.submissionId === winRows[0].submission_id) || null;
            socket.emit('judging:result', { roundId: rid, submissionId: winRows[0].submission_id, winnerNickname: winRows[0].winner_nickname, texts: winnerOption?.texts || [] });
          }
        }
      }
      await updateRoomActivity(roomId);
    });

    socket.on('room:leave', async ({ roomId }) => {
      try {
        if (!socket.data.nickname) return socket.emit('error', 'Missing identity');
        await removePlayer(roomId, socket.data.nickname);
        socket.leave(`room:${roomId}`);
        const remaining = await countPlayers(roomId);
        if (remaining === 0) {
          // Keep room active to allow host rejoin; just broadcast updated empty state
          const state = await this._composeRoomState(roomId);
          this.io.to(`room:${roomId}`).emit('room:state', state);
          this.io.to(`room:${roomId}`).emit('room:empty', { roomId });
        } else {
          const state = await this._composeRoomState(roomId);
          this.io.to(`room:${roomId}`).emit('room:state', state);
        }
      } catch (e) {
        socket.emit('error', e.message);
      }
    });

    socket.on('room:end', async ({ roomId }) => {
      try {
        if (!socket.data.nickname) return socket.emit('error', 'Missing identity');
        // Only host can end
        const hostRows = await query(`SELECT is_host FROM room_players WHERE room_id = :roomId AND nickname = :nick`, { roomId, nick: socket.data.nickname });
        if (!hostRows[0] || hostRows[0].is_host === 0) return socket.emit('error', 'Only host can end');
        await endRoom(roomId);
        this.io.to(`room:${roomId}`).emit('game:end', { winner: null, reason: 'manual-end' });
        const state = await this._composeRoomState(roomId);
        this.io.to(`room:${roomId}`).emit('room:state', state);
      } catch (e) {
        socket.emit('error', e.message);
      }
    });

    socket.on('round:start', async ({ roomId }) => {
      try {
        const [room] = await query(`SELECT * FROM rooms WHERE id = :roomId`, { roomId });
        if (!room) return socket.emit('error', 'Room not found');
        if (room.is_active === 0) return socket.emit('error', 'Game already ended');
        // Enforce minimum 3 players to start a round
        const playerCount = await countPlayers(roomId);
        if (playerCount < 3) {
          return socket.emit('error', 'Se requieren al menos 3 jugadores para iniciar la ronda');
        }
        // Evitar nueva ronda si última no terminó
        const last = await query(`SELECT id, state FROM rounds WHERE room_id = :roomId ORDER BY round_no DESC LIMIT 1`, { roomId });
        if (last[0] && !['revealed','ended'].includes(last[0].state)) {
          return socket.emit('error', 'Previous round still in progress');
        }
        const round = await startRound(room, room);
        this.io.to(`room:${roomId}`).emit('round:created', round);
        // Emitir manos privadas a cada jugador
        const players = await getPlayers(roomId);
        for (const p of players) {
          const hand = await getHand(roomId, p.nickname);
          [...this.io.sockets.sockets.values()].forEach(s => {
            if (s.data.nickname === p.nickname) {
              s.emit('hand:state', { cards: hand });
            }
          });
        }
        this._emitRoundState(roomId, round.roundId);
        // Programar deadline de envío
        const submitDeadline = Date.now() + config.submissionTimeoutMs;
        this.io.to(`room:${roomId}`).emit('round:deadline', { roundId: round.roundId, phase: 'submitting', deadline: submitDeadline });
        const submissionTimer = setTimeout(async () => {
          try {
            const r = await getRoundById(round.roundId);
            if (!r || r.state !== 'submitting') return; // ya avanzó
            const subs = await listSubmissions(round.roundId);
            if (subs.length === 0) {
              await voidRound(round.roundId);
              this.io.to(`room:${roomId}`).emit('round:void', { roundId: round.roundId, reason: 'no-submissions' });
              this._emitRoundState(roomId, round.roundId);
            } else {
              await progressToJudging(round.roundId);
              const options = await computeOptionsForJudging(round.roundId);
              // Emitir opciones a todos los participantes de la sala (jugadores y espectadores)
              this.io.to(`room:${roomId}`).emit('judging:options', { roomId, roundId: round.roundId, options });
              this._emitRoundState(roomId, round.roundId);
              // Deadline de juicio
              const judgeDeadline = Date.now() + config.judgingTimeoutMs;
              this.io.to(`room:${roomId}`).emit('round:deadline', { roundId: round.roundId, phase: 'judging', deadline: judgeDeadline });
              const judgingTimer = setTimeout(async () => {
                try {
                  const r2 = await getRoundById(round.roundId);
                  if (!r2 || r2.state !== 'judging') return;
                  await voidRound(round.roundId);
                  this.io.to(`room:${roomId}`).emit('round:void', { roundId: round.roundId, reason: 'judging-timeout' });
                  this._emitRoundState(roomId, round.roundId);
                } catch {}
              }, config.judgingTimeoutMs);
              this._judgingTimers.set(round.roundId, judgingTimer);
            }
          } catch {}
        }, config.submissionTimeoutMs);
        this._submissionTimers.set(round.roundId, submissionTimer);
  await updateRoomActivity(roomId);
      } catch (e) {
        socket.emit('error', e.message);
      }
    });

    socket.on('submission:send', async ({ roomId, roundId, chosenFillIds, promptBlanks }) => {
      try {
        if (!socket.data.nickname) return socket.emit('error', 'Missing identity');
        const round = await getRoundById(roundId);
        if (!round) return socket.emit('error', 'Round not found');
        if (round.room_id !== roomId) return socket.emit('error', 'Round/room mismatch');
        if (round.leader_nickname === socket.data.nickname) {
          return socket.emit('error', 'Leader cannot submit');
        }
        if (round.state !== 'submitting') {
          return socket.emit('error', 'Round not accepting submissions');
        }
        if (socket.data.spectator) return socket.emit('error', 'Spectator cannot submit');
        const submissionId = await submitPlay({
          roundId,
          playerNickname: socket.data.nickname,
          chosenFillIds,
          promptBlanks
        });
  // Emit confirmation to submitting player with chosen texts
  socket.emit('submission:confirm', { roundId, submissionId, chosenFillIds });
        this.io.to(`room:${roomId}`).emit('submission:received', {
          roundId,
          submissionId,
          countIncrement: 1
        });
        // Emitir mano actualizada al jugador
        const updatedHand = await getHand(roomId, socket.data.nickname);
        socket.emit('hand:state', { cards: updatedHand });
        this._emitRoundState(roomId, roundId);
  await updateRoomActivity(roomId);
        // Auto transition to judging if all (except leader) submitted
        const roundAfter = await getRoundById(roundId);
        if (roundAfter.state === 'submitting') {
          const subs = await listSubmissions(roundId);
          const players = await getPlayers(roomId);
          const expected = players.filter(p => p.nickname !== roundAfter.leader_nickname).length;
          if (subs.length >= expected && expected > 0) {
            await progressToJudging(roundId);
            const options = await computeOptionsForJudging(roundId);
            this.io.to(`room:${roomId}`).emit('judging:options', { roomId, roundId, options });
            this._emitRoundState(roomId, roundId);
            // Cancelar timer de envío y programar timer de juicio
            const st = this._submissionTimers.get(roundId);
            if (st) { clearTimeout(st); this._submissionTimers.delete(roundId); }
            const judgeDeadline = Date.now() + config.judgingTimeoutMs;
            this.io.to(`room:${roomId}`).emit('round:deadline', { roundId, phase: 'judging', deadline: judgeDeadline });
            const judgingTimer = setTimeout(async () => {
              try {
                const r2 = await getRoundById(roundId);
                if (!r2 || r2.state !== 'judging') return;
                await voidRound(roundId);
                this.io.to(`room:${roomId}`).emit('round:void', { roundId, reason: 'judging-timeout' });
                this._emitRoundState(roomId, roundId);
              } catch {}
            }, config.judgingTimeoutMs);
            this._judgingTimers.set(roundId, judgingTimer);
          }
        }
      } catch (e) {
        socket.emit('error', e.message);
      }
    });

    // Leader picks winner -> server reveals winner and updates score
    socket.on('judging:begin', async ({ roomId, roundId }) => {
      try {
        const round = await getRoundById(roundId);
        if (!round) return socket.emit('error', 'Round not found');
        if (round.leader_nickname !== socket.data.nickname) {
          return socket.emit('error', 'Only leader can begin judging');
        }
        await progressToJudging(roundId);
        const options = await computeOptionsForJudging(roundId);
        // Todos los jugadores y espectadores reciben opciones de juicio
        this.io.to(`room:${roomId}`).emit('judging:options', { roomId, roundId, options });
        this._emitRoundState(roomId, roundId);
         await updateRoomActivity(roomId);
      } catch (e) {
        socket.emit('error', e.message);
      }
    });

    socket.on('judging:pick', async ({ roomId, roundId, submissionId }) => {
      try {
        if (socket.data.spectator) return socket.emit('error', 'Spectator cannot judge');
        const round = await getRoundById(roundId);
        if (!round) return socket.emit('error', 'Round not found');
        if (round.leader_nickname !== socket.data.nickname) return socket.emit('error', 'Only leader can judge');
        const result = await pickWinner({ roomId, roundId, winnerNickname: null, submissionId });
        const conclude = await concludeRound({ roomId, roundId });
        const options = await computeOptionsForJudging(roundId);
        const winnerOption = options.find(o => o.submissionId === submissionId) || null;
        this.io.to(`room:${roomId}`).emit('judging:result', {
          roundId,
          submissionId,
          winnerNickname: result.winnerNickname,
          texts: winnerOption?.texts || []
        });
        this._emitRoundState(roomId, roundId);
        const state = await this._composeRoomState(roomId);
        this.io.to(`room:${roomId}`).emit('room:state', state);
        if (conclude.gameEnded) {
          this.io.to(`room:${roomId}`).emit('game:end', { winner: conclude.finalWinner });
        }
        // Limpiar timer de juicio si existe
        const jt = this._judgingTimers.get(roundId);
        if (jt) { clearTimeout(jt); this._judgingTimers.delete(roundId); }
        await updateRoomActivity(roomId);
      } catch (e) {
        socket.emit('error', e.message);
      }
    });

    socket.on('round:next', async ({ roomId }) => {
      try {
        const [room] = await query(`SELECT * FROM rooms WHERE id = :roomId`, { roomId });
        if (!room) return socket.emit('error', 'Room not found');
        if (room.is_active === 0) return socket.emit('error', 'Game already ended');
        const last = await query(`SELECT id, state FROM rounds WHERE room_id = :roomId ORDER BY round_no DESC LIMIT 1`, { roomId });
        if (!last[0]) return socket.emit('error', 'No round yet');
        if (last[0].state !== 'revealed') return socket.emit('error', 'Round not ready for next');
        const newRound = await startRound(room, room);
        this.io.to(`room:${roomId}`).emit('round:created', newRound);
        const players = await getPlayers(roomId);
        for (const p of players) {
          const handP = await getHand(roomId, p.nickname);
          [...this.io.sockets.sockets.values()].forEach(s => {
            if (s.data.nickname === p.nickname) {
              s.emit('hand:state', { cards: handP });
            }
          });
        }
        this._emitRoundState(roomId, newRound.roundId);
        await updateRoomActivity(roomId);
      } catch (e) {
        socket.emit('error', e.message);
      }
    });

    socket.on('hand:request', async ({ roomId }) => {
      try {
        if (!socket.data.nickname) return socket.emit('error', 'Missing identity');
        const hand = await getHand(roomId, socket.data.nickname);
        socket.emit('hand:state', { cards: hand });
      } catch (e) {
        socket.emit('error', e.message);
      }
    });
  }

  async _composeRoomState(roomId) {
    const [room] = await query(
      `SELECT id, token, points_to_win, cards_per_hand FROM rooms WHERE id = :roomId`,
      { roomId }
    );
    const players = await query(
      `SELECT nickname, seat, score, is_host FROM room_players WHERE room_id = :roomId ORDER BY seat ASC`,
      { roomId }
    );
    return { room, players };
  }

  async _emitRoundState(roomId, roundId) {
    const round = await getRoundById(roundId);
    if (!round) return;
    const submissions = await listSubmissions(roundId);
    const promptRow = await query(`SELECT id, text, blanks FROM cards_prompt WHERE id = :pid`, { pid: round.prompt_id });
    const players = await getPlayers(roomId);
    const expectedSubmissions = players.filter(p => p.nickname !== round.leader_nickname).length;
    this.io.to(`room:${roomId}`).emit('round:state', {
      roundId,
      roundNo: round.round_no,
      leaderNickname: round.leader_nickname,
      prompt: promptRow[0] ? { id: promptRow[0].id, text: promptRow[0].text, blanks: promptRow[0].blanks } : null,
      state: round.state,
      submissionsCount: submissions.length,
      expectedSubmissions
    });
  }
}
