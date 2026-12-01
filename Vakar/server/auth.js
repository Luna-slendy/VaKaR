/** JWT creation and authentication middleware for the chat backend. */
import jwt from 'jsonwebtoken';

/** Returns the configured signing key or fails fast when the deployment is misconfigured. @returns {string} */
function secret() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required. Copy .env.example to .env and set a secret.');
  return process.env.JWT_SECRET;
}

/** Signs a user identity into a one week access token. @param {object} user @returns {string} */
export function createToken(user) { return jwt.sign({ sub: String(user.id) }, secret(), { expiresIn: '7d' }); }

/** Requires a valid Bearer JWT and attaches its user id to the request. @param {object} req @param {object} res @param {Function} next @returns {void} */
export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Please sign in to continue.' });
  try { req.userId = jwt.verify(token, secret()).sub; return next(); }
  catch { return res.status(401).json({ error: 'Your session is invalid or has expired. Please sign in again.' }); }
}
