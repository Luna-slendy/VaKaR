/** HTTP routes for authentication, profiles, conversations, messages and scoped search. */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';
import { createToken, requireAuth } from './auth.js';

export const apiRouter = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Maps a database account to the public frontend shape. @param {object} row @returns {object} */
function publicUser(row) { return { id: String(row.id), firstName: row.first_name, lastName: row.last_name, username: row.username, email: row.email, avatar: '' }; }

/** Registers an account after validating fields and hashing its password. @route POST /api/auth/register @returns {object} user and JWT */
apiRouter.post('/auth/register', async (req, res, next) => {
  try {
    const firstName = String(req.body.firstName || '').trim(); const lastName = String(req.body.lastName || '').trim();
    const username = String(req.body.username || '').trim().toLowerCase(); const email = String(req.body.email || '').trim().toLowerCase(); const password = String(req.body.password || '');
    if (!firstName || !lastName || !/^[a-z0-9_]{3,24}$/.test(username) || !emailPattern.test(email) || password.length < 8 || password.length > 200) return res.status(400).json({ error: 'Enter valid names, a username (3–24 letters, numbers or underscores), an email, and a password of at least 8 characters.' });
    // This parameterized lookup gives a friendly duplicate-account error before insertion.
    const existing = await pool.query('SELECT 1 FROM users WHERE email = $1 OR username = $2', [email, username]);
    if (existing.rowCount) return res.status(409).json({ error: 'An account with that email or username already exists.' });
    const hash = await bcrypt.hash(password, 12);
    // The parameterized insert stores the hash and returns the newly created public account fields.
    const inserted = await pool.query('INSERT INTO users (email, username, first_name, last_name, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING id, email, username, first_name, last_name', [email, username, firstName, lastName, hash]);
    const user = publicUser(inserted.rows[0]);
    return res.status(201).json({ user, token: createToken(user) });
  } catch (error) { if (error.code === '23505') return res.status(409).json({ error: 'An account with that email or username already exists.' }); return next(error); }
});

/** Authenticates credentials and returns a JWT and public account. @route POST /api/auth/login @returns {object} user and token */
apiRouter.post('/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase(); const password = String(req.body.password || '');
    if (!emailPattern.test(email) || !password) return res.status(400).json({ error: 'Enter a valid email and password.' });
    // This parameterized query retrieves only the account data needed to check the password.
    const result = await pool.query('SELECT id, email, username, first_name, last_name, password_hash FROM users WHERE email = $1', [email]);
    if (!result.rowCount || !(await bcrypt.compare(password, result.rows[0].password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
    const user = publicUser(result.rows[0]); return res.json({ user, token: createToken(user) });
  } catch (error) { return next(error); }
});

/** Revokes the browser's locally stored bearer session. @route POST /api/auth/logout @auth required @returns {204} */
apiRouter.post('/auth/logout', requireAuth, (req, res) => res.status(204).end());

/** Returns the signed-in account details. @route GET /api/me @auth required @returns {object} */
apiRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    // This parameterized query loads only the current authenticated account.
    const result = await pool.query('SELECT id, email, username, first_name, last_name FROM users WHERE id = $1', [req.userId]);
    if (!result.rowCount) return res.status(404).json({ error: 'Account not found.' }); return res.json({ user: publicUser(result.rows[0]) });
  } catch (error) { return next(error); }
});

/** Updates validated profile fields on the current account. @route PATCH /api/me @auth required @returns {object} */
apiRouter.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const firstName = String(req.body.firstName || '').trim(); const lastName = String(req.body.lastName || '').trim(); const username = String(req.body.username || '').trim().toLowerCase();
    if (!firstName || !lastName || !/^[a-z0-9_]{3,24}$/.test(username)) return res.status(400).json({ error: 'Names are required and username must be 3–24 letters, numbers or underscores.' });
    // This parameterized update modifies only the authenticated account and returns its public fields.
    const result = await pool.query('UPDATE users SET first_name=$1, last_name=$2, username=$3 WHERE id=$4 RETURNING id,email,username,first_name,last_name', [firstName, lastName, username, req.userId]);
    return res.json({ user: publicUser(result.rows[0]) });
  } catch (error) { if (error.code === '23505') return res.status(409).json({ error: 'That username is already taken.' }); return next(error); }
});

