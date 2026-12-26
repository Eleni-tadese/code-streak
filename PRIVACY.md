# Privacy

Code Streak is built to need as little as possible.

## What it reads

Only public profile data, using the usernames you type in:

- LeetCode: your recent accepted submissions and your activity calendar.
- Codeforces: your submission history.
- GitHub: your public contribution calendar and today's public commits per repository.

This is the same information any visitor sees on those profile pages.

## What it never asks for

- No passwords, tokens, or logins. (Signing in to the Code Streak server, described
  below, is optional and off unless you choose it.)
- No access to private repositories, private submissions, or your browsing.
- Requests are sent without your cookies, so the sites treat Code Streak as a signed-out visitor.

## Where your data goes

- It is stored in your browser's extension storage on your device.
- It is sent nowhere except the three sites above, to fetch your own public activity,
  unless you sign in to the Code Streak server (see "Signing in from the extension").
- There is no analytics and no advertising.

## Streak protection

To keep your streak fair, Code Streak also stores in your browser: how many streak
freezes you have, the weekdays you chose as rest days, your best streak, and which
past days were kept alive by a freeze, a rest day or a repair. It reads nothing new
for this; it works from the same activity as before.

## Weekly recap

Once a week, on the day you choose (Sunday or Friday), Code Streak looks back on your
week and suggests problems for the next one. For this it reads more public data, still
with no login and without cookies:

- LeetCode: the topics and difficulty of the problems you solved this week, the
  "similar problems" LeetCode lists for them, how many problems you have solved in each
  topic, and the daily challenge.
- Codeforces: the topics and ratings of your accepted problems (already part of your
  submission history), and the public problem list for one or two topics, to find
  problems you have not solved yet.

It stores in your browser only: the titles and links of the problems you solved in the
last 14 days, the latest recap, the suggestions you marked as already solved, and
your answers on the recap's quick check (which problems you remember and which you
want to solve again).
Older days are deleted. The recap is built on your device and sent nowhere.

## Next to solve

Once a day, and when you choose another topic, Code Streak looks for problems you have
not solved yet. It reads public data only, with no login and without cookies:

- LeetCode: how many problems you have solved in each topic, your 20 latest solved
  problems, the public problem list for one topic, and the daily challenge.
- Codeforces: your submission history and the public problem list for one topic.

It stores in your browser only: the topic you chose, the suggested problems, how many
problems you have solved in each topic, the names of LeetCode problems it has seen you
solve (LeetCode shows only the latest 20, so this list grows over time), and the
problems you marked as already solved. None of this is sent anywhere, and it is not
part of the optional server sync.

## Backups

In Settings you can save a backup file to your computer and restore it later, for
example after reinstalling. The file holds your usernames, goals, reminder settings,
and the days you met your goal and your streak protection (freezes, rest days, kept
days). It is saved only where you choose,
and Code Streak never sends it anywhere.

Earlier versions had a Friends list in the browser. Updating deletes that list and its
numbers, and restoring an older backup that holds friends skips them.

## Removing your data

Uninstalling the extension deletes everything it stored. A backup file you saved stays
on your computer until you delete it.

## Laptop app

The laptop app (the `desktop` folder) shows the same pages and follows the same rules
as the extension. What is different:

- Your data is kept in one file, `storage.json`, in the app's data folder on your
  computer (`%APPDATA%\Code Streak` on Windows), not in a browser. Uninstalling the
  app leaves that folder; delete it to remove everything.
- The app reads the three sites itself, without cookies. Its requests carry the name
  "CodeStreak" and its version, and nothing about you except the usernames you typed.
- Its pages ship inside the app and load nothing from the web. Links to LeetCode,
  Codeforces and GitHub open in your own browser.
- After it is installed, it starts when you sign in to the computer, so reminders can
  come. You can turn that off in the tray menu.
- Signing in to the Code Streak server is optional, as in the extension, and sends the
  same things. GitHub's page opens in a separate window that remembers nothing once it
  closes. The sign-in session is kept in the same data file.
- It does not update itself and has no analytics.

## Server (optional)

A small Code Streak server lets reminders reach a phone away from the computer. It runs
on Cloudflare, with its database there too. The extension uses it only if you sign in.

If you choose to use it, the server stores only:

- an account id: the number GitHub gives your account when you sign in with GitHub.
  Sign-in asks GitHub for no permissions at all, so Code Streak cannot see your
  repositories, email or anything private, and it has no password of its own,
- a sign-in session for each phone you sign in on, stored only as a one-way hash so
  it cannot be read back. It ends after 90 days, or straight away when you sign out,
