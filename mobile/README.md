# Code Streak for phones

An Expo app (Android and iPhone) with:

- **Sign in with GitHub.** GitHub is asked for no permissions. The session is kept in
  the phone's secure storage.
- **Today.** Today's goal, streak and message, the same as the extension popup.
  The server builds them from the shared rules in `../lib`.
- **Settings.** Usernames, daily goals, reminder times, sign out, and delete account.
- **Reminders.** At your reminder times, if the goal is still open, the server sends a
  notification.

The time zone is taken from the phone, so "today" and the reminder times are local.

## Before the test (on the computer, once)

### 1. A GitHub OAuth app for sign-in

GitHub → Settings → Developer settings → OAuth Apps → New OAuth App:

- **Homepage URL:** `http://<wifi-ip>:8787`
- **Authorization callback URL:** `http://<wifi-ip>:8787/auth/github/callback`

To find `<wifi-ip>`, run `ipconfig` and use the Wi-Fi IPv4 address, for example
`10.240.41.73`. If the address changes on another day, update both URLs in the OAuth
app, and use the new address in the app.

Make a client secret, then add three lines to `server/.dev.vars`. This file is
git-ignored; never commit it.

```
GITHUB_CLIENT_ID=<client id>
GITHUB_CLIENT_SECRET=<client secret>
ALLOW_EXPO_GO=true
```

`ALLOW_EXPO_GO=true` lets sign-in return to Expo Go. Leave it out when the server goes
live.

### 2. The database

```bash
cd server
npm run db:migrate
```

## Test 1: sign-in, settings and today (Expo Go, no build needed)

1. Put the borrowed phone on the same Wi-Fi as the computer, and install **Expo Go**.
2. Start the server so the Wi-Fi can reach it: `cd server && npm run dev:phone`.
   Windows may ask about the firewall; allow it on private networks.
3. Start the app: `cd mobile && npx expo start`. Scan the QR code with Expo Go (Android)
   or with the Camera app (iPhone).
4. In the app, type the server address `http://<wifi-ip>:8787` and tap **Sign in with
   GitHub**. Sign in on the GitHub page and approve.
5. You arrive at **Welcome**. Add your usernames, set the goals, and tap **Save**.
6. **Today** shows the goal. Tap **Check now**, or pull down.
7. Check **Settings and reminders**: change a goal and save, then add and remove a
   reminder time.
8. Tap **Boards**, then make a group under **Start a group**. **Share** sends its
   invite code. To see a second person on the board, a friend can sign in with their
   own GitHub on Expo Go and join with the code.
9. Tap **Sign out**. The app goes back to sign-in, and signing in again returns the same
   account.
10. On the friend's phone, finish with **Delete my account**. This removes the test
   account from your computer's database. If you want to keep it, sign out instead.

Reminders do not work in Expo Go on Android (Expo removed push from Expo Go in SDK 53).
The app says so on the settings screen. Test 2 covers them.

## Test 2: reminders (an installed Android build)

This needs free accounts at Expo and Firebase. Do it once.

1. `npm install -g eas-cli`, then `eas login`, and in `mobile/` run `eas init`. This adds
   your Expo project id to `app.json`.
2. **Firebase** (Android push goes through Google):
   1. At console.firebase.google.com, make a project.
   2. Add an Android app with the package `dev.codestreak.app`.
   3. Download `google-services.json` into `mobile/`. It is git-ignored.
   4. Store it for the cloud build:
      `eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret --environment preview`
3. **Push key:**
   1. In Firebase, go to Project settings → Service accounts → Generate new private key.
   2. Run `eas credentials`, then choose Android → preview → Google Service Account →
      FCM V1, and upload the key file.
   3. Keep the key file out of the repo, and delete it from the computer afterwards.
4. Build an installable app: `eas build -p android --profile preview`. When it finishes,
   open the link on the phone and install the APK.
5. With the APK, the sign-in returns to `codestreak://auth`, which the server always
   accepts.
6. In the app, go to **Settings** and turn on **Remind me on this phone**. Allow
   notifications.
7. Add a reminder time a minute or two from now, and tap **Save**. Make sure the goal
   is still open.
8. Run the server with the timer test route:
   `cd server && npx wrangler dev --ip 0.0.0.0 --test-scheduled`.
9. After the reminder time, run on the computer:
   `curl "http://127.0.0.1:8787/__scheduled?cron=*/15+*+*+*+*"`
   The server prints `Sent 1 reminder(s)`, and the phone shows the notification.
   A reminder is sent at most 30 minutes after its time, and once per day for each time.

## Going live (Cloudflare, free plan)

Run these in `server/`. The free Workers plan covers the server, the database and the
15-minute timer.

1. Sign in to Cloudflare from the computer: `npx wrangler login` (a browser page opens).
2. Make the online database: `npx wrangler d1 create code-streak`. It prints a
   `database_id`. If Wrangler asks to add it to the config for you, answer **no**. Then
   paste the id over the zeros in `wrangler.jsonc`. The id is not a secret.
3. Apply the tables: `npx wrangler d1 migrations apply code-streak --remote`.
4. Deploy once to learn the address: `npx wrangler deploy`. The first time, Wrangler
   may ask you to pick a `workers.dev` name. The address it prints looks like
   `https://code-streak-server.<name>.workers.dev`. Sign-in does not work yet.
5. Make a second GitHub OAuth app (keep the local one for testing), with:
   - **Homepage URL:** the address from step 4
   - **Authorization callback URL:** the address + `/auth/github/callback`
   Then make a client secret.
6. Store the keys as secrets (each command asks you to paste the value):

   ```bash
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put RATE_LIMIT_KEY
   ```

   For `RATE_LIMIT_KEY`, paste a long random value, for example the output of
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. It keeps
   the stored address hashes from being turned back into addresses.
   Do not set `ALLOW_EXPO_GO` or `DEV_PHONE_TOKEN` online.
7. Check it from the extension (no phone needed): open the dashboard, **Settings** →
   **Phone and boards**, type the address from step 4, and **Sign in with GitHub**.
   Then **Sync now**, and see that the **Boards** panel appears under Friends.
   To see that the server can read the sites, wait for the next quarter hour, then run
   `npx wrangler d1 execute code-streak --remote --command "SELECT day, lc, cf, gh, errors FROM progress"`.
   Your counts should match the extension, and `errors` should be `{}`.
8. Phone app later: build it with the server built in, so the address field disappears.
   Cloud builds do not see your shell, so store the address in EAS first:
   `eas env:create --name CODE_STREAK_SERVER --value https://... --environment preview`,
   then run `eas build -p android --profile preview`.
9. Before sharing the app or the extension's sign-in with others, update `PRIVACY.md`:
   its server section still says "not live". Rate limits are already on (see
   `server/src/limits.ts`). If a limit is too tight for real use, change its numbers in
   `RULES` there.

## Checks

```bash
npm run typecheck
```
