// Socket.IO bootstrap and CORS
import { Server } from 'socket.io';
import { config } from '../config.js';
import { RoomHub } from './roomHub.js';

/** Create and attach a Socket.IO server to an HTTP server */
export function createIO(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: config.corsOrigin }
  });

  const hub = new RoomHub(io);
  io.on('connection', (socket) => {
    hub.registerSocket(socket);
  });

  return io;
}
