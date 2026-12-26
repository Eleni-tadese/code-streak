# Code Streak for the laptop

The same Code Streak as the browser extension, as a Windows app that lives in the
system tray. It does not need a browser to be open.

- The dashboard, the weekly recap and the reminders are the extension's own files
  (`components/`, `lib/`, `entrypoints/background.ts`). Nothing is copied.
- The tray icon is the flame. Its colour shows the day, and a click opens the
  short summary. A right-click opens the menu: dashboard, your week, check now,
  start with the computer, quit.
- Closing the dashboard window keeps the app in the tray, so reminders still come.
  Use Quit in the tray menu to stop it.
- After it is installed, it starts when you sign in to the computer, with no
  window. Turn that off in the tray menu.

## Run it

You need Node.js 24 or newer. From the repository folder:

```
npm install
cd desktop
npm install
npm start
```

`npm start` builds the app into `desktop/dist` and opens it.

## Make the installer

```
npm run dist
```

The installer is written to `desktop/release`. It is not signed, so Windows
shows a "Windows protected your PC" notice the first time; choose "More info",
then "Run anyway".

## How it is put together

```
build.mjs               Builds the main part, the preload script and the pages
src/main/index.ts       Starts the app, serves the pages, answers their requests
src/main/browser.ts     Stand-in for the extension API in the main part
src/main/shell.ts       Windows, tray icon, notifications, chime, sign-in window
src/main/store.ts       The data file (same keys as the extension's storage)
src/preload.ts          The one small object each page gets to reach the main part
src/renderer/browser.ts Stand-in for the extension API in the pages
renderer/               One HTML file per page; each loads the extension's page
```

The extension code imports `browser` from `wxt/browser`. The build swaps that
import for the two stand-in files above, so the same code runs here unchanged.

Your data is in `storage.json` in `%APPDATA%\Code Streak`. See `PRIVACY.md`,
"Laptop app".