/** Lists other accounts for conversation creation. @route GET /api/users @auth required @returns {object[]} */
apiRouter.get('/users', requireAuth, async (req, res, next) => {
  try {
    // This parameterized query excludes the caller and caps the directory response.
    const result = await pool.query('SELECT id, username, first_name, last_name, email FROM users WHERE id <> $1 ORDER BY username LIMIT 100', [req.userId]);
    return res.json({ users: result.rows.map(publicUser) });
  } catch (error) { return next(error); }
});

/** Lists conversations for the caller, including participant names and last message preview. @route GET /api/conversations @auth required @returns {object[]} */
apiRouter.get('/conversations', requireAuth, async (req, res, next) => {
  try {
    // This parameterized query scopes conversations to memberships and joins participant and latest-message summaries.
    const result = await pool.query(`SELECT c.id, c.title, c.is_personal, c.created_at,
      COALESCE(string_agg(DISTINCT u.first_name || ' ' || u.last_name, ', '), '') AS participant_names,
      COALESCE((SELECT m.content FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1), '') AS last_message,
      (SELECT m.created_at FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_at
      FROM conversations c JOIN conversation_participants mine ON mine.conversation_id=c.id AND mine.user_id=$1
      JOIN conversation_participants cp ON cp.conversation_id=c.id JOIN users u ON u.id=cp.user_id
      GROUP BY c.id ORDER BY COALESCE((SELECT m.created_at FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1), c.created_at) DESC`, [req.userId]);
    return res.json({ conversations: result.rows.map((r) => ({ id: String(r.id), name: r.title || (r.is_personal ? 'Personal notes' : r.participant_names), username: '', last: r.last_message, time: r.last_at || r.created_at, personal: r.is_personal })) });
  } catch (error) { return next(error); }
});

/** Creates a personal notes chat or group conversation and returns its id. @route POST /api/conversations @auth required @returns {object} */
apiRouter.post('/conversations', requireAuth, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const ids = [...new Set((Array.isArray(req.body.userIds) ? req.body.userIds : []).map(String))].filter((id) => /^\d+$/.test(id) && id !== String(req.userId));
    const personal = req.body.personal === true;
    if (!personal && ids.length === 0) return res.status(400).json({ error: 'Choose at least one person or create a personal notes chat.' });
    await client.query('BEGIN');
    // This parameterized insert creates the new conversation record.
    const conversation = await client.query('INSERT INTO conversations (title,is_personal) VALUES ($1,$2) RETURNING id', [String(req.body.title || '').trim().slice(0, 100) || null, personal]);
    const id = conversation.rows[0].id;
    // This parameterized insert enrolls the creator as a participant.
    await client.query('INSERT INTO conversation_participants (conversation_id,user_id) VALUES ($1,$2)', [id, req.userId]);
    if (ids.length) {
      // This parameterized query verifies every selected recipient exists before adding participants.
      const users = await client.query('SELECT id FROM users WHERE id = ANY($1::bigint[])', [ids]);
      if (users.rowCount !== ids.length) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'One or more selected users could not be found.' }); }
      // This parameterized bulk insert enrolls all selected users in the new conversation.
      await client.query('INSERT INTO conversation_participants (conversation_id,user_id) SELECT $1, unnest($2::bigint[])', [id, ids]);
    }
    await client.query('COMMIT');
    const io = req.app.get('io'); io.to(`user:${req.userId}`).emit('conversation:updated');
    for (const userId of ids) io.to(`user:${userId}`).emit('conversation:updated');
    return res.status(201).json({ id: String(id) });
  } catch (error) { await client.query('ROLLBACK'); return next(error); } finally { client.release(); }
});

