/** HTTP routes for authentication, profiles, conversations, messages and scoped search. */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { pool } from './db.js';
import { createToken, requireAuth } from './auth.js';

export const apiRouter = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Buffers a single bounded image in memory so validated bytes can be saved directly to PostgreSQL. */
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }
});

/** Maps a database account to the public frontend shape. @param {object} row @returns {object} */
function publicUser(row) {
  return {
    id: String(row.id),
    firstName: row.first_name,
    lastName: row.last_name,
    username: row.username,
    email: row.email,
    avatar: row.avatar_mime_type ? `/api/users/${row.id}/avatar` : ''
  };
}

/** Detects supported image formats from their file signatures instead of trusting the browser MIME type. @param {Buffer} data @returns {string|null} */
function detectImageMime(data) {
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (data[0] === 255 && data[1] === 216 && data[2] === 255) return 'image/jpeg';
  if (data.subarray(0, 6).toString('ascii').match(/^GIF8[79]a$/)) return 'image/gif';
  if (data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

/** Registers an account after validating fields and hashing its password. @route POST /api/auth/register @returns {object} user and JWT */
apiRouter.post('/auth/register', async (req, res, next) => {
  try {
    const firstName = String(req.body.firstName || '').trim();
    const lastName = String(req.body.lastName || '').trim();
    const username = String(req.body.username || '').trim().toLowerCase();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!firstName || !lastName || !/^[a-z0-9_]{3,24}$/.test(username) || !emailPattern.test(email) || password.length < 8 || password.length > 200) {
      return res.status(400).json({ error: 'Enter valid names, a username (3–24 letters, numbers or underscores), an email, and a password of at least 8 characters.' });
    }

    const existing = await pool.query(
      'SELECT 1 FROM users WHERE email = $1 OR username = $2',
      [email, username]
    );

    if (existing.rowCount) {
      return res.status(409).json({ error: 'An account with that email or username already exists.' });
    }

    const hash = await bcrypt.hash(password, 12);

    const inserted = await pool.query(
      'INSERT INTO users (email, username, first_name, last_name, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING id, email, username, first_name, last_name, avatar_mime_type',
      [email, username, firstName, lastName, hash]
    );

    const user = publicUser(inserted.rows[0]);
    return res.status(201).json({ user, token: createToken(user) });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'An account with that email or username already exists.' });
    }
    return next(error);
  }
});

/** Authenticates credentials and returns a JWT and public account. @route POST /api/auth/login @returns {object} user and token */
apiRouter.post('/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!emailPattern.test(email) || !password) {
      return res.status(400).json({ error: 'Enter a valid email and password.' });
    }

    const result = await pool.query(
      'SELECT id, email, username, first_name, last_name, password_hash, avatar_mime_type FROM users WHERE email = $1',
      [email]
    );

    if (!result.rowCount || !(await bcrypt.compare(password, result.rows[0].password_hash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const user = publicUser(result.rows[0]);
    return res.json({ user, token: createToken(user) });
  } catch (error) {
    return next(error);
  }
});

/** Revokes the browser's locally stored bearer session. @route POST /api/auth/logout @auth required @returns {204} */
apiRouter.post('/auth/logout', requireAuth, (req, res) => res.status(204).end());

/** Returns the signed-in account details. @route GET /api/me @auth required @returns {object} */
apiRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, email, username, first_name, last_name, avatar_mime_type FROM users WHERE id = $1',
      [req.userId]
    );

    if (!result.rowCount) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    return res.json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    return next(error);
  }
});

