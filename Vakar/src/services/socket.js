/** Creates an authenticated Socket.IO connection and reports live message and conversation events. @param {object} handlers @returns {object} */
import { io } from 'socket.io-client';
import { getToken } from './apiClient';

export function connectChatSocket({ onMessage, onConversation, onStatus } = {}) {
  const url = import.meta.env.VITE_SOCKET_URL || undefined;
  const socket = io(url, { auth: { token: getToken() } });
  socket.on('connect', () => onStatus?.('online'));
  socket.on('disconnect', () => onStatus?.('offline'));
  socket.on('connect_error', () => onStatus?.('error'));
  socket.on('message:new', onMessage || (() => {}));
  socket.on('conversation:updated', onConversation || (() => {}));
  return { join: (id) => socket.emit('conversation:join', id), close: () => socket.disconnect() };
}
