# Hold & Hop

A one-finger daily jumping game. Press and hold to charge, let go to hop a little Thanjavur doll across steel tiffins, brass urlis, carrom boards, tablas, painted trunks and Athangudi tiles. Everyone gets the same course each day (new one at 7pm IST), so families can compete fairly in their own WhatsApp groups.

## What's in here

```
shared/sim.js        Game rules. Runs in the app AND on the server (anti-cheat replay)
web/                 The game (plain HTML5 canvas, no dependencies)
  src/game.js        Drawing, animation, input, the three looks
  src/doll.js        The three dolls: Bommi, Raja, Appu (bodies, faces, arms)
  src/main.js        Screens and app flow
  src/audio.js       All sounds, made with WebAudio (no audio files)
  src/api.js         Talks to the Worker, falls back to offline
  src/ads.js         Ad rules + native AdMob bridge
  src/share.js       WhatsApp share card
  src/style.css      All the UI styling
  fonts/             Baloo 2, Mukta, Rozha One (Latin subsets, SIL Open Font License)
  art/               logo.png (the logo, as Dinesh made it) and logo-title.webp (made from it)
  build.mjs          Builds web/dist/index.html (one file, fonts and logo included)
  tools/             make-logo.py, only needed when the logo changes
worker/              Cloudflare Worker + D1 backend (live, see Backend)
android/             The Android app (WebView shell, share, reminder, AdMob)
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

- Hold time x speed = jump distance (0.003 units/ms, max 1.6 s). Steady Mode is slower (0.0021, max 2.3 s). A ring under the doll grows while you hold.
- **Every hop is different.** The next object can be right next door or far away (gap 0.14 to 1.5 units at the start, up to 2.0 later), and big or small (half-width 0.5 to 0.86, shrinking to 0.4 to 0.66). If the new distance comes out close to the last one, it is rolled again, so two similar distances in a row only happen about one hop in five.
- Land on the next object: +1. Land in the centre (within 0.2 units): +2, then +4, +6... up to +32 for a perfect streak.
- A perfect landing blooms a rangoli on the floor around the object, with a puff of marigold petals and a ring racing outward. It starts as white kolam lines, fills with colour powder from a streak of 3, and gets a ring of dots from 6. That's the signature moment.
- The doll wobbles like a Thanjavur roly-poly when it lands, its head nods on for a second after, and it leaves a dotted trail in the air.
- Red radio and puja plate: stay 2 s on them for +15 / +10. A ring on the floor fills while you wait.
- The floor colour changes every 10 hops.
- Medals by score: Iron 25, Copper 75, Brass 150, Silver 300, Gold 500. Game over shows the medal and how far the next one is.
- The home screen shows the last seven days and your streak.
- One "keep going" per run, after a rewarded ad.
- A new best score gets a shower of marigold petals.

## The logo

The logo is one picture, `web/art/logo.png`, made by Dinesh (28 Dec 2026): Bommi, Raja and Appu peeking over the words HOLD & HOP, with a tile under them. It is used exactly as it is. Nothing is redrawn.

`python3 web/tools/make-logo.py` (needs pillow, numpy, scipy) makes every size from that one file:

- **App icon, whole picture:** `web/public/icon-192.png`, `icon-512.png` and the Android `mipmap-*/ic_launcher.png`.
- **Android adaptive icon** (Android 8 and up, where the launcher cuts icons into a circle or rounded square): the logo lifted off its teal backdrop and sized so a round launcher never cuts it (`drawable-xxxhdpi/ic_launcher_fg.png`), over the same teal (`icon_bg` in `colors.xml`).
- **Home screen title:** the same lifted-off logo as `web/art/logo-title.webp`. The build puts it inside the page.

To change the logo, replace `web/art/logo.png` with a square picture and run the script.

## The tutorial

The first time someone taps Play (or Practice), they get five hops before the real game, and the five cover every distance there is: close, a bit farther, far, right next door (gap 0.14, the smallest the game uses) and the farthest (gap 2.0, the biggest). The plates are all one size, so the only thing that changes is how long you hold.

- A card at the top talks you through each hop in plain words and shows which of the five you are on.
- For the first three hops a dot slides out as you hold and shows where the doll would land. It turns green on the next plate and the card says "Let go now!". Past the plate it turns red.
- The last two hops have no dot, like the real game.
- Nobody loses. After a miss the doll drops back on the same plate, the card says whether it fell short or went too far, and the dot comes back for that try.
- "Skip" is always there. The tutorial can be played again from Settings, under How to play.

The course is `makeLesson()` in `shared/sim.js`. It is fixed, it never reaches the server, and the daily course code is untouched.

## Staying smooth on slow phones

The first APK lagged on a real phone, so the drawing was rebuilt around three ideas:

1. **The floor is CSS, not canvas.** Floor colour, the tiled pattern, the pool of light and the paper grain are plain layers behind and above a see-through canvas. The phone slides the tile layer by itself. The canvas never repaints the whole screen.
2. **Draw once, stamp many times.** Every object, the doll, each rangoli, each shadow and each bit of floating text is drawn one time into a small picture and then stamped each frame. Only the one object being squashed is drawn the long way. Soft shadows are drawn at a third of the size and stretched. The next object is drawn ahead of time, in a quiet moment after a landing.
3. **It watches itself.** If frames stay slower than about 40 a second for 2.5 seconds, the drawing resolution steps down (2x, 1.5x, 1x) and finally the grain and light layers switch off.

Measured in a slow-phone simulation (4x slower CPU, no graphics chip): about 10 frames a second before, 40 to 50 after. In the Android app, ads now load a few seconds after launch and at game over, not during play.

## Design

**The world:** bright tiled floors (big mosaic tiles with a small dark stud where four meet, like old Indian homes) with the things from an Indian home sitting on them like toys. The objects are an Athangudi tile (4 colourways), a Sivakasi "HOP BRAND" matchbox, a carrom board with coins, a painted steel trunk, a steel tiffin, a hand-painted enamel tiffin, a brass urli with floating flowers, a tabla, a red transistor radio and a puja plate with a lamp.

**Three looks** (Settings > Look), same game underneath:

| Look | Floor | Shading | Type |
|---|---|---|---|
| Colour (default) | Teal, coral, sky, pink, green, lilac. Changes as you go | Soft shadows, smooth metal | Baloo 2 |
| Clean | One quiet warm grey, like a product photo | Soft shadows, red kolam lines | Baloo 2 |
| Print | Flat yellow, red, teal, pink, like a matchbox label | Ink outlines, halftone dot shadows | Rozha One |

**Type:** Baloo 2 (Ek Type) for titles, numbers and buttons. It is chunky and friendly, and has matching Tamil (Baloo Thambi 2) and Hindi versions for later. Mukta for reading text.

**The dolls** (`web/src/doll.js`): the first doll was a plain red egg with two dots for eyes, and it was too basic. Now there are three to pick from in Settings.

- **Bommi**, the dancing doll: pink silk skirt with a green pleated fan and a gold border, jasmine and kanakambaram round her bun, a pendant on her forehead, jhumkas that swing.
- **Raja**, the king from the old roly-poly pair: gold crown over a purple turban, pearls, a green sash, a curled moustache.
- **Appu**, a temple elephant calf: gold forehead piece, marigold garland, festival cloth on his back. His trunk goes up when things go well.

Each one is built from parts so it can act. The head sits on a spring and nods after every landing, the way a real thalaiyatti bommai does when you tap it. The eyes follow the next thing to land on and glance at you now and then. They blink. The arms go up in the air and on a perfect landing, and push down while you hold. There are five faces: calm, blink, happy, squeezing with effort, and "oops" when a jump is going to miss.

For speed, the body and the five faces are each drawn once and stamped. Only the arms, the dark of the eyes and the earrings are drawn fresh each frame, and those are a few strokes.

**Screens:** the home screen is the game itself, with the doll playing a demo course behind the logo. Under it sits the week strip: the last seven days, each with that day's high score under it, your streak, and a Calendar button. Tapping a day or Calendar opens a month calendar of your own scores (high score and medal per day, daily course and practice best, games played, perfect landings), kept on the phone for about a year. Buttons are in the thumb zone at the bottom. While playing, the score is lettered the same way and a chip shows the perfect streak. Game over is one white sheet with the score, the medal and its progress bar, a preview of the share picture, and three clear actions. Settings and Leaderboard open as a white sheet under a strip of floor, with the doll standing on the edge.

**References borrowed from:** Jump Jump (the core mechanic, clean stage, soft shadows), Crossy Road (the home screen is the live game), Monument Valley (flat colour fields that change through the journey), Wordle (one shared daily puzzle with a shareable result), and real objects: Athangudi tiles from Chettinad, Thanjavur dolls (the nodding dancing doll, the roly-poly king and queen pair, the way they are hand-painted in bright colours), a Bharatanatyam costume with its pleated fan, a temple elephant's nettipattam, Sivakasi matchbox labels, an urli with floating flowers.

**Not used:** diagonal gradients, glows, sparkles, emoji icons, Inter / Poppins / Montserrat. Icons are hand-drawn SVG. The floor has a soft pool of light under the scene and a little paper grain, nothing else.

## Backend (Cloudflare, live)

**Live at https://holdnhop.dineshvelu35.workers.dev** on the Cloudflare account dineshvelu35@gmail.com (a7470131a1f87bd4c5efa6c4b7a4e7ad), Workers Free plan. That is the only account the Cloudflare connection could see, so it is not the "Personal Stuff" account the project normally uses (Trustora runs on the same one).

- Worker `holdnhop`: the API, plus the page a group invite link opens (`/?g=CODE`, "Open in Hold & Hop" hands the code to the app through `holdnhop://join?g=CODE`, "Get the app" goes to `APP_LINK`).
- D1 `holdnhop` (6daf4721-03ab-436a-bf74-7336444fd4cb, APAC), tables from `worker/schema.sql`.
- No KV: short-lived things (top 100 lists, the Firebase token) use the free Cache API (`worker/src/cache.js`), so the free plan's KV write limit can't break the leaderboard.
- Secret `SEED_SECRET` was made at random on Cloudflare and never written down. Keep it: changing it changes every future course. Redeploy with `keep_bindings` or wrangler, which leave secrets alone.
- Cron `30 13 * * *` (7pm IST) sends the daily push once `FCM_SERVICE_ACCOUNT` is set. Without it, it does nothing.
- The app finds the server through `web/server.json` (built into the page as `window.HH_API_BASE` / `window.HH_SHARE_BASE`). Empty it to build an offline-only game.