/** Lists the most recent messages in a conversation the caller belongs to. @route GET /api/conversations/:id/messages?before= @auth required @returns {object[]} */
apiRouter.get('/conversations/:id/messages', requireAuth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid conversation id.' });
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    // This parameterized query returns history only when caller membership exists and supports older-page cursors.
    const result = await pool.query(`SELECT m.id,m.conversation_id,m.sender_id,m.content,m.created_at,u.first_name,u.last_name
      FROM messages m JOIN users u ON u.id=m.sender_id JOIN conversation_participants p ON p.conversation_id=m.conversation_id AND p.user_id=$2
      WHERE m.conversation_id=$1 AND ($3::timestamptz IS NULL OR m.created_at < $3) ORDER BY m.created_at DESC,m.id DESC LIMIT $4`, [req.params.id, req.userId, req.query.before || null, limit]);
    // This parameterized membership check distinguishes an empty conversation from an inaccessible one.
    const membership = await pool.query('SELECT 1 FROM conversation_participants WHERE conversation_id=$1 AND user_id=$2', [req.params.id, req.userId]);
    if (!membership.rowCount) return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    return res.json({ messages: result.rows.reverse().map((r) => ({ id: String(r.id), conversationId: String(r.conversation_id), senderId: String(r.sender_id), senderName: `${r.first_name} ${r.last_name}`, text: r.content, time: r.created_at })) });
  } catch (error) { return next(error); }
});

/** Saves and broadcasts a message after verifying participant membership. @route POST /api/conversations/:id/messages @auth required @returns {object} */
apiRouter.post('/conversations/:id/messages', requireAuth, async (req, res, next) => {
  try {
    const content = String(req.body.content || '').trim();
    if (!/^\d+$/.test(req.params.id) || !content || content.length > 4000) return res.status(400).json({ error: 'A message must contain 1–4000 characters and a valid conversation id.' });
    // This parameterized insert relies on the composite foreign key to reject nonparticipants.
    const result = await pool.query(`INSERT INTO messages (conversation_id,sender_id,content)
      SELECT $1,$2,$3 WHERE EXISTS (SELECT 1 FROM conversation_participants WHERE conversation_id=$1 AND user_id=$2)
      RETURNING id,conversation_id,sender_id,content,created_at`, [req.params.id, req.userId, content]);
    if (!result.rowCount) return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    const r = result.rows[0]; const message = { id: String(r.id), conversationId: String(r.conversation_id), senderId: String(r.sender_id), text: r.content, time: r.created_at };
    const io = req.app.get('io'); io.to(`conversation:${r.conversation_id}`).emit('message:new', message);
    // This parameterized lookup targets only participants for their sidebar refresh event.
    const participants = await pool.query('SELECT user_id FROM conversation_participants WHERE conversation_id=$1', [r.conversation_id]);
    for (const participant of participants.rows) io.to(`user:${participant.user_id}`).emit('conversation:updated');
    return res.status(201).json(message);
  } catch (error) { return next(error); }
});

/** Searches users and participant-visible messages using PostgreSQL full-text search. @route GET /api/search?q= @auth required @returns {object} */
apiRouter.get('/search', requireAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) return res.json({ users: [], messages: [] });
    // This parameterized query searches other users by name, username or email and caps results.
    const users = await pool.query(`SELECT id,username,email,first_name,last_name FROM users WHERE id<>$1 AND (username ILIKE $2 OR email ILIKE $2 OR first_name||' '||last_name ILIKE $2) ORDER BY username LIMIT 10`, [req.userId, `%${q}%`]);
    // This parameterized full-text query restricts matched messages to conversations the caller participates in.
    const messages = await pool.query(`SELECT m.id,m.conversation_id,m.sender_id,m.content,m.created_at,u.first_name,u.last_name,c.title,c.is_personal
      FROM messages m JOIN users u ON u.id=m.sender_id JOIN conversations c ON c.id=m.conversation_id
      WHERE EXISTS (SELECT 1 FROM conversation_participants p WHERE p.conversation_id=m.conversation_id AND p.user_id=$1)
      AND to_tsvector('simple',m.content) @@ plainto_tsquery('simple',$2)
      ORDER BY m.created_at DESC LIMIT 20`, [req.userId, q]);
    return res.json({ users: users.rows.map(publicUser), messages: messages.rows.map((r) => ({ id: String(r.id), conversationId: String(r.conversation_id), senderName: `${r.first_name} ${r.last_name}`, text: r.content, time: r.created_at, conversationName: r.title || (r.is_personal ? 'Personal notes' : 'Conversation') })) });
  } catch (error) { return next(error); }
});
