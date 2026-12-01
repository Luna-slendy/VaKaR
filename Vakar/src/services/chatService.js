/** Conversation, message and search API methods used by the chat screen. */
import { apiRequest } from './apiClient';

/** Fetches the signed-in user's conversations. @returns {Promise<object[]>} */
export async function getConversations() { return (await apiRequest('/conversations')).conversations; }
/** Fetches paginated message history from a conversation. @param {string} conversationId @param {object} options @returns {Promise<object[]>} */
export async function getMessages(conversationId, options = {}) { const params = new URLSearchParams({ limit: String(options.limit || 50) }); if (options.before) params.set('before', options.before); return (await apiRequest(`/conversations/${conversationId}/messages?${params}`)).messages; }
/** Sends a message to the selected conversation. @param {string} conversationId @param {string} text @returns {Promise<object>} */
export async function sendMessage(conversationId, text) { return apiRequest(`/conversations/${conversationId}/messages`, { method: 'POST', body: JSON.stringify({ content: text }) }); }
/** Creates a notes or group conversation. @param {object} details @returns {Promise<object>} */
export async function createConversation(details) { return apiRequest('/conversations', { method: 'POST', body: JSON.stringify(details) }); }
/** Loads account candidates for a new conversation. @returns {Promise<object[]>} */
export async function getUsers() { return (await apiRequest('/users')).users; }
/** Searches visible messages and other users. @param {string} query @returns {Promise<object>} */
export async function searchChat(query) { return apiRequest(`/search?q=${encodeURIComponent(query)}`); }