To deploy again from a computer:

```bash
cd worker
npx wrangler login                     # as dineshvelu35@gmail.com
npx wrangler d1 execute holdnhop --remote --file=schema.sql   # safe to re-run
npx wrangler deploy
```

`wrangler.toml` has no `[assets]` on purpose for now: the game files aren't served from the Worker yet, the Android app carries its own copy. To serve the web game too, add back `[assets] directory = "../web/dist"` with `binding = "ASSETS"` and `run_worker_first = ["/api/*"]`; the Worker hands every non-API path to it when it's there.

### API

| Method | Path | What it does |
|---|---|---|
| GET | /api/today | Today's day key, seed, course number |
| POST | /api/players | `{name}` -> `{id, token, name}` (no sign-up, the token stays on the phone) |
| PATCH | /api/players/me | Change name |
| PUT | /api/players/me/push | Save the FCM token |
| POST | /api/runs | `{day, steady, events}`. The server replays the run and stores the real score |
| GET | /api/leaderboard?scope=group\|country\|global&period=day\|all&code=&country=&day= | Top 100 + your rank. `scope=country` is one country (the `country` you pass, else where the request comes from, from Cloudflare's `cf.country`); players keep the country they last played a daily course from. `scope=global` is everyone, shown as "Everyone". `period=day` is one course (the Today tab), `period=all` is everyone's best daily course score ever, with the day it was made (the All time tab, from the `best_scores` table) |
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

In a browser, "Send to WhatsApp" is a plain `wa.me` link, so it works everywhere. In the Android app it opens WhatsApp with the score picture attached. The message ends with a link only when there is a real one: the group link once the server has a web address, otherwise the app's download link (`shareLink` in `android/gradle.properties`).

## Android app

`android/` is a small native app (Java, no frameworks) that runs the game in a WebView from files inside the APK. So the game works with no internet.

- **Package:** `com.superapps.holdandhop` (test builds add `.debug`, so they install next to the Play Store app)
- **minSdk 24, targetSdk 36**, Android Gradle Plugin 8.11.1, Gradle 8.14.3, JDK 17
- **Version:** 1.5.0 (versionCode 9), set in `android/app/build.gradle.kts`

What the native side adds, through `window.HHNative`:

| In the game | On the phone |
|---|---|
| Send to WhatsApp | Opens WhatsApp directly with the score picture and the message (other apps through the share sheet if WhatsApp is not installed) |
| Remind me at 7pm | One local notification a day at 7pm India time. No server needed. Survives a reboot |
| Watch an ad, keep going | AdMob rewarded ad. The button hides when no ad is loaded |
| Every 3rd game over | AdMob full screen ad |
| Back button | Closes the open screen first. Mid-run it asks twice |
| Status bar and gesture bar | The game draws edge to edge and keeps its buttons clear of both |

### Getting an APK

Every push to `main` builds on GitHub Actions (`.github/workflows/build.yml`):

- Test APK, always the newest: https://github.com/dineshvelu35-sketch/Hold_and_Hop/releases/download/latest/HoldAndHop.apk
- The same files sit on the `builds` branch: `HoldAndHop.apk` and `HoldAndHop-release-unsigned.aab`
- If a build fails, its log goes to the `build-log` branch

Test APKs are signed with `android/debug.keystore` (a throwaway test key that is in the repo on purpose), so a new one installs over the old one.

To build on your own computer (needs Node, JDK 17 and the Android SDK):

```bash
npm run android                     # builds the game and copies it into the app
cd android && ./gradlew assembleDebug
# android/app/build/outputs/apk/debug/app-debug.apk
```

### For the Play Store

1. Make an upload key and keep it out of git. Put its details in `android/keystore.properties`:
   ```
   storeFile=signing/holdandhop-upload.jks
   storePassword=...
   keyAlias=upload
   keyPassword=...
   ```
2. Put the real AdMob ids in `android/gradle.properties` (app id, rewarded unit, interstitial unit). Debug builds keep using Google's test ads.
3. Change `shareLink` in `android/gradle.properties` to the Play Store link.
4. `./gradlew bundleRelease`, or sign the unsigned AAB from the `builds` branch with jarsigner.

### iPhone

Not built yet. The same `web/dist/index.html` can go inside a WKWebView app that provides the same `window.HHNative` methods.

## Before launch

- Test the APK on real phones (share to WhatsApp, the 7pm reminder, ads, back button, small and large screens).
- Store screenshots.
- Privacy policy (AdMob data, plus the chosen name and scores once the leaderboard server is on).
- Real AdMob ids, upload key, Play listing.
- Tamil and Hindi text, with Baloo Thambi 2 and Baloo 2's Devanagari.
