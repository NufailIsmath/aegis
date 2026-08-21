import { io, type Socket } from 'socket.io-client';

const REALTIME_URL = process.env['NEXT_PUBLIC_REALTIME_URL'] ?? 'http://localhost:3007';

let socket: Socket | null = null;

/** One shared socket per browser tab, authenticated with the current JWT -
 * realtime.gateway.ts verifies this on connect (see apps/realtime). */
export function getSocket(token: string): Socket {
  if (socket && socket.connected) return socket;
  socket = io(REALTIME_URL, { auth: { token }, transports: ['websocket'] });
  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}
