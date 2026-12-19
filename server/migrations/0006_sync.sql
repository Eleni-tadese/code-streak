-- What the extension sends when the user signs in from it, so every device shows one streak.

-- Weekdays with no goal (0 Sunday to 6 Saturday), as a JSON list. They never break the streak.
ALTER TABLE users ADD COLUMN rest_days TEXT NOT NULL DEFAULT '[]';

-- Past days kept alive without the goal met, and why: a freeze, a rest day or a repair.
CREATE TABLE kept_days (
  user_id  TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day      TEXT NOT NULL,
  reason   TEXT NOT NULL CHECK (reason IN ('freeze', 'rest', 'repair')),
  PRIMARY KEY (user_id, day)
);
