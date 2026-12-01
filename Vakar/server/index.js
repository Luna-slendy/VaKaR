/** Express API and authenticated Socket.IO server entry point. */
import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { pool, initializeDatabase } from './db.js';
import { apiRouter } from './routes.js';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_ORIGIN || true } });
/** Adds configured cross-origin API headers for deployments that serve the frontend separately. @param {object} req @param {object} res @param {Function} next @returns {void} */
app.use((req, res, next) => {
  if (process.env.CLIENT_ORIGIN && req.headers.origin === process.env.CLIENT_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', process.env.CLIENT_ORIGIN);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  return next();
});
app.use(express.json({ limit: '32kb' }));
app.set('io', io);
app.use('/api', apiRouter);
/** Converts unexpected route failures into a stable JSON error response. @param {Error} err @param {object} req @param {object} res @param {Function} next @returns {void} */
app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Images must be 5 MB or smaller.' });
  if (err.name === 'MulterError') return res.status(400).json({ error: 'The image upload could not be processed.' });
  return res.status(500).json({ error: 'An unexpected server error occurred.' });
});
/** Validates the socket handshake token before allowing a live connection. @param {object} socket @param {Function} next @returns {void} */
io.use((socket, next) => {
  try { socket.userId = jwt.verify(socket.handshake.auth?.token || '', process.env.JWT_SECRET).sub; next(); }
  catch { next(new Error('Authentication required')); }
});
/** Places connected users in their private room and checks membership before chat room joins. @param {object} socket @returns {void} */
io.on('connection', (socket) => {
  socket.join(`user:${socket.userId}`);
  /** Joins a conversation room only after a parameterized membership check. @param {string} conversationId @returns {Promise<void>} */
  socket.on('conversation:join', async (conversationId) => {
    if (!/^\d+$/.test(String(conversationId))) return;
    const membership = await pool.query('SELECT 1 FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2', [conversationId, socket.userId]);
    if (membership.rowCount) socket.join(`conversation:${conversationId}`);
  });
});

/** Initializes database schema and starts the HTTP and websocket listener. @returns {Promise<void>} */
async function start() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required. Copy .env.example to .env and set a secret.');
  await initializeDatabase();
  const port = Number(process.env.PORT || 3001);
  server.listen(port, () => console.log(`Vakar API listening on http://localhost:${port}`));
}
start().catch((error) => { console.error('Could not start API:', error); process.exit(1); });