- your three usernames and daily goals, including any GitHub repos you leave out,
- your time zone, so "today" starts at your midnight, not the server's,
- your reminder times, and when the last reminder was sent, so you get each one once,
- an address for sending push notifications to your phone, only from older versions
  of the phone app. Notifications go through Expo's push service (which passes them to
  Google or Apple) and contain only the reminder text, such as "2 LeetCode and 1
  Codeforces left". The current app schedules reminders on the phone instead and
  removes this address,
- for each day, how many problems and commits it counted on each site, and whether
  you met your goal, so your streak is the same on every device. Problem titles and
  repository names are not stored.

To stop people from flooding it or guessing invite codes, the server counts requests
for a short time. It keeps a count for each network address (IP address), but never
the address itself: only a keyed one-way hash of it, so the address cannot be read
back. These counts, and the same kind of counts for signed-in accounts, are deleted
within a day.

For leaderboards, the server also stores:

- a board name you choose (until you choose one, your GitHub username, or your
  LeetCode or Codeforces username if you have no GitHub one),
- the groups you create or join, and whether you chose to be on the global board.

A group board shows its members only to each other: each member's board name, how many
of the last 7 days had practice, today's problem and commit counts on each site, and
whether today's goal is met. It never shows time zones, goals, problem titles or
repository names. A group is joined only with its invite code. The person who made the
group can remove members and replace the code, and anyone can leave at any time.

The global board is off unless you turn it on. When it is on, anyone signed in to Code
Streak can see the same numbers there. Turning it off removes you straight away.

So nobody can show someone else's work on the global board, you appear there only once
every username you set is proven to be yours:

- GitHub: proven by signing in with that GitHub account. The server keeps the GitHub
  login it was told at sign-in, to compare it with your GitHub username.
- LeetCode: you put a short code, such as `cs-7kq2xm`, in your LeetCode profile
  summary, then tap Check. The server reads your public profile summary once to look
  for the code, and stores nothing from it. You can remove the code afterwards.
- Codeforces: you submit any code that does not compile to any problem, then tap
  Check. The server reads your recent public submissions once to find it.
- The server stores which usernames are proven, and the current code until it is used
  or ends after 30 minutes. Changing a username makes it unproven again.

Group boards do not need proof: their members invite each other.

The phone app keeps only the server address and its sign-in session, in the phone's
secure storage (Keychain on iPhone, Keystore on Android). It sends the phone's time
zone, such as "Africa/Addis_Ababa", so reminders come at your local times. It asks
to send notifications only when you turn reminders on.

Reminders are scheduled on the phone itself, for your reminder times over the next
7 days, so they come even without internet. Each time the app is opened (or a
reminder is tapped) while online, it asks the server about today and drops today's
remaining reminders once the goal is met. Until then the phone cannot know, so a
reminder may come after you finished on another device. The phone keeps only whether reminders are on and, if you chose
"Also remind me every", how often and between which times, next to the sign-in
session; these two settings never go to the server. Turning reminders off cancels every scheduled one.

The server also stores your rest days, and the days you sent from the extension (see
below) that were kept alive by a freeze, a rest day or a repair.

### Signing in from the extension

This is optional. Without it, the extension works as described above and talks to no
server. If you sign in, in Settings:

- Only at that moment, the extension turns on the browser's sign-in window
  (`identity`), where GitHub asks you to confirm. It needs no access to any other site:
  the server itself accepts requests from the extension.
- The address of the author's server is filled in, but nothing is sent to it until you
  click Sign in. You can type the address of your own server instead.
- The extension keeps the server address and its sign-in session in the browser's
  extension storage.
- It sends the server what it needs for the phone and the boards to show the same
  streak: your three usernames, goals, GitHub repos you leave out, time zone, rest
  days, and the days you met your goal or kept alive (with whether by a freeze, a
  rest day or a repair), for up to the last 400 days. It sends no problem titles,
  recap or reminder settings.
- While signed in, the dashboard also shows your group boards and the global board
  from the server, the same as the phone app. From there you can join or start a
  group, leave one, set your board name, and turn the global board on or off; those
  choices are sent to the server.
- Signing out deletes the session on the server and in the browser. Deleting your
  account on the phone deletes everything on the server.

It reads the same public activity the extension reads, with no tokens of yours,
and sends nothing to the sites except your usernames. It uses no analytics or
advertising. In the phone app you can delete your account and everything stored about
you in one step.

## Changes

If anything about what is read or stored changes, this page is updated first, and the
rules in `SECURITY.md` apply.