/** Updates validated profile fields on the current account. @route PATCH /api/me @auth required @returns {object} */
apiRouter.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const firstName = String(req.body.firstName || '').trim();
    const lastName = String(req.body.lastName || '').trim();
    const username = String(req.body.username || '').trim().toLowerCase();

    if (!firstName || !lastName || !/^[a-z0-9_]{3,24}$/.test(username)) {
      return res.status(400).json({ error: 'Names are required and username must be 3–24 letters, numbers or underscores.' });
    }

    const result = await pool.query(
      'UPDATE users SET first_name=$1, last_name=$2, username=$3 WHERE id=$4 RETURNING id,email,username,first_name,last_name,avatar_mime_type',
      [firstName, lastName, username, req.userId]
    );

    if (!result.rowCount) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    return res.json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'That username is already taken.' });
    }
    return next(error);
  }
});

/** Uploads or replaces the authenticated user's profile picture. @route POST /api/me/avatar @auth required */
apiRouter.post('/me/avatar', requireAuth, imageUpload.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded.' });
    }

    const mimeType = detectImageMime(req.file.buffer);

    if (!mimeType) {
      return res.status(400).json({ error: 'Use a valid JPEG, PNG, GIF or WebP image.' });
    }

    const result = await pool.query(
      `UPDATE users
       SET avatar_data = $1,
           avatar_mime_type = $2
       WHERE id = $3
       RETURNING id, email, username, first_name, last_name, avatar_mime_type`,
      [req.file.buffer, mimeType, req.userId]
    );

    if (!result.rowCount) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    return next(error);
  }
});

/** Streams a user's profile picture to an authenticated requester. @route GET /api/users/:id/avatar @auth required */
apiRouter.get('/users/:id/avatar', requireAuth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user id.' });
    }

    const result = await pool.query(
      `SELECT avatar_data, avatar_mime_type
       FROM users
       WHERE id = $1 AND avatar_data IS NOT NULL`,
      [req.params.id]
    );

    if (!result.rowCount) {
      return res.status(404).json({ error: 'Avatar not found.' });
    }

    res.setHeader('Content-Type', result.rows[0].avatar_mime_type);
    res.setHeader('Cache-Control', 'private, no-store');

    return res.send(result.rows[0].avatar_data);
  } catch (error) {
    return next(error);
  }
});

/** Lists other accounts for conversation creation. @route GET /api/users @auth required @returns {object[]} */
apiRouter.get('/users', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, username, first_name, last_name, email, avatar_mime_type FROM users WHERE id <> $1 ORDER BY username LIMIT 100',
      [req.userId]
    );

    return res.json({ users: result.rows.map(publicUser) });
  } catch (error) {
    return next(error);
  }
});

/** Lists conversations for the caller, including participant names, avatars and last message preview. @route GET /api/conversations @auth required @returns {object[]} */
apiRouter.get('/conversations', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(`SELECT
        c.id,
        c.title,
        c.is_personal,
        c.created_at,

        COALESCE(
          string_agg(DISTINCT u.first_name || ' ' || u.last_name, ', '),
          ''
        ) AS participant_names,

        COALESCE(
          jsonb_agg(
            DISTINCT jsonb_build_object(
              'id', u.id::text,
              'firstName', u.first_name,
              'lastName', u.last_name,
              'avatar',
                CASE
                  WHEN u.avatar_mime_type IS NOT NULL
                  THEN '/api/users/' || u.id || '/avatar'
                  ELSE ''
                END
            )
          ) FILTER (WHERE u.id IS NOT NULL),
          '[]'::jsonb
        ) AS participants,

        COALESCE(
          (
            SELECT CASE
              WHEN m.image_data IS NOT NULL AND m.content = ''
              THEN 'Photo'
              ELSE m.content
            END
            FROM messages m
            WHERE m.conversation_id = c.id
            ORDER BY m.created_at DESC, m.id DESC
            LIMIT 1
          ),
          ''
        ) AS last_message,

        (
          SELECT m.created_at
          FROM messages m
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC, m.id DESC
          LIMIT 1
        ) AS last_at

      FROM conversations c

      JOIN conversation_participants mine
        ON mine.conversation_id = c.id
        AND mine.user_id = $1

      JOIN conversation_participants cp
        ON cp.conversation_id = c.id

      JOIN users u
        ON u.id = cp.user_id

      GROUP BY c.id

      ORDER BY COALESCE(
        (
          SELECT m.created_at
          FROM messages m
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC, m.id DESC
          LIMIT 1
        ),
        c.created_at
      ) DESC`,
      [req.userId]
    );

    return res.json({
      conversations: result.rows.map((r) => ({
        id: String(r.id),
        name: r.title || (r.is_personal ? 'Personal notes' : r.participant_names),
        username: '',
        last: r.last_message,
        time: r.last_at || r.created_at,
        personal: r.is_personal,
        participants: (r.participants || []).map((participant) => ({
          ...participant,
          id: String(participant.id)
        }))
      }))
    });
  } catch (error) {
    return next(error);
  }
});

