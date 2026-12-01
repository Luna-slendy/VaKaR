# Vakar chat app

React/Vite frontend with an Express API, PostgreSQL persistence, JWT authentication, and Socket.IO live updates.

## Architecture

The React app sends authenticated requests to the Express API. Express validates input and uses parameterized `pg` queries to read and write PostgreSQL. Socket.IO verifies the same bearer token; users receive conversation changes in their personal room, while message rooms are joined only after the server confirms membership.

The backend files live in `server/`: `index.js` starts HTTP and Socket.IO, `routes.js` contains API handlers, `auth.js` creates/verifies tokens, `db.js` owns the connection pool, and `schema.sql` creates the database tables and indexes on startup.

## Database

- `users` stores unique emails/usernames and bcrypt password hashes.
- `conversations` stores group or personal notes chats.
- `conversation_participants` links accounts to chats and is the authorization boundary.
- `messages` references both a conversation and a sender membership, preventing a nonparticipant from sending a message.

Indexes cover conversation membership, recent message history, and PostgreSQL full-text message search. Search uses `to_tsvector`/`plainto_tsquery` and filters message results to the caller's conversations. User search uses a parameterized `ILIKE` query.

## Setup and run

1. Copy `.env.example` to `.env` and set `JWT_SECRET` to a long random value.
2. Install dependencies with `npm install` (or `npm ci` after the lockfile is present).
3. Ensure Docker Desktop is running, then run `npm run dev` from this folder. This starts PostgreSQL with Docker Compose and launches the API and Vite frontend together. Open the Vite URL shown in the terminal.
4. To stop the frontend/backend use Ctrl+C. The database container remains available between runs; stop it with `docker compose down` when desired.

The schema is initialized automatically by the API. Compose persists database contents in the `vakar-postgres` volume. For a database hosted elsewhere, set `DATABASE_URL` in `.env`; Compose still starts its local database when using the default dev command.

### Environment variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT` | Express API port | `3001` |
| `DATABASE_URL` | PostgreSQL connection string | `postgres://vakar:vakar@localhost:5433/vakar` |
| `JWT_SECRET` | JWT signing key (required) | none |
| `CLIENT_ORIGIN` | Allowed frontend origin when serving the frontend separately | unset |
| `VITE_API_URL` | Browser API origin; blank uses the Vite proxy | blank |
| `VITE_SOCKET_URL` | Socket.IO origin; blank uses the Vite proxy | blank |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Compose database credentials/name | `vakar`, `vakar`, `vakar` |

Do not commit `.env`. Use a unique JWT key and database password outside local development.

## API endpoints

All routes are prefixed with `/api`. Protected routes require `Authorization: Bearer <token>`.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Create an account and return its token | No |
| `POST` | `/auth/login` | Verify credentials and return a token | No |
| `POST` | `/auth/logout` | End the client bearer session | Yes |
| `GET` | `/me` | Get current account | Yes |
| `PATCH` | `/me` | Update name and username | Yes |
| `GET` | `/users` | List accounts available to invite | Yes |
| `GET` | `/conversations` | List caller's conversations and latest previews | Yes |
| `POST` | `/conversations` | Create personal or selected-user conversation | Yes |
| `DELETE` | `/conversations/:id` | Permanently delete a conversation and its content for all participants | Yes |
| `GET` | `/conversations/:id/messages?limit=50&before=...` | Load recent/paginated history | Yes |
| `POST` | `/conversations/:id/messages` | Save and broadcast a message | Yes |
| `PATCH` | `/messages/:id` | Edit a message authored by the caller | Yes |
| `DELETE` | `/messages/:id` | Delete a message authored by the caller | Yes |
| `POST` | `/conversations/:id/images` | Save a validated photo message in PostgreSQL (up to 5 MB) | Yes |
| `GET` | `/messages/:id/image` | Load a photo if the caller is a conversation participant | Yes |
| `GET` | `/search?q=...` | Search users and participant-visible messages | Yes |

Socket.IO events: client emits `conversation:join` with a conversation id; server emits `message:new`, `message:updated`, and `message:deleted` to authorized active chat rooms, plus `conversation:updated` when previews change and `conversation:deleted` to all participants when a chat is removed. Photo bytes are stored in PostgreSQL; message history returns photo metadata and the client fetches the image through a participant-authorized endpoint.

## User flows

1. Registration validates fields, checks email/username uniqueness, hashes the password with bcrypt, stores the account, and returns a JWT. Login verifies the bcrypt hash and returns the same token format. The browser uses that token for API calls and socket authentication; `/api/me` restores the session on reload.
2. New conversation loads users from `/api/users`, or creates a personal chat. The API inserts a conversation and participant rows in one transaction.
3. Opening a conversation fetches the latest 50 messages. Sending inserts a message only if the sender is a participant, then emits it to the conversation room and refreshes all participants' sidebar previews.
4. Search matches accounts by name/username/email and messages with PostgreSQL full-text search, limited to conversations the caller belongs to. Selecting a message result opens its conversation.

## Build

Run `npm run build` to create the production frontend bundle. `npm start` starts the API against a configured PostgreSQL database.
