-- The user's time zone, so "today" starts at their midnight.
ALTER TABLE users ADD COLUMN time_zone TEXT NOT NULL DEFAULT 'UTC';
-- When the scheduled check last looked at this user; the oldest are checked first.
ALTER TABLE users ADD COLUMN checked_at TEXT NOT NULL DEFAULT '';

-- One row per user per day: counts only, no problem titles or repo names.
CREATE TABLE progress (
  user_id     TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day         TEXT    NOT NULL,              -- YYYY-MM-DD in the user's time zone
  lc          INTEGER NOT NULL DEFAULT 0,
  cf          INTEGER NOT NULL DEFAULT 0,
  gh          INTEGER NOT NULL DEFAULT 0,    -- commits in repos that count
  done        INTEGER NOT NULL DEFAULT 0,    -- 1 when every goal was met
  errors      TEXT    NOT NULL DEFAULT '{}', -- JSON: site -> why it could not be checked
  checked_at  TEXT    NOT NULL,
  PRIMARY KEY (user_id, day)
);
