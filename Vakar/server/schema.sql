-- Database schema: accounts own conversations through participant rows; messages belong to a participant.
CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  avatar_data BYTEA,
  avatar_mime_type TEXT,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS conversations (
  id BIGSERIAL PRIMARY KEY,
  title TEXT,
  is_personal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS conversation_participants (
  conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id BIGSERIAL PRIMARY KEY,
  conversation_id BIGINT NOT NULL,
  sender_id BIGINT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  image_data BYTEA,
  image_mime_type TEXT,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, sender_id) REFERENCES conversation_participants(conversation_id, user_id) ON DELETE CASCADE,
  CONSTRAINT messages_content_or_image_check CHECK (length(trim(content)) > 0 OR image_data IS NOT NULL)
);
-- Adds image fields to databases created with the earlier text-only schema.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS image_data BYTEA;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS image_mime_type TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE messages ALTER COLUMN content SET DEFAULT '';
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_content_check;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_content_or_image_check') THEN
    ALTER TABLE messages ADD CONSTRAINT messages_content_or_image_check CHECK (length(trim(content)) > 0 OR image_data IS NOT NULL);
  END IF;
END $$;
-- Indexes keep membership lookups, recent history and full-text search efficient.
CREATE INDEX IF NOT EXISTS idx_participants_user ON conversation_participants(user_id, conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_time ON messages(conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_messages_search ON messages USING GIN (to_tsvector('simple', content));
