-- Request counts for rate limits. The key is a keyed hash of a network address,
-- or an account id, plus the kind of request; never a readable address.
-- A row is deleted by the scheduled run once its window has ended (at most a day).
CREATE TABLE rate_limits (
  key           TEXT    PRIMARY KEY,
  window_start  INTEGER NOT NULL,
  window_end    INTEGER NOT NULL,
  count         INTEGER NOT NULL
);
CREATE INDEX rate_limits_window ON rate_limits (window_end);
