# Hold & Hop

A one-finger daily jumping game. Press and hold to charge, let go to hop a little roly-poly doll across steel tiffins, brass urlis, carrom boards, tablas, painted trunks and Athangudi tiles. Everyone gets the same course each day (new one at 7pm IST), so families can compete fairly in their own WhatsApp groups.

## What's in here

```
shared/sim.js        Game rules. Runs in the app AND on the server (anti-cheat replay)
web/                 The game (plain HTML5 canvas, no dependencies)
  src/game.js        Drawing, animation, input, the three looks
  src/main.js        Screens and app flow
  src/audio.js       All sounds, made with WebAudio (no audio files)
  src/api.js         Talks to the Worker, falls back to offline
  src/ads.js         Ad rules + native AdMob bridge
  src/share.js       WhatsApp share card
  src/style.css      All the UI styling
  fonts/             Baloo 2, Mukta, Rozha One (Latin subsets, SIL Open Font License)
  build.mjs          Builds web/dist/index.html (one file, fonts included)
worker/              Cloudflare Worker + D1 + KV backend
test/                node test/sim.test.mjs, node --no-warnings test/worker.test.mjs
```

## Run it locally

```bash
node web/build.mjs          # makes web/dist/
npx serve web/dist          # or any static server, then open on your phone
npm test
```

Without the backend the game runs in offline mode. Daily course, practice, scores and settings still work, and scores stay on the phone.

## How it plays

- Hold time x speed = jump distance (0.003 units/ms, max 1.6 s). Steady Mode is slower (0.0021, max 2.3 s).
- Land on the next object: +1. Land in the centre (within 0.2 units): +2, then +4, +6... up to +32 for a perfect streak.
- A perfect landing blooms a rangoli on the floor around the object. It starts as white kolam lines, fills with colour powder from a streak of 3, and gets a ring of dots from 6. That's the signature moment.
- The doll wobbles like a Thanjavur roly-poly when it lands.
- Red radio and puja plate: stay 2 s on them for +15 / +10. A ring on the floor fills while you wait.
- Objects shrink and gaps grow over the first 160 hops. The floor colour changes every 10 hops.
- One "keep going" per run, after a rewarded ad.
- A new best score gets a shower of marigold petals.

## Design

**The world:** bright colour floors with the things from an Indian home sitting on them like toys. The objects are an Athangudi tile (4 colourways), a Sivakasi "HOP BRAND" matchbox, a carrom board with coins, a painted steel trunk, a steel tiffin, a hand-painted enamel tiffin, a brass urli with floating flowers, a tabla, a red transistor radio and a puja plate with a lamp. The player is a roly-poly doll with a hair bun and a string of jasmine.

**Three looks** (Settings > Look), same game underneath:

| Look | Floor | Shading | Type |
|---|---|---|---|
| Colour (default) | Teal, coral, sky, pink, green, lilac. Changes as you go | Soft shadows, smooth metal | Baloo 2 |
| Clean | One quiet warm grey, like a product photo | Soft shadows, red kolam lines | Baloo 2 |
| Print | Flat yellow, red, teal, pink, like a matchbox label | Ink outlines, halftone dot shadows | Rozha One |

**Type:** Baloo 2 (Ek Type) for titles, numbers and buttons. It is chunky and friendly, and has matching Tamil (Baloo Thambi 2) and Hindi versions for later. Mukta for reading text.

**Screens:** the home screen is the game itself, with the doll playing a demo course behind the title. Buttons sit in the thumb zone at the bottom. Game over is one white sheet with the score, a preview of the share picture, and three clear actions.

**References borrowed from:** Jump Jump (the core mechanic, clean stage, soft shadows), Crossy Road (the home screen is the live game), Monument Valley (flat colour fields that change through the journey), Wordle (one shared daily puzzle with a shareable result), and real objects: Athangudi tiles from Chettinad, Thanjavur roly-poly dolls, Sivakasi matchbox labels, an urli with floating flowers.

**Not used:** diagonal gradients, glows, sparkles, emoji icons, Inter / Poppins / Montserrat. Icons are hand-drawn SVG. The floor has a soft pool of light under the scene and a little paper grain, nothing else.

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

The app sends every jump as `[holdMs, waitMs]` (and `'c'` for the one continue). The Worker rebuilds the course from the secret daily seed and replays it with the same `shared/sim.js`. Fake scores, jumps after a fall, extra continues, runs for closed courses and runs longer than the course has been open are all rejected. Seeds come from an HMAC with `SEED_SECRET`, so tomorrow's course can't be worked out early. The home screen demo always plays a fixed demo course, never today's.

What it can't stop: a bot that reads the course on the phone and sends perfect hold times. If that becomes a problem, flag runs where more than about 95% of jumps are perfect, or where hold times are too regular, and keep them off the All India board.

### Push notifications

- 7pm daily: the cron sends one message to the FCM topic `daily`. The app subscribes to that topic when the user turns on "Remind me at 7pm".
- "Velu just beat you": sent to group mates who were just overtaken, at most once per person per day.

## Sharing

"Send to WhatsApp" is a plain `wa.me` link, so it works everywhere. Where the phone has a share sheet (Android Chrome, the wrapped app), the share picture goes along with the message. Group invites work the same way, with `/?g=CODE` on the end of the link.

## Android / iPhone app

The game is a web app, so wrap it with **Capacitor** (recommended, gives AdMob and push) or a **TWA** (Bubblewrap, Play Store only, no AdMob).

```bash
npm i @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap init "Hold & Hop" com.yourname.holdnhop --web-dir web/dist
npm i @capacitor-community/admob @capacitor-firebase/messaging @capacitor/haptics @capacitor/share
npx cap add android && npx cap add ios
```

Set `window.HH_API_BASE = "https://holdnhop.app"` before the game script in the wrapper so the API calls go to the Worker, and expose this bridge:

```js
window.HHNative = {
  showRewarded: () => Promise<boolean>,   // AdMob rewarded, true if they earned it
  showInterstitial: () => Promise<void>,  // AdMob interstitial
  share: (text, imageDataUrl) => void,    // native share sheet with the picture
  setDailyReminder: (on) => Promise<void>,// subscribe / unsubscribe FCM topic "daily"
  getPushToken: () => Promise<string>,    // FCM token for "you got beaten" pushes
};
```

Ad rules are in `web/src/ads.js`: no banners during play, rewarded only when the player taps "Watch an ad, keep going", interstitial only every 3rd game over when leaving the game-over screen.

## Before launch

- Final app icon and store screenshots (`web/public/icon.svg` is a first pass in the new look).
- Privacy policy (stores the chosen name, scores and push token, nothing else).
- Replace the placeholder AdMob unit IDs in the native wrapper.
- Tamil and Hindi text, with Baloo Thambi 2 and Baloo 2's Devanagari.
