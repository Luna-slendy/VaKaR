/** Shared authenticated HTTP client and auth API methods for the React app. */
const TOKEN_KEY = 'vakar-access-token';
const API_ROOT = import.meta.env.VITE_API_URL || '';

/** Reads the current access token from browser storage. @returns {string|null} */
export function getToken() { return localStorage.getItem(TOKEN_KEY); }
/** Saves a newly issued access token for API and websocket authentication. @param {string} token @returns {void} */
export function saveToken(token) { localStorage.setItem(TOKEN_KEY, token); }
/** Removes the current browser access token. @returns {void} */
export function clearToken() { localStorage.removeItem(TOKEN_KEY); }

/** Sends a JSON API request and turns server errors into readable messages. @param {string} path @param {object} options @returns {Promise<any>} */
export async function apiRequest(path, options = {}) {
  const token = getToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const response = await fetch(`${API_ROOT}/api${path}`, { ...options, headers: { ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

/** Registers a user account through the API. @param {object} details @returns {Promise<object>} */
export async function registerAccount(details) { return apiRequest('/auth/register', { method: 'POST', body: JSON.stringify(details) }); }
/** Authenticates a user through the API. @param {object} credentials @returns {Promise<object>} */
export async function loginAccount(credentials) { return apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }); }

/** Downloads a protected image message as a browser Blob. @param {string} messageId @returns {Promise<Blob>} */
export async function fetchMessageImage(messageId) {
  const response = await fetch(`${API_ROOT}/api/messages/${messageId}/image`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'Could not load this image.'); }
  return response.blob();
}