/** Permanently deletes a conversation and cascades its messages for every participant. @route DELETE /api/conversations/:id @auth required @returns {204} */
apiRouter.delete('/conversations/:id', requireAuth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid conversation id.' });
    }

    const participants = await pool.query(
      'SELECT user_id FROM conversation_participants WHERE conversation_id=$1',
      [req.params.id]
    );

    if (!participants.rows.some((row) => String(row.user_id) === String(req.userId))) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    await pool.query('DELETE FROM conversations WHERE id=$1', [req.params.id]);

    const io = req.app.get('io');

    for (const participant of participants.rows) {
      io.to(`user:${participant.user_id}`).emit('conversation:deleted', {
        conversationId: String(req.params.id)
      });
    }

    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

/** Creates a personal notes chat or group conversation and returns its id. @route POST /api/conversations @auth required @returns {object} */
apiRouter.post('/conversations', requireAuth, async (req, res, next) => {
  const client = await pool.connect();

  try {
    const ids = [...new Set((Array.isArray(req.body.userIds) ? req.body.userIds : []).map(String))]
      .filter((id) => /^\d+$/.test(id) && id !== String(req.userId));

    const personal = req.body.personal === true;

    if (!personal && ids.length === 0) {
      return res.status(400).json({ error: 'Choose at least one person or create a personal notes chat.' });
    }

    await client.query('BEGIN');

    if (!personal && ids.length === 1 && !String(req.body.title || '').trim()) {
      const existing = await client.query(`SELECT c.id FROM conversations c
        WHERE c.is_personal=false AND c.title IS NULL
        AND EXISTS (SELECT 1 FROM conversation_participants p WHERE p.conversation_id=c.id AND p.user_id=$1)
        AND EXISTS (SELECT 1 FROM conversation_participants p WHERE p.conversation_id=c.id AND p.user_id=$2)
        AND (SELECT COUNT(*) FROM conversation_participants p WHERE p.conversation_id=c.id)=2
        ORDER BY c.created_at DESC LIMIT 1`, [req.userId, ids[0]]);

      if (existing.rowCount) {
        await client.query('COMMIT');
        return res.json({ id: String(existing.rows[0].id), existing: true });
      }
    }

    const conversation = await client.query(
      'INSERT INTO conversations (title,is_personal) VALUES ($1,$2) RETURNING id',
      [String(req.body.title || '').trim().slice(0, 100) || null, personal]
    );

    const id = conversation.rows[0].id;

    await client.query(
      'INSERT INTO conversation_participants (conversation_id,user_id) VALUES ($1,$2)',
      [id, req.userId]
    );

    if (ids.length) {
      const users = await client.query(
        'SELECT id FROM users WHERE id = ANY($1::bigint[])',
        [ids]
      );

      if (users.rowCount !== ids.length) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'One or more selected users could not be found.' });
      }

      await client.query(
        'INSERT INTO conversation_participants (conversation_id,user_id) SELECT $1, unnest($2::bigint[])',
        [id, ids]
      );
    }

    await client.query('COMMIT');

    const io = req.app.get('io');
    io.to(`user:${req.userId}`).emit('conversation:updated');

    for (const userId of ids) {
      io.to(`user:${userId}`).emit('conversation:updated');
    }

    return res.status(201).json({ id: String(id) });
  } catch (error) {
    await client.query('ROLLBACK');
    return next(error);
  } finally {
    client.release();
  }
});

