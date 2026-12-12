# True Thrills 0.9.3 — what changed after 0.9.2

> English version of the original Russian record. The original text: [`docs/releases/RELEASE-0.9.3-RU.md` at commit 7a10ef6](https://github.com/Mrdjdark777-gif/Mrdjdark777-/blob/7a10ef6/docs/releases/RELEASE-0.9.3-RU.md).

Updated on 8 October 2026: the first part covers up to 5 October (commit
`3f29b2d`); the sections "After the release" onward cover up to 9 October.
Branch `design/six-screens`. The base is release 0.9.2
(`docs/releases/RELEASE-0.9.2.md`). Everything below comes from the code and the
check runs; what was not checked on the owner's real phone is listed in the
last section.

## Versions (as of 8 October)

| Part | Version | Where |
|---|---|---|
| Site and app (server) | branch `design/six-screens`; the owner updated the server to `7668a7a` and checked the input console, stories and the catalogue there | update — `TrueThrills-Obnovit.ps1` / `server/update-safe.sh` |
| Android | 0.9.4, versionCode 24, targetSdk 36 | on the site, `public/app`: put there by Build Android APK with `publish=true` (run 37772138737). The earlier 0.9.3 was run 37304814328 |
| Windows (studio) | 0.9.3 | GitHub Actions → Build Windows EXE, run 37304817211 (commit `8cc2d00`) |
| Database migrations | up to 0011 (`audio_category`) | applied by the update script |

The "Get the app" link serves the 0.9.4 APK from `public/app`.

## Home page (phone)

- **A 1800×840 (15:7) poster** uploaded separately: Studio → "Home page
  poster", where you also choose what a tap opens (type "Audio / Video /
  Story" and the episode; audio shows its type in the list). Shown full width,
  whole, uncropped, right under the logo, top corners rounded. Keep the
  essential within 90–1710 by width and 200–780 by height, top corners empty
  (type label and "…").
- **The button under the poster** is "Listen" or "Continue · 1:29"; the progress
  bar under it was removed by the owner's decision.
- **The "New" carousel** is an Embla drum: it loops even with two to seven
  episodes, the selected card in the centre, a haptic click per card, tilting
  the phone shifts the cards slightly. The "All" button was removed.
- **The support block** got new copy ("Behind every story is work." /
  "Support helps make new True Thrills episodes."); above the social links,
  "Beyond the app". The home background is plain, without the grid (at the
  time).

## The "Audio", "Video", "Stories" sections

- **One header for three sections** (`components/studio/voice-header.tsx`),
  serif, a turquoise dot; the subtitle as a column at the right edge, centred
  on the heading's height. The subtitle line breaks are in the dictionary.
- **Search and sort** on one line ("Newest first / oldest first").
- **Cards** look the same in all three sections: a 4:5 cover on the left, type
  and date, a title of up to two lines, a description, "Listen / Watch / Read"
  and "Share". Card height is computed from the screen height: three cards per
  screen (checked at 388×758 — the owner's screen — 360×780, 390×844, 412×860,
  430×932); on a short screen the description takes one line.
- **Audio type** — a new field (`posts.audio_category`): audio story, podcast or
  music. In the studio the choice is mandatory when publishing; old records
  without a type open with a request to choose. The labels on cards, the
  carousel and the poster come from the record.

## Player

- **Portrait**: the cover whole, in its own proportion, between the top buttons
  and the title, with rounded corners; the background is its blurred copy.
  Before, the image was stretched into a frame of another proportion and lost
  up to 18% of its height.
- **Landscape**, after YouTube Music: the cover full screen, a small title top
  left, "−15 / ▶ / +15" in the centre, speed and timer at the sides, the track
  at the bottom; no description over the image. Tapping empty space hides all
  controls — only the cover stays; the next tap brings them back.
- **Sound**: an uploaded file reaches the listener byte for byte, without
  re-encoding (checked on MP3 320 kbit/s, 24-bit WAV, FLAC, M4A, Opus —
  `tests/integration/api-integration.mjs`). The Android player declares the
  sound as music, not speech: on some phones "speech" switched on voice
  processing. That is in APK 0.9.3.

## Live

- At rest the captions are denser; the bottom "Share" is gone (it repeated the
  header button).
- New copy for "Live archive", "Support the stream" and the support window.
  Long captions wrap instead of being cut.

## Reader, tablet, phone in landscape

- A phone in landscape and a tablet up to 15 inches show the same app as a
  phone in portrait (the phone layout, enlarged), respecting the camera cutout.
- The reader in landscape is a two-page spread or one page (setting
  "Landscape: two pages / one page"), full screen, book margins.

## PC studio

- "Home page poster" saves on the first try: before, the form reset the chosen
  type and episode on every data refresh (every 15 seconds and after the
  file-picker window), and the poster saved "every other time" or on the wrong
  episode.
- Audio type when publishing; "Audio" instead of "Podcast" in the poster form.

## Maintenance

- One-click server update (`TrueThrills-Obnovit.ps1` → `server/update-safe.sh`):
  git progress is no longer printed as a red block; `.next` is cleared before the
  build.
- The covers guide: `docs/design/COVERS.md`.

## Checks

- `npm test` — the build and 42 suites (`test:guards`, `test:unit`,
  `test:integration`) at the time; `tests/guards/suite-complete.mjs` makes sure
  every file sits in its folder and runs from that folder's script.
- Browser: `tests/browser/section-catalogs.mjs` (three sections at five screen
  sizes: header, subtitle centring to the pixel, three cards per screen, 4:5
  covers, the player in portrait and landscape, tapping the cover, the support
  and live copy, the poster under the logo), `tests/browser/hero-poster-form.mjs`
  (the poster in the studio on a slow network, two posters in a row),
  `tests/browser/audio-category.mjs` (the audio type from studio to listener).
- `npm run test:design` — screenshots and the layout lock
  `tests/fixtures/layout-lock.json` (re-taken only for a deliberate change to
  the phone, noted in the commit).
- `npm run test:phones` — 283 screens: nine phones, portrait and landscape,
  rotations, four languages, the PC studio.
- New checks are run by mutation: the code is broken on purpose to make sure
  the check names the breakage.

## After the release: live quality, recording length, external audit (6 October)

- **Live and recording at 320 kbit/s**: Opus 320 from the PC, AAC 320 on the
  server for listeners and the archive, the studio's draft recording Opus 320
  (commit `71369d0`).
- **Audio limit 300 MB** instead of 80 (`lib/audio-limits.ts`, one value for
  the studio, upload, server and player): about 2 h 10 min at 320 kbit/s. A
  studio recording stops at 290 MB (about 2 h 6 min); before, at 320 kbit/s it
  stopped after 33 minutes. A 90-minute MP3 320 (about 216 MB) uploads; WAV and
  FLAC of that length do not — they are several times larger. nginx on the
  server gets a 320M limit during the update (`server/install-operations.sh`;
  if nginx rejects the change, the previous value stays).
- **The external audit's patch was carried over** (base `71369d0`, all 8 files
  matched by SHA-256): the live archive no longer hides further pages when all
  records are in one source; downsized covers are not lost on concurrent
  requests; the storage-path check works on Windows too; `source-map-js` 1.2.2;
  GitHub web checks also run on `design/six-screens`; a new check
  `tests/integration/audit-regressions.mjs` (three mutations caught).
