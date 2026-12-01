/** Creates an authenticated Socket.IO connection and reports live message and conversation events. @param {object} handlers @returns {object} */
import { io } from 'socket.io-client';
import { getToken } from './apiClient';

export function connectChatSocket({ onMessage, onMessageUpdated, onMessageDeleted, onConversation, onConversationDeleted, onStatus } = {}) {
  const url = import.meta.env.VITE_SOCKET_URL || undefined;
  const socket = io(url, { auth: { token: getToken() } });
  socket.on('connect', () => onStatus?.('online'));
  socket.on('disconnect', () => onStatus?.('offline'));
  socket.on('connect_error', () => onStatus?.('error'));
  socket.on('message:new', onMessage || (() => {}));
  socket.on('message:updated', onMessageUpdated || (() => {}));
  socket.on('message:deleted', onMessageDeleted || (() => {}));
  socket.on('conversation:updated', onConversation || (() => {}));
  socket.on('conversation:deleted', onConversationDeleted || (() => {}));
  return { join: (id) => socket.emit('conversation:join', id), close: () => socket.disconnect() };
}
