-- Leaderboards: a board name, the global board choice, groups and their members.
-- Only what PRIVACY.md lists.

-- The name shown on boards; '' means the GitHub (or LeetCode, Codeforces) username.
ALTER TABLE users ADD COLUMN board_name TEXT NOT NULL DEFAULT '';
-- 1 only when the person turned the global board on. Off by default.
ALTER TABLE users ADD COLUMN on_global INTEGER NOT NULL DEFAULT 0;

CREATE TABLE board_groups (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  -- The invite code. Whoever has it can join, so it can be replaced.
  code        TEXT NOT NULL UNIQUE,
  -- Who made the group: can remove members and replace the code.
  owner_id    TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE group_members (
  group_id    TEXT NOT NULL REFERENCES board_groups (id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  joined_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user ON group_members (user_id);
CREATE INDEX users_on_global ON users (on_global) WHERE on_global = 1;