/** Lists the most recent messages in a conversation the caller belongs to. @route GET /api/conversations/:id/messages?before= @auth required @returns {object[]} */
apiRouter.get('/conversations/:id/messages', requireAuth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid conversation id.' });
    }

    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    let result;

    if (req.query.around && /^\d+$/.test(String(req.query.around))) {
      result = await pool.query(`WITH target AS (SELECT created_at FROM messages WHERE id=$1 AND conversation_id=$2),
        nearby AS (SELECT m.id,m.conversation_id,m.sender_id,m.content,m.created_at,m.image_mime_type,
          ROW_NUMBER() OVER (ORDER BY ABS(EXTRACT(EPOCH FROM (m.created_at-target.created_at))),m.id) AS distance
          FROM messages m CROSS JOIN target WHERE m.conversation_id=$2)
        SELECT n.*,u.first_name,u.last_name,(n.image_mime_type IS NOT NULL) AS has_image
        FROM nearby n JOIN users u ON u.id=n.sender_id
        JOIN conversation_participants p ON p.conversation_id=n.conversation_id AND p.user_id=$3
        WHERE n.distance <= $4 ORDER BY n.created_at,n.id`, [req.query.around, req.params.id, req.userId, limit]);
    } else {
      result = await pool.query(`SELECT m.id,m.conversation_id,m.sender_id,m.content,m.created_at,m.edited_at,m.image_mime_type,(m.image_mime_type IS NOT NULL) AS has_image,u.first_name,u.last_name
        FROM messages m JOIN users u ON u.id=m.sender_id JOIN conversation_participants p ON p.conversation_id=m.conversation_id AND p.user_id=$2
        WHERE m.conversation_id=$1 AND ($3::timestamptz IS NULL OR m.created_at < $3) ORDER BY m.created_at DESC,m.id DESC LIMIT $4`, [req.params.id, req.userId, req.query.before || null, limit]);
    }

    const membership = await pool.query(
      'SELECT 1 FROM conversation_participants WHERE conversation_id=$1 AND user_id=$2',
      [req.params.id, req.userId]
    );

    if (!membership.rowCount) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }

    return res.json({
      messages: (req.query.around ? result.rows : result.rows.reverse()).map((r) => ({
        id: String(r.id),
        conversationId: String(r.conversation_id),
        senderId: String(r.sender_id),
        senderName: `${r.first_name} ${r.last_name}`,
        text: r.content,
        time: r.created_at,
        editedAt: r.edited_at,
        hasImage: r.has_image
      }))
    });
  } catch (error) {
    return next(error);
  }
});

/** Saves a validated photo message in PostgreSQL and broadcasts it to conversation participants. @route POST /api/conversations/:id/images @auth required @returns {object} */
apiRouter.post('/conversations/:id/images', requireAuth, imageUpload.single('image'), async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid conversation id.' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Choose an image to send.' });
    }

    const mimeType = detectImageMime(req.file.buffer);

    if (!mimeType) {
      return res.status(400).json({ error: 'Use a valid JPEG, PNG, GIF or WebP image.' });
    }

    const caption = String(req.body.caption || '').trim();

    if (caption.length > 4000) {
      return res.status(400).json({ error: 'Captions must be 4000 characters or fewer.' });
    }

    const inserted = await pool.query(`INSERT INTO messages (conversation_id,sender_id,content,image_data,image_mime_type)
      SELECT $1,$2,$3,$4,$5 WHERE EXISTS (SELECT 1 FROM conversation_participants WHERE conversation_id=$1 AND user_id=$2)
      RETURNING id,conversation_id,sender_id,content,created_at,image_mime_type`, [req.params.id, req.userId, caption, req.file.buffer, mimeType]);

    if (!inserted.rowCount) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }

    const row = inserted.rows[0];

    const message = {
      id: String(row.id),
      conversationId: String(row.conversation_id),
      senderId: String(row.sender_id),
      text: row.content,
      time: row.created_at,
      hasImage: true
    };

    const io = req.app.get('io');
    io.to(`conversation:${row.conversation_id}`).emit('message:new', message);

    const participants = await pool.query(
      'SELECT user_id FROM conversation_participants WHERE conversation_id=$1',
      [row.conversation_id]
    );

    for (const participant of participants.rows) {
      io.to(`user:${participant.user_id}`).emit('conversation:updated');
    }

    return res.status(201).json(message);
  } catch (error) {
    return next(error);
  }
});

