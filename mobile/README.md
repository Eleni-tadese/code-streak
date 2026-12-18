# Code Streak for phones

An Expo app (Android and iPhone) that shows today's goal, streak and message from the
Code Streak server. It shows the same states and wordings as the extension, because the
server builds them from the shared rules in `../lib`.

## Try it on your phone (development)

The server runs on your computer for now, and the phone reaches it over the same Wi-Fi.

1. Install **Expo Go** from the Play Store or App Store.
2. Make a token once: in `server/.dev.vars`, add a line `DEV_PHONE_TOKEN=` followed by a
   random value of at least 24 characters. This file is git-ignored.
3. Start the server so the Wi-Fi can reach it: `cd server && npm run dev:phone`.
   Windows may ask to allow it through the firewall; allow it on private networks.
4. Start the app: `cd mobile && npx expo start`, then scan the QR code with Expo Go
   (Android) or the Camera app (iPhone).
5. In the app, fill in:
   - the server address, `http://<your computer's Wi-Fi address>:8787`
     (run `ipconfig` and use the Wi-Fi IPv4 address),
   - your user id (`curl http://127.0.0.1:8787/users` on the computer),
   - the token from step 2.

Sign-in replaces the token later, and the server moves online then.

## Checks

```bash
npm run typecheck
```
