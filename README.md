# Code Streak

A browser extension that keeps me consistent on LeetCode, Codeforces and GitHub.
I set a daily goal for each site, and it checks that goal against my real public
activity and reminds me until the goal is met.

![The dashboard: one card per site, the goal streak and a 12-month consistency map](docs/dashboard.png)

## Why I built it

Practising every day matters more than practising a lot on some days. Habit
trackers let me tick a box myself, which is easy to cheat. Code Streak has no
box to tick: a day only counts when LeetCode, Codeforces and GitHub themselves
say the work was done.

## What it does

- **Daily goal per site.** For example 2 LeetCode problems, 1 Codeforces problem
  and 1 GitHub commit. A site with no username is left out.
- **Verified progress.** Accepted submissions and commits are read from the
  sites, so the numbers cannot be faked.
- **Honest GitHub count.** Commits are counted per repository, and any repo can
  be left out of the goal. I leave out the repo my solutions are pushed to
  automatically, so only real project work counts.
- **Reminders until done.** On browser start and every N minutes (5 to 240): a
  system notification, a chime and a small window. They stop when the goal is met.
- **Dashboard.** Site cards, the goal streak, the last seven days, and a
  12-month consistency map with a tab for each site.
- **Toolbar popup.** One glance shows what is left today.
- **Next to solve.** One unsolved LeetCode and Codeforces problem at my level.
  Topics go in order from basic to advanced, or I choose one myself.
- **Friends, with no server.** Add friends by username to see their day next to
  mine: today's problems and commits on each site, and which of the last 7 days
  had any activity. The list stays in the browser.
- **Backup.** Settings, goal-met days and friends can be saved to a file and
  restored, so reinstalling never loses a streak.
- **Optional server and phone app.** Sign in with GitHub (no permissions asked)
  to get reminders on the phone, one streak across devices, and group or global
  boards. Built and tested locally; not online yet.

<img src="docs/popup.png" alt="The toolbar popup showing what is left today" width="320">

## Privacy by design

Code Streak needs only usernames.

- No passwords, no tokens, and no login unless you choose the optional server.
- Every request is sent without cookies, so the sites see a signed-out visitor.
- No analytics. Without sign-in, everything is stored in the browser.
- Friends are read from the same public pages, and are not told or sent anything.
- Host access to the three sites only. No content scripts, no browsing history.

The full rules are in [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## How it works

| Site       | Source                                             |
| ---------- | -------------------------------------------------- |
| LeetCode   | The public GraphQL endpoint                        |
| Codeforces | The official public API                            |
| GitHub     | The public profile and contribution calendar pages |

GitHub has no API for this that works without a token, so the extension reads
the same public pages a visitor sees. Pages can change, so the readers refuse to
guess: if a page is not in the expected form, the card shows an error instead of
a number that might be wrong. One command checks all three sites against the
live data:

```
npm run check:sites -- <leetcode-username> <codeforces-handle> <github-username>
```

## Tests

```
npm test
```

The tests use [Vitest](https://vitest.dev) and cover the GitHub page readers,
the daily goal and streak rules, what happens when a site cannot be reached,
the friends week, and backup files, including hand-edited ones. Browser storage
is replaced by an in-memory fake, so the tests run in Node without a browser.

## Run it yourself

You need Node.js 24 or newer.

```
git clone https://github.com/Eleni-tadese/code-streak.git
cd code-streak
npm install
npm run build
```

Then, in Chrome:

1. Open `chrome://extensions` and turn on Developer mode.
2. Click "Load unpacked" and choose the `.output/chrome-mv3` folder.
3. Enter your usernames and goals on the page that opens.

After each new build, click the reload icon on the extension card. The dashboard
shows a banner if you forget.

`npm run build:firefox` builds a Firefox version. It builds, but I have not
tested it in Firefox yet.

## Built with

TypeScript, React and [WXT](https://wxt.dev). No runtime dependencies beyond
React and the three fonts, which ship inside the extension.

```
lib/core.ts                Data, goal and streak logic, site requests
lib/parse.ts               Readers for GitHub's public pages
lib/friends.ts             Friends and their public activity
lib/backup.ts              Backup files: save, check and restore
lib/*.test.ts              Tests
entrypoints/background.ts  Scheduled checks, badge and reminders
components/                Dashboard, consistency map, friends, boards and popup
server/                    Optional server on Cloudflare Workers and D1
mobile/                    Expo phone app (Android and iPhone)
scripts/                   Site check, icon and chime generators
```

## Roadmap

- Publish on the Microsoft Edge Add-ons store.
- Confirm the Firefox build in a real browser.
- Put the server online on Cloudflare (built and tested locally).
- Test the phone app on a real Android phone.