/** Streams a stored photo only after confirming the requester participates in its conversation. @route GET /api/messages/:id/image @auth required @returns {Buffer} */
apiRouter.get('/messages/:id/image', requireAuth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid message id.' });
    }

    const result = await pool.query(`SELECT m.image_data,m.image_mime_type FROM messages m
      WHERE m.id=$1 AND m.image_data IS NOT NULL AND EXISTS
      (SELECT 1 FROM conversation_participants p WHERE p.conversation_id=m.conversation_id AND p.user_id=$2)`, [req.params.id, req.userId]);

    if (!result.rowCount) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    res.setHeader('Content-Type', result.rows[0].image_mime_type);
    res.setHeader('Cache-Control', 'private, max-age=3600');

    return res.send(result.rows[0].image_data);
  } catch (error) {
    return next(error);
  }
});

/** Saves and broadcasts a message after verifying participant membership. @route POST /api/conversations/:id/messages @auth required @returns {object} */
apiRouter.post('/conversations/:id/messages', requireAuth, async (req, res, next) => {
  try {
    const content = String(req.body.content || '').trim();

    if (!/^\d+$/.test(req.params.id) || !content || content.length > 4000) {
      return res.status(400).json({ error: 'A message must contain 1–4000 characters and a valid conversation id.' });
    }

    const result = await pool.query(`INSERT INTO messages (conversation_id,sender_id,content)
      SELECT $1,$2,$3 WHERE EXISTS (SELECT 1 FROM conversation_participants WHERE conversation_id=$1 AND user_id=$2)
      RETURNING id,conversation_id,sender_id,content,created_at`, [req.params.id, req.userId, content]);

    if (!result.rowCount) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }

    const r = result.rows[0];

    const message = {
      id: String(r.id),
      conversationId: String(r.conversation_id),
      senderId: String(r.sender_id),
      text: r.content,
      time: r.created_at
    };

    const io = req.app.get('io');
    io.to(`conversation:${r.conversation_id}`).emit('message:new', message);

    const participants = await pool.query(
      'SELECT user_id FROM conversation_participants WHERE conversation_id=$1',
      [r.conversation_id]
    );

    for (const participant of participants.rows) {
      io.to(`user:${participant.user_id}`).emit('conversation:updated');
    }

    return res.status(201).json(message);
  } catch (error) {
    return next(error);
  }
});

/** Edits a message only when the authenticated user sent it. @route PATCH /api/messages/:id @auth required @returns {object} */
apiRouter.patch('/messages/:id', requireAuth, async (req, res, next) => {
  try {
    const content = String(req.body.content || '').trim();

    if (!/^\d+$/.test(req.params.id) || !content || content.length > 4000) {
      return res.status(400).json({ error: 'Messages must contain 1–4000 characters.' });
    }

    const result = await pool.query(`UPDATE messages m SET content=$1,edited_at=now()
      WHERE m.id=$2 AND m.sender_id=$3 AND EXISTS
      (SELECT 1 FROM conversation_participants p WHERE p.conversation_id=m.conversation_id AND p.user_id=$3)
      RETURNING m.id,m.conversation_id,m.sender_id,m.content,m.created_at,m.edited_at`, [content, req.params.id, req.userId]);

    if (!result.rowCount) {
      return res.status(404).json({ error: 'Message not found or you cannot edit it.' });
    }

    const row = result.rows[0];

    const message = {
      id: String(row.id),
      conversationId: String(row.conversation_id),
      senderId: String(row.sender_id),
      text: row.content,
      time: row.created_at,
      editedAt: row.edited_at
    };

    const io = req.app.get('io');
    io.to(`conversation:${row.conversation_id}`).emit('message:updated', message);

    const participants = await pool.query(
      'SELECT user_id FROM conversation_participants WHERE conversation_id=$1',
      [row.conversation_id]
    );

    for (const participant of participants.rows) {
      io.to(`user:${participant.user_id}`).emit('conversation:updated');
    }

    return res.json(message);
  } catch (error) {
    return next(error);
  }
});

