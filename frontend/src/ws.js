import { io } from 'socket.io-client';

const FORCE_HTTPS = import.meta.env.VITE_FORCE_HTTPS === 'true';

function buildWsBase() {
  const custom = import.meta.env.VITE_WS_URL;
  if (custom && custom.trim()) {
    if (FORCE_HTTPS && custom.startsWith('http://')) {
      return 'https://' + custom.slice('http://'.length);
    }
    return custom;
  }
  const origin = window.location.origin;
  if (!FORCE_HTTPS) return origin;
  return origin.replace(/^http:/, 'https:');
}

const WS_BASE = buildWsBase();

export function createSocket({ nickname, roomId, spectator = false }) {
  let attempt = 0;
  const socket = io(WS_BASE, {
    autoConnect: false,
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
    randomizationFactor: 0.5
  });

  socket.on('reconnect_attempt', () => {
    attempt++;
  });

  socket.on('connect', () => {
    attempt = 0;
    socket.emit('identity', { nickname, spectator });
    socket.emit('room:join', { roomId: Number(roomId) });
  });

  return socket;
}

export function attachGameListeners(socket, handlers = {}) {
  if (handlers.onRoomState) socket.on('room:state', handlers.onRoomState);
  if (handlers.onRoundCreated) socket.on('round:created', handlers.onRoundCreated);
  if (handlers.onRoundState) socket.on('round:state', handlers.onRoundState);
  if (handlers.onHandState) socket.on('hand:state', handlers.onHandState);
  if (handlers.onJudgingOptions) socket.on('judging:options', handlers.onJudgingOptions);
  if (handlers.onJudgingResult) socket.on('judging:result', handlers.onJudgingResult);
  if (handlers.onGameEnd) socket.on('game:end', handlers.onGameEnd);
  if (handlers.onRoundDeadline) socket.on('round:deadline', handlers.onRoundDeadline);
  if (handlers.onRoundVoid) socket.on('round:void', handlers.onRoundVoid);
  return () => {
    socket.off('room:state');
    socket.off('round:created');
    socket.off('round:state');
    socket.off('hand:state');
    socket.off('judging:options');
    socket.off('judging:result');
    socket.off('game:end');
    socket.off('round:deadline');
    socket.off('round:void');
  };
}