- **Node pinned to 22** (`engines: >=22.13.0 <23`): the server installs on
  Node 22, and all checks pass on it. The Next.js crash with better-sqlite3 the
  audit saw on Node 24 did not reproduce on this version.

## Follow-ups from the audit (6 October, evening)

- **Input console in the studio**: source, channel, device at full width, low
  cut; no explanatory paragraph. Changing the device or channel with the input
  open reconnects it; during a recording or stream the input does not change.
- **Request body limits** (`lib/server.ts`: `readText`/`readJson`): sign-in,
  notifications, statistics — 16 KB (statistics 2 KB), live — 64 KB, library —
  16 KB, author — 1 MB (a story up to 150,000 characters). The body is read as a
  stream and cut at the limit; response 413.
- **Upload content checks** (`lib/media-check.ts`): audio — ffprobe (the file
  must have an audio track), cover — sharp (JPEG/PNG/WebP/GIF, no more than
  80 Mpx). On failure the file is deleted and the studio shows a clear error.
- **A light catalogue**: the `/api/library` list carries only the start of
  stories (`excerpt`, 160 characters); the whole story comes from
  `/api/library?id=…` when it is opened for reading or editing. The story editor
  does not open without the text — saving cannot erase it.
- **Android 0.9.4 (versionCode 24)**: targetSdk and compileSdk 36, build plugin
  8.10.1, Gradle 8.11.1. "Back" on Android 13+ through OnBackInvokedCallback
  (on Android 16 with targetSdk 36 `onBackPressed` is no longer called); on 12
  and older as before.
