/** Conversation, message and search API methods used by the chat screen. */
import { apiRequest } from './apiClient';

/** Fetches the signed-in user's conversations. @returns {Promise<object[]>} */
export async function getConversations() { return (await apiRequest('/conversations')).conversations; }
/** Fetches paginated message history from a conversation. @param {string} conversationId @param {object} options @returns {Promise<object[]>} */
export async function getMessages(conversationId, options = {}) { const params = new URLSearchParams({ limit: String(options.limit || 50) }); if (options.before) params.set('before', options.before); if (options.around) params.set('around', options.around); return (await apiRequest(`/conversations/${conversationId}/messages?${params}`)).messages; }
/** Sends a message to the selected conversation. @param {string} conversationId @param {string} text @returns {Promise<object>} */
export async function sendMessage(conversationId, text) { return apiRequest(`/conversations/${conversationId}/messages`, { method: 'POST', body: JSON.stringify({ content: text }) }); }
/** Updates text on a message authored by the current account. @param {string} messageId @param {string} text @returns {Promise<object>} */
export async function editMessage(messageId, text) { return apiRequest(`/messages/${messageId}`, { method: 'PATCH', body: JSON.stringify({ content: text }) }); }
/** Deletes a message authored by the current account. @param {string} messageId @returns {Promise<void>} */
export async function deleteMessage(messageId) { return apiRequest(`/messages/${messageId}`, { method: 'DELETE' }); }
/** Permanently deletes a conversation and all of its messages for every participant. @param {string} conversationId @returns {Promise<void>} */
export async function deleteConversation(conversationId) { return apiRequest(`/conversations/${conversationId}`, { method: 'DELETE' }); }
/** Uploads a photo and optional caption as one participant-authorized message. @param {string} conversationId @param {File} file @returns {Promise<object>} */
export async function sendImage(conversationId, file, caption = '') { const form = new FormData(); form.append('image', file); if (caption.trim()) form.append('caption', caption.trim()); return apiRequest(`/conversations/${conversationId}/images`, { method: 'POST', body: form }); }
/** Creates a notes or group conversation. @param {object} details @returns {Promise<object>} */
export async function createConversation(details) { return apiRequest('/conversations', { method: 'POST', body: JSON.stringify(details) }); }
/** Loads account candidates for a new conversation. @returns {Promise<object[]>} */
export async function getUsers() { return (await apiRequest('/users')).users; }
/** Searches visible messages and other users. @param {string} query @returns {Promise<object>} */
export async function searchChat(query, conversationId) { const params = new URLSearchParams({ q: query }); if (conversationId) params.set('conversationId', conversationId); return apiRequest(`/search?${params}`); }
