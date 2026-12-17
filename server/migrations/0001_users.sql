-- One row per person. Only what SECURITY.md allows: an id, the three usernames and the goals.
-- Sign-in, reminder times and the push address are added in later steps.
CREATE TABLE users (
  id          TEXT    PRIMARY KEY,
  leetcode    TEXT    NOT NULL DEFAULT '',
  codeforces  TEXT    NOT NULL DEFAULT '',
  github      TEXT    NOT NULL DEFAULT '',
  lc_goal     INTEGER NOT NULL DEFAULT 2 CHECK (lc_goal BETWEEN 1 AND 20),
  cf_goal     INTEGER NOT NULL DEFAULT 1 CHECK (cf_goal BETWEEN 1 AND 20),
  gh_goal     INTEGER NOT NULL DEFAULT 1 CHECK (gh_goal BETWEEN 1 AND 20),
  gh_exclude  TEXT    NOT NULL DEFAULT '',
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
