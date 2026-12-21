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

## Friends

You can add friends by their usernames to see their progress next to yours.

- For each friend, Code Streak reads the same public data it reads for you: recent
  accepted LeetCode and Codeforces problems, public GitHub commits today, and the
  LeetCode and GitHub activity calendars. From these it shows today's numbers and which
  of the last 7 days had any activity. It is read without cookies.
- The names and usernames you add, and today's numbers, are stored in your browser
  only. Removing a friend deletes them.
- Friends are checked only while the dashboard is open, at most every 15 minutes.
- Nothing is sent to your friends, and they are not told. A username is public, so
  anyone can view this same activity on the sites, with or without Code Streak.

If leaderboards are added later, they will show only this same public activity.

## Backups

In Settings you can save a backup file to your computer and restore it later, for
example after reinstalling. The file holds your usernames, goals, reminder settings,
the days you met your goal, your streak protection (freezes, rest days, kept days),
and your friends list. It is saved only where you choose,
and Code Streak never sends it anywhere.

## Removing your data

Uninstalling the extension deletes everything it stored. A backup file you saved stays
on your computer until you delete it.

## Server (being built, not live)

A small Code Streak server is being built so reminders can reach a phone away from the
computer. It is not online yet, and the extension does not use it. Today it runs only
on the developer's own computer for testing. This section says what it will hold, so
the rules are clear before any of it goes live.

If you choose to use it, the server will store only:

- an account id: the number GitHub gives your account when you sign in with GitHub.
  Sign-in asks GitHub for no permissions at all, so Code Streak cannot see your
  repositories, email or anything private, and it has no password of its own,
- a sign-in session for each phone you sign in on, stored only as a one-way hash so
  it cannot be read back. It ends after 90 days, or straight away when you sign out,
- your three usernames and daily goals, including any GitHub repos you leave out,
- your time zone, so "today" starts at your midnight, not the server's,
- your reminder times, and when the last reminder was sent, so you get each one once,
- an address for sending push notifications to your phone. Notifications go through
  Expo's push service (which passes them to Google or Apple) and contain only the
  reminder text, such as "2 LeetCode and 1 Codeforces left",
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

The phone app keeps only the server address and its sign-in session, in the phone's
secure storage (Keychain on iPhone, Keystore on Android). It sends the phone's time
zone, such as "Africa/Addis_Ababa", so reminders come at your local times. It asks
to send notifications only when you turn reminders on, and turning them off removes
the push address from the server.

The server also stores your rest days, and the days you sent from the extension (see
below) that were kept alive by a freeze, a rest day or a repair.

### Signing in from the extension

This is optional. Without it, the extension works as described above and talks to no
server. If you sign in, in Settings:

- The browser asks you first for two permissions, only at that moment: to open the
  GitHub sign-in window (`identity`) and to reach the server address you typed.
- The extension keeps the server address and its sign-in session in the browser's
  extension storage.
- It sends the server what it needs for the phone and the boards to show the same
  streak: your three usernames, goals, GitHub repos you leave out, time zone, rest
  days, and the days you met your goal or kept alive (with whether by a freeze, a
  rest day or a repair), for up to the last 400 days. It sends no problem titles,
  friends, recap or reminder settings.
- While signed in, the dashboard also shows your group boards and the global board
  from the server, the same as the phone app. From there you can join or start a
  group, leave one, set your board name, and turn the global board on or off; those
  choices are sent to the server. Your username-only friends stay in the browser and
  are never sent.
- Signing out deletes the session on the server and in the browser. Deleting your
  account on the phone deletes everything on the server.

It will read the same public activity the extension reads, with no tokens of yours,
and send nothing to the sites except your usernames. It will not use analytics or
advertising, and you will be able to delete your account and everything stored about
you in one step. This page will be updated again before the server goes live.

## Changes

If anything about what is read or stored changes, this page is updated first, and the
rules in `SECURITY.md` apply.
