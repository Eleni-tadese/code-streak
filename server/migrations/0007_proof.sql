-- Proof that usernames belong to the account, and a cheaper timer for people already done.

-- The GitHub login GitHub reported at the last sign-in. GitHub is proven when it matches.
ALTER TABLE users ADD COLUMN github_login TEXT NOT NULL DEFAULT '';
-- The LeetCode and Codeforces usernames proven to be this person's, or ''.
-- A site counts as proven only while its username is still the same one.
ALTER TABLE users ADD COLUMN lc_proven TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN cf_proven TEXT NOT NULL DEFAULT '';
-- The proof under way: which site ('lc' or 'cf'), its code, and when it ends.
ALTER TABLE users ADD COLUMN proof_site TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN proof_code TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN proof_until TEXT NOT NULL DEFAULT '';
-- The last day (in the person's time zone) on which the whole goal was met.
-- The timer checks such people less often for the rest of that day.
ALTER TABLE users ADD COLUMN done_day TEXT NOT NULL DEFAULT '';