- **APK to the site from GitHub**: the Android build with `publish=true` puts
  the APK into `public/app`, updates `lib/app-release.ts`
  (`tools/dev/set-app-release.mjs`), checks `tests/unit/app-release.mjs` and
  commits to the branch.
- Checks: `tests/integration/body-limits.mjs`,
  `tests/integration/library-light.mjs`, `tests/browser/story-text.mjs`,
  `tests/browser/audio-pult.mjs`, new assertions in
  `tests/integration/api-integration.mjs` and `tests/unit/back-stack.mjs`; each
  run by mutation.
- **On a device**: the owner installed 0.9.4 on his phone and reported that
  everything works. Other phones and Android 16 were not checked.
- The first publication of 0.9.4 to the site failed: `git rm` removed the
  `public/app` folder together with the only old APK, leaving nowhere to copy
  to. Fixed (`mkdir -p` before copying), the step was run end to end on a copy
  of the branch.

## PC site — "Sound Studio" (8 October)

The owner chose concept A of two mock-ups. A listener on a PC with a mouse
(window from 1024 px) gets their own shell; phones and touch tablets stay as
before. The first version had a left side menu, a global search, shelves per
section and a full-width player bar; it was then reworked on 12–14 October —
see `docs/design/DESKTOP-REDESIGN.md` for the current state. Check:
`tests/browser/desk-layout.mjs`.

## Surfaces, the PC site from remarks, repository order (9 October)

**Separation.** A new check, `tests/browser/surfaces.mjs`: eight surfaces × six
sections (the contract is `docs/design/SURFACES.md`). It found, and these were
fixed:
- the reader did not close on Escape;
- the video window did not close on Escape: focus went into the YouTube player;
- in the PC catalogue "Share" stuck out of the card;
- for the author on a phone "Pin" and "Delete" went off the edge of the screen;
- in the Windows program the footer offered to download the app.

**PC site** — from the owner's screenshots: no build number on "Get the app";
the support card left the menu; "Get the app" became a visible card with a
button and a QR code (`qrcode-generator`, MIT; the code is built in the browser
from the site address); YouTube and TikTok as plates with logos; the first
screen of the home page fits the window height; in the studio a third column,
"Cover for the PC site", 4:1, exactly 2400×600, shown whole (`heroWide`,
`/api/cover?id=hero-wide`, covered by media cleanup).

**Repository order:**
- server code in `server/`, Windows programs in `tools/windows/`, tools in
  `tools/dev/`;
- `scripts/` keeps only forwarders: the owner's old update program and the
  server timers call the old paths;
- checks in `tests/unit|integration|browser|sweeps|guards`, documents in
  `docs/owner|releases|operations|audits|legal|design`;
- the root holds only the README (the repository map), CLAUDE.md, LICENSE and
  configuration.

New guards: `tests/guards/compat-shims.mjs` (old paths still work) and
`tests/guards/doc-links.mjs` (links and paths in documents are alive). The
default branch for updates and CI is `design/six-screens`.

## What remained and was not checked

- The Windows program's code did not change since 2 October — in 0.9.3 only the
  number changed; all studio changes come from the server.
- What the owner sent screenshots of was checked on his phone; the rest by
  automated browser checks, not on a device.
- The community stays off until the studio has the data controller and the
  contact address filled in (filled in on 11 December 2026; switching it on is
  still the owner's separate decision).
