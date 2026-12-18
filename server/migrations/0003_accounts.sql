-- Sign-in with GitHub, sessions, reminder times and the phone's push address.
-- Only what PRIVACY.md lists: no GitHub access token is ever stored.

-- The number GitHub gives the account; empty for users made locally before sign-in.
ALTER TABLE users ADD COLUMN github_id INTEGER;
CREATE UNIQUE INDEX users_github_id ON users (github_id) WHERE github_id IS NOT NULL;

-- Reminder times as a JSON list of "HH:MM" in the user's time zone.
ALTER TABLE users ADD COLUMN reminder_times TEXT NOT NULL DEFAULT '["20:00"]';
-- Expo push address of the phone, or '' when there is none.
ALTER TABLE users ADD COLUMN push_token TEXT NOT NULL DEFAULT '';
-- The last reminder sent, as "YYYY-MM-DD HH:MM", so each one is sent once.
ALTER TABLE users ADD COLUMN last_reminder TEXT NOT NULL DEFAULT '';

-- One row per signed-in phone. Only a SHA-256 hash of the token is kept.
CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at  TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Sign-ins in progress: a random state, where to send the phone back, and a 10 minute limit.
CREATE TABLE auth_states (
  state       TEXT PRIMARY KEY,
  return_to   TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);
