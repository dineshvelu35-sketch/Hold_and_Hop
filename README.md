# Hold & Hop

A one-finger daily jumping game. Press and hold to charge, let go to hop across steel tiffins, brass urlis, kolam tiles, wooden manais and Sivakasi matchboxes. Everyone gets the same course each day (new one at 7pm IST), so families can compete fairly in their own WhatsApp groups.

## What's in here

```
shared/sim.js        Game rules. Runs in the app AND on the server (anti-cheat replay)
web/                 The game (plain HTML5 canvas, no dependencies)
  src/game.js        Drawing, animation, input
  src/main.js        Screens and app flow
  src/audio.js       All sounds, made with WebAudio (no audio files)
  src/api.js         Talks to the Worker, falls back to offline
  src/ads.js         Ad rules + native AdMob bridge
  src/share.js       WhatsApp share card
  build.mjs          Builds web/dist/index.html (one file)
worker/              Cloudflare Worker + D1 + KV backend
test/                node test/sim.test.mjs, node --no-warnings test/worker.test.mjs
```

## Run it locally

```bash
node web/build.mjs          # makes web/dist/
npx serve web/dist          # or any static server, then open on your phone
node test/sim.test.mjs
node --no-warnings test/worker.test.mjs
```

Without the backend the game runs in offline mode. Daily course, practice, scores and settings still work, and scores stay on the phone.

## How it plays

- Hold time x speed = jump distance (0.003 units/ms, max 1.6 s). Steady Mode is slower (0.0021, max 2.3 s).
- Land on the next block: +1. Land in the centre (within 0.2 units): +2, then +4, +6... up to +32 for a perfect streak. A perfect landing draws a rice-flour kolam on the floor around the block. That's the signature moment.
- Radio and brass lamp blocks: wait 2 s on them for +15 / +10.
- Blocks shrink and gaps grow over the first 160 blocks.
- One "keep going" per run, after a rewarded ad.

## Backend (Cloudflare, "Personal Stuff" account)

The Worker serves the game files and the API from the same domain.

```bash
cd worker
npx wrangler login                     # log in as the Personal Stuff account
npx wrangler d1 create holdnhop        # paste the id into wrangler.toml
npx wrangler kv namespace create KV    # paste the id into wrangler.toml
npx wrangler d1 execute holdnhop --remote --file=schema.sql
npx wrangler secret put SEED_SECRET    # any long random string
npx wrangler secret put FCM_SERVICE_ACCOUNT   # Firebase service account JSON (optional, for push)
cd .. && node web/build.mjs && cd worker && npx wrangler deploy
```

Then add a custom domain (for example holdnhop.app) to the Worker in the dashboard, and set `window.HH_SHARE_BASE` if share links should point somewhere else.

### API

| Method | Path | What it does |
|---|---|---|
| GET | /api/today | Today's day key, seed, course number |
| POST | /api/players | `{name}` -> `{id, token, name}` (no sign-up, the token stays on the phone) |
| PATCH | /api/players/me | Change name |
| PUT | /api/players/me/push | Save the FCM token |
| POST | /api/runs | `{day, steady, events}`. The server replays the run and stores the real score |
| GET | /api/leaderboard?scope=group\|global&code=&day= | Top 100 + your rank |
| POST | /api/groups | `{name}` -> `{code, name}` |
| POST | /api/groups/:code/join | Join from a WhatsApp link (`/?g=CODE`) |
| GET | /api/groups | Your groups |

Auth header: `Bearer <id>.<token>`.

### Anti-cheat

The app sends every jump as `[holdMs, waitMs]` (and `'c'` for the one continue). The Worker rebuilds the course from the secret daily seed and replays it with the same `shared/sim.js`. Fake scores, jumps after a fall, extra continues, runs for closed courses and runs longer than the course has been open are all rejected. Seeds come from an HMAC with `SEED_SECRET`, so tomorrow's course can't be worked out early.

What it can't stop: a bot that reads the course on the phone and sends perfect hold times. If that becomes a problem, flag runs where more than about 95% of jumps are perfect, or where hold times are too regular, and keep them off the All India board.

### Push notifications

- 7pm daily: the cron sends one message to the FCM topic `daily`. The app subscribes to that topic when the user turns on "Remind me at 7pm".
- "Velu just beat you": sent to group mates who were just overtaken, at most once per person per day.

## Android / iPhone app

The game is a web app, so wrap it with **Capacitor** (recommended, gives AdMob and push) or a **TWA** (Bubblewrap, Play Store only, no AdMob).

```bash
npm i @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init "Hold & Hop" com.yourname.holdnhop --web-dir web/dist
npm i @capacitor-community/admob @capacitor-firebase/messaging @capacitor/haptics
npx cap add android && npx cap add ios
```

Set `window.HH_API_BASE = "https://holdnhop.app"` before the game script in the wrapper so the API calls go to the Worker, and expose this bridge:

```js
window.HHNative = {
  showRewarded: () => Promise<boolean>,   // AdMob rewarded, true if they earned it
  showInterstitial: () => Promise<void>,  // AdMob interstitial
  setDailyReminder: (on) => Promise<void>,// subscribe / unsubscribe FCM topic "daily"
  getPushToken: () => Promise<string>,    // FCM token for "you got beaten" pushes
};
```

Ad rules are in `web/src/ads.js`: no banners during play, rewarded only when the player taps "Watch an ad, keep going", interstitial only every 3rd game over when leaving the game-over screen.

## Before launch

- Bundle the fonts (Rozha One, Mukta) into the app instead of loading them from jsDelivr, so the first open works offline.
- Final app icon and store screenshots (the icon in `web/public/icon.svg` is a first pass).
- Privacy policy (stores the chosen name, scores and push token, nothing else).
- Replace the placeholder AdMob unit IDs in the native wrapper.

## Design notes

Visual world: an Indian kitchen floor. Red-ochre floor with tile joints and paper grain, steel tiffins, Kashmiri hand-painted enamel tiffins, brass urli, kolam tiles in red, green and black oxide, a wooden manai, an ammi grinding stone and Sivakasi-style "HOP BRAND" matchboxes. The player is a small figure in a white veshti with a gold border, a kumkum-red shirt and a turmeric towel.

References: Tencent's Jump Jump (core mechanic only), Ordia (Apple Design Award, one-finger drag-and-release, portrait one-handed play), stitch. (Apple Design Award, calm play that works across generations), Wordle (one shared daily puzzle, shareable result), plus real hand-painted Kashmiri enamel tiffins and brass tiffin carriers for colours.

Type: Rozha One for display (it has the feel of Indian print signage), Mukta for body text. No gradients, glows, sparkles or emoji icons. Icons are hand-drawn SVG.
