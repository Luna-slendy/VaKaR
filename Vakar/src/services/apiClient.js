/** Shared authenticated HTTP client and auth API methods for the React app. */
const TOKEN_KEY = 'vakar-access-token';
const API_ROOT = import.meta.env.VITE_API_URL || '';

/** Reads the current access token from browser storage. @returns {string|null} */
export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

/** Saves a newly issued access token for API and websocket authentication. @param {string} token @returns {void} */
export function saveToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

/** Removes the current browser access token. @returns {void} */
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

/** Sends a JSON API request and turns server errors into readable messages. @param {string} path @param {object} options @returns {Promise<any>} */
export async function apiRequest(path, options = {}) {
  const token = getToken();
  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  const response = await fetch(`${API_ROOT}/api${path}`, {
    ...options,
    headers: {
      ...(options.body && !isFormData
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });

  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status}).`);
  }

  return data;
}

/** Registers a user account through the API. */
export async function registerAccount(details) {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(details)
  });
}

/** Authenticates a user through the API. */
export async function loginAccount(credentials) {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials)
  });
}

/** Downloads a protected image message as a browser Blob. */
export async function fetchMessageImage(messageId) {
  const response = await fetch(
    `${API_ROOT}/api/messages/${messageId}/image`,
    {
      headers: {
        Authorization: `Bearer ${getToken()}`
      }
    }
  );

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Could not load this image.');
  }

  return response.blob();
}

/** Uploads the authenticated user's profile picture. */
export async function uploadAvatar(file) {
  const form = new FormData();
  form.append('avatar', file);

  return apiRequest('/me/avatar', {
    method: 'POST',
    body: form
  });
}

/** Fetches an authenticated user's avatar as a Blob URL without using cached image data. */
export async function fetchUserAvatar(userId) {
  const token = getToken();

  if (!token || !userId) return null;

  const response = await fetch(
    `${API_ROOT}/api/users/${encodeURIComponent(userId)}/avatar`,
    {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  if (response.status === 404) return null;

  if (!response.ok) {
    throw new Error(`Failed to load avatar (${response.status}).`);
  }

  const blob = await response.blob();

  return URL.createObjectURL(blob);
}