/** Deletes a message only when the authenticated user sent it. @route DELETE /api/messages/:id @auth required @returns {204} */
apiRouter.delete('/messages/:id', requireAuth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid message id.' });
    }

    const result = await pool.query(`DELETE FROM messages m WHERE m.id=$1 AND m.sender_id=$2
      AND EXISTS (SELECT 1 FROM conversation_participants p WHERE p.conversation_id=m.conversation_id AND p.user_id=$2)
      RETURNING m.id,m.conversation_id`, [req.params.id, req.userId]);

    if (!result.rowCount) {
      return res.status(404).json({ error: 'Message not found or you cannot delete it.' });
    }

    const row = result.rows[0];
    const io = req.app.get('io');

    io.to(`conversation:${row.conversation_id}`).emit('message:deleted', {
      id: String(row.id),
      conversationId: String(row.conversation_id)
    });

    const participants = await pool.query(
      'SELECT user_id FROM conversation_participants WHERE conversation_id=$1',
      [row.conversation_id]
    );

    for (const participant of participants.rows) {
      io.to(`user:${participant.user_id}`).emit('conversation:updated');
    }

    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

/** Searches users and participant-visible messages using PostgreSQL full-text search. @route GET /api/search?q= @auth required @returns {object} */
apiRouter.get('/search', requireAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);

    if (q.length < 2) {
      return res.json({ users: [], messages: [] });
    }

    const conversationId = req.query.conversationId ? String(req.query.conversationId) : null;

    if (conversationId && !/^\d+$/.test(conversationId)) {
      return res.status(400).json({ error: 'Invalid conversation id.' });
    }

    const users = conversationId
      ? { rows: [] }
      : await pool.query(
        `SELECT id,username,email,first_name,last_name,avatar_mime_type
         FROM users
         WHERE id<>$1 AND (username ILIKE $2 OR email ILIKE $2 OR first_name||' '||last_name ILIKE $2)
         ORDER BY username LIMIT 10`,
        [req.userId, `%${q}%`]
      );

    const messages = await pool.query(`SELECT m.id,m.conversation_id,m.sender_id,m.content,m.created_at,u.first_name,u.last_name,c.title,c.is_personal
      FROM messages m JOIN users u ON u.id=m.sender_id JOIN conversations c ON c.id=m.conversation_id
      WHERE EXISTS (SELECT 1 FROM conversation_participants p WHERE p.conversation_id=m.conversation_id AND p.user_id=$1)
      AND ($3::bigint IS NULL OR m.conversation_id=$3)
      AND to_tsvector('simple',m.content) @@ plainto_tsquery('simple',$2)
      ORDER BY m.created_at DESC LIMIT 20`, [req.userId, q, conversationId]);

    return res.json({
      users: users.rows.map(publicUser),
      messages: messages.rows.map((r) => ({
        id: String(r.id),
        conversationId: String(r.conversation_id),
        senderName: `${r.first_name} ${r.last_name}`,
        text: r.content,
        time: r.created_at,
        conversationName: r.title || (r.is_personal ? 'Personal notes' : 'Conversation')
      }))
    });
  } catch (error) {
    return next(error);
  }
});
