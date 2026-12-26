# Security rules

Rules for anyone changing Code Streak, including the future server and phone app.

## Today: extension only

1. **Usernames only.** Never ask for a password or token for LeetCode, Codeforces or GitHub.
2. **Read only.** The extension never writes to any site.
3. **No cookies.** Every request uses `credentials: 'omit'`.
4. **Smallest permissions.** Host access only to the three sites; no content scripts, no `tabs`, no browsing history.
   Signing in to the server is optional: `identity` is an optional permission, turned on only when the
   user clicks Sign in and removed on sign-out. The server allows cross-origin requests from browser
   extensions only, so no host permission is needed for it; every private route still needs a session.
5. **Errors over guesses.** If a site's answer is not in the expected form, show an error. Never show a number that might be wrong. `npm run check:sites` verifies the readers against the live sites.
6. **No remote code.** Fonts, sounds and scripts ship inside the extension.

## Laptop app

The rules above hold for the laptop app (`desktop/`) too. In place of browser permissions:

1. **Pages are closed in.** Every window runs sandboxed, with context isolation and no Node access.
   A page reaches the main part only through the few named requests in `desktop/src/preload.ts`,
   and the main part answers them only for the app's own pages.
2. **No remote code or content.** Pages are served from inside the app under a content security
   policy that allows only the app's own files. Web links open in the user's browser.
3. **Pages cannot call the web.** The main part reads the three sites, always without cookies. For a
   page it fetches from one place only: the Code Streak server the user signed in to.
4. **Sign-in is its own window** with a separate session that is cleared when it closes. It gets no
   preload script. The window is closed when the server sends it to `codestreak://auth`; that address
   is never loaded or handed to the system.

## When a server is added

1. **Store the minimum:** an account id, the three usernames, goals (including left-out repos), a time zone, rest days, reminder times, a push-notification address, per-day counts with whether the goal was met, and kept days (freeze, rest or repair). No problem titles or repository names. Nothing else.
2. **No passwords of our own.** Sign in with GitHub, asking for no scope at all (public profile id only).
   The sign-in `state` is random, single-use and expires in 10 minutes; the app address it returns to
   must be on an allow-list (the phone app's `codestreak://`, and the browser sign-in window's
   `https://<extension id>.chromiumapp.org/` or `.extensions.allizom.org/`, which only the extension
   that opened the window receives). Sessions are random 32-byte tokens stored only as SHA-256 hashes, end
   after 90 days, and are deleted on sign-out and with the account.
3. **The server reads the same public data** the extension does. It needs no user tokens.
4. **If a GitHub token is ever needed** (for private contributions): fine-grained, read-only, the user creates and can revoke it, stored encrypted, never sent to the browser or logged.
5. **Secrets stay out of the repository.** Use environment variables; keep `.env` in `.gitignore`.
6. **HTTPS only**, rate limits on every endpoint, and input validation on usernames (letters, digits, `-`, `_`).
   Every request counts against its network address, and sign-in, joining a group, making a group,
   new invite codes, saving settings and the push address have tighter limits. Addresses are stored
   only as a keyed hash (the key is the `RATE_LIMIT_KEY` secret), and counts older than a day are deleted.
7. **Deletion works.** A user can delete their account and all stored data in one step.
8. **Leaderboards show public activity only**, and a user can leave a group or hide from the global board.
9. **Before sign-in exists, the server is closed to the internet.** Its user endpoints answer only on
   the computer itself, plus one development door for the phone app: a local Wi-Fi address, a random
   token of at least 24 characters from the git-ignored `server/.dev.vars`, and only reading or
   re-checking one user's day. The token is never set on a deployed server.

## Third-party tools around it

LeetHub and CFPusher are separate extensions that hold GitHub access able to write to
repositories. They are not part of Code Streak. Review them at
GitHub → Settings → Applications and revoke any that are no longer used.
