# True Thrills — the complete project description

For a person or an AI seeing the project for the first time. First written
from the code on 13 September 2026, brought up to date on 12 December 2026.
If anything here disagrees with the code, the code is right.

---

## 1. What it is

The channel author's own platform for True Thrills: podcasts, stories, links to
videos and live audio streams. Not a service for many authors: one owner, one
channel, everyone else listens.

Rules set by the owner, not to be reconsidered without his word:

- **All content is free.** There is no paid access and none is planned. Money
  comes only from voluntary donations (Boosty and PayPal); the button leads
  outside.
- **No listener accounts.** There is no registration. Listening progress,
  hidden cards and the notification subscription live on the device itself.
- **Our own server, no third-party clouds.** File storage, the database and
  delivery are on our own VPS. Nothing goes to outside services except Firebase
  for push delivery on Android.
- **Budget.** The existing free VPS is used; there are no new recurring costs
  (see `docs/operations/COSTS-AND-SECURITY.md`).

---

## 2. What it is made of

| Part | Technology | Where it lives | For whom |
|---|---|---|---|
| Server and web interface | Next.js 16.4.5, React 19.2.6, TypeScript, Tailwind 4 | Ubuntu 24.04 on an ARM VPS, `/opt/truethrills` | everyone |
| Listener app | Java, WebView + Media3/ExoPlayer 1.5.1, FCM | Android, minSdk 26, targetSdk 36 | the audience |
| Author studio | C++ / WebView2 | Windows | the owner |
| Live worker | Node + FFmpeg, a separate systemd process | the same VPS | the system |

Both native clients are **shells around the same web interface**. All layout
and screen logic is one, on the server. The native part adds what a browser
cannot do: background audio, notifications, capturing sound on the PC.

**Background playback works for sound — podcasts and live streams.** They are
played by the native Media3 player with its own MediaSessionService, so sound
continues with the screen locked and is controlled from the notification
shade. Video does not work this way and is not claimed to: the "Video" section
is embedded links to platforms (YouTube, Rutube, VK, TikTok); they play in an
iframe and follow their platform's rules. `allow="picture-in-picture"` on an
iframe is not the same as system PiP for the whole shell.

Background playback for **our own** video files is technically possible with
the same Media3. For YouTube it is not: its developer terms explicitly forbid
hidden background playback and separating the audio. That is a contractual
restriction, not a lack of effort, and it must not be worked around.

Practical consequence: **an interface change does not need a new app build.**
The APK is rebuilt only when native code changes (player, notifications, the
bridge). Current versions: site 0.9.3 (`package.json`), Android 0.9.4
(versionCode 24), Windows studio 0.9.4 (`desktop/client.rc`). The numbers
differ on purpose: a version means "this code", not "this day".

---

## 3. Server

### Stack

Next.js (App Router, Turbopack) → SQLite through drizzle-orm 0.45.2 and
better-sqlite3. The database file and storage are on disk; the paths are set in
`.env`. In front, nginx with a Let's Encrypt certificate proxies to
localhost:3000.

### API routes (`app/api/`)

| Route | What it does |
|---|---|
| `auth` | owner sign-in by password, session cookie |
| `library` | list of publications, create and edit, channel settings, donation and platform links |
| `audio` | streaming audio upload, delivery with Range support |
| `cover` | upload and delivery of covers for episodes, live streams and channel design |
| `peaks` | precomputed waveform of an episode (computed by the worker off the request path) |
| `live` | start and stop a stream, status, heartbeat, listener count |
| `live-stream` | receiving audio chunks from the studio, delivering the HLS playlist and segments |
| `notifications` | notification subscription, category settings |
| `community` | listener profile and live comments — switched off (see `docs/legal/LEGAL.md`) |
| `usage` | anonymous counters for the author |
| `prompter` | the author's prompter: scripts and the shared position of two screens; owner only, reads included |
| `health` | liveness check for monitoring |

### Tables (`db/schema.ts`, 14 migrations in `drizzle/`, 0000–0013)

- `posts` — publications: `kind` (podcast / video / story), title, description,
  text, `audio_key`, `video_url`, cover, duration, `published`.
- `broadcasts` — live streams: title, owner, heartbeat, whether active, cover.
- `live_recordings` — the recording of a stream: state (`receiving` →
  `closing` → `processing` → `ready` / `failed`), next chunk number, size,
  playlist, id of the created episode.
- `peers` — connected stream listeners, by heartbeat.
- `push_subscriptions`, `push_events`, `push_outbox` — devices, events and the
  notification delivery queue.
- `settings` — key-value pairs: owner, donation links, platforms, channel
  design.
- `rate_limits` — attempt counters (sign-in protection).
- `audio_peaks` — waveform data (migration 0009).
- `prompter_scripts` — the author's prompter scripts, never public (migration
  0013).

### Protection

Sign-in uses the owner's password from `.env`, then a signed cookie
(`lib/auth.ts`). Every modifying request goes through `requireOwner`, which
checks both the session and the Origin (`lib/server.ts`). Drafts are available
to nobody but the owner. File keys cannot be guessed: UUIDs. Further
protections: `docs/operations/COSTS-AND-SECURITY.md`.

---

## 4. Live streaming — the whole path of the sound

This is the most complex part of the system, and it is built this way on
purpose.

1. **The PC studio** takes sound from the mixer, cuts it into 2-second chunks
   (WebM/Opus, 320 kbit/s) and sends them over HTTPS to `live-stream` with a
   sequence number and a hash. Resending the same chunk is idempotent: if the
   network drops, the studio simply sends again.
2. **The server** stores the chunks on disk and updates `live_recordings`.
3. **The worker** (`server/live-worker.mjs`, a separate systemd process) runs
   FFmpeg and turns the chunks into HLS (AAC 320 kbit/s, 48 kHz, stereo):
   `seg-NNNNNN.ts` segments and a playlist.
4. **The listener** plays HLS through hls.js in a browser or through Media3 on
   Android. A delay of a few seconds is the price of the sound going through
   the server rather than directly.
5. **After the stream** the worker writes the whole recording as M4A (AAC
   320 kbit/s), creates a podcast episode, moves the stream's cover to it and
   publishes it in the live archive.
6. **After 30 minutes** the stream directory is deleted. The pause is
   deliberate: a listener who joined in the last minute plays the rest from the
   playlist.

Why through the server rather than directly from the PC to each listener (the
former path was WebRTC): the author's PC cannot feed many listeners, and above
all, with that path the recording would depend on the browser surviving to the
end. Now the PC is needed **only as the source of sound**; everything else
survives without it.

Limits: up to 8 hours or 1 GiB of incoming sound per stream, refusal when disk
space runs low, and up to 50 simultaneous listeners (`LIVE_LISTENER_LIMIT`).

The last number must be stated precisely. It limits **entry through the
interface**: that many listeners are admitted by `live { action: 'join' }`.
The HLS playlist and segments themselves are served to anyone with the link —
there is no check there. That is deliberate: the content is free, there is
nothing to hide, and requiring a short-lived pass on every segment would put a
new point of failure right into the live audio path — a paused listener would
lose their place within a minute and every resume would become a new attempt to
enter. The cost of a mistake here is a broken stream; the gain is protection
against load that does not exist yet.

So 50 is not a guaranteed ceiling on the number of people downloading the
stream. Real load is limited per address in nginx, where it does not touch
playback (`server/install-operations.sh`: 30 requests a second with a burst of
200 and 60 connections per address). Careful with mobile operators: behind one
CGNAT address there can be dozens of different people, and too small a number
cuts all of them off at once.

---

## 5. Podcasts, video, stories

- **A podcast** is an uploaded audio file or an automatically created stream
  recording. It is served with Range support, so seeking works without
  downloading the whole file. On Android it plays in the native Media3 player
  in the background, with a notification and the channel icon. Uploads up to
  300 MB, enough for a one-and-a-half to two-hour recording.
- **Video** is not stored by us. It is an external link (YouTube, Rutube, VK,
  TikTok) that `lib/video.ts` parses and turns into a safe embed: no cookie
  domain, no annotations, vertical Shorts in a vertical frame.
- **A story** is text in the database, with a reader that adjusts the font
  size and remembers the reading position (book layout with a page-turn
  animation, `lib/page-text.ts`, `lib/page-curl.ts`).

Listening progress is stored **on the device** (`lib/listening-progress.ts`)
and never sent to the server: there are no accounts, and there is no need or
wish to know who listened to what.

---

## 6. Notifications

Two paths in one interface:

- **Browser** — standard Web Push; VAPID keys are generated on the server.
- **Android** — Firebase Cloud Messaging, because Web Push does not work
  reliably in a WebView.

The subscription is anonymous: the device gets a random token and manages its
settings with it. Categories are separate: stream start, new podcast or video,
new story. The `push_outbox` queue has retries and an expiry — a notification
about a stream that started an hour ago is pointless and is not delivered.

The limit is 1000 devices, `PUSH_DEVICE_LIMIT` in `.env`. Devices, not people:
one listener with a phone and a browser is already two. The number is tied to
the sending speed: a stream notification lives 120 seconds, and every device
needs its own HTTPS request, so the queue takes 200 jobs per pass, sends 25 at
a time and continues until the queue is empty. Raising the limit without
raising the speed is pointless: what is not sent expires silently.
Registration is limited to ten attempts per hour per address — with
`TRUST_PROXY=true`; otherwise there is no address and nobody to count.

---

## 7. Languages

Four: Russian, Italian, Ukrainian, Romanian. Chosen automatically from the
phone's language; there is deliberately no manual switch.

How: `lib/i18n/ru.ts` is the source of truth (about 700 lines). The other
dictionaries are typed as `Record<keyof typeof ru, string>`, so **a missing or
an extra key breaks the build**. A translation cannot be forgotten.

The donation heart in the header leads to PayPal when the phone is in Italian
and to Boosty otherwise: PayPal does not work inside Russia, and Boosty is
almost unknown outside it. The support window shows both.

---

## 8. Storage, backups, maintenance

Files are on the server's disk (`data/storage`), live streams separately
(`data/live`).

**Backup** (`server/backup-data.mjs`) takes the database through SQLite's
standard backup API — not by copying the file, which can produce a snapshot
that falls apart — plus all storage, `.env` and the Firebase key. Every copy is
verified (`server/verify-backup.mjs`): it counts how many episodes with audio
the live database has, and a copy with fewer is rejected. Every file the
database refers to is checked — audio, episode and stream covers, channel
design — and its content is compared against the sha256 from a sidecar,
because a file damaged while copying still has the right size.

Two different problems are told apart. A file lost while copying makes the copy
invalid, and verification refuses it. A file missing from live storage as well
is a dangling reference in the database itself; the copy is then correct and
must not be refused — a backup is needed most precisely when something is
wrong with the data. The third argument of `verify-backup.mjs`, the path to live
storage passed by `backup-data.mjs`, tells them apart. Such references are
listed in the report and removed with `server/prune-orphans.mjs`. For files
uploaded before checksums existed, `server/checksum-storage.mjs` computes them
(a report by default, writing with `--apply`). It runs daily on a systemd
timer; the last five copies are kept and older ones deleted — but only after
the new copy has been written and verified.

**A copy off the server** is mandatory: five copies on the same disk do not
save you from losing the disk. `tools/windows/TrueThrills-Backup.cmd` asks the
server (`server/export-backup.sh`) for a copy, which is encrypted with the
owner's password, downloaded to the PC and verified by sha256.
Every night the server also sends an encrypted copy to the owner's Google
Drive by itself (`server/drive-backup.sh`); it reminds in Telegram after 3 days
without a verified off-server copy.

**Cleanup** (`server/server-cleanup.sh`) reports by default and deletes only
with `--apply`: leftovers of interrupted updates, directories of finished
streams, the npm cache, old logs, extra backups and loose ends in the database
(dead stream recordings and files nobody refers to).

**Which user the services run as.** The app, the live worker and monitoring run
as the system user `truethrills` with no shell, which owns only the app
directory and the backup directory. It used to be root, while the app accepts
requests from the internet and the worker runs ffmpeg over uploaded audio
chunks. Only `truethrills-backup.service` stays root: it stops and starts the
services, i.e. calls systemctl, which is an administrative operation rather than
a working process.

All systemd units are written by `server/install-operations.sh`, and only by
it: that script runs on every update. When units were also written by
`vps-setup.sh`, a change would reach only a new server, and a running one would
keep the old unit.

**Updating** (`server/update-safe.sh`) is the only correct way: it checks that
no stream is running, stops the services, takes a backup, pulls the branch,
installs dependencies, applies migrations, builds and starts everything again.
On an error it stops and says which copy to restore from. How to run it:
`docs/operations/OPERATIONS.md`.

---

## 9. Repository and builds

The main branch is `design/six-screens`: the server updates from it, and CI and
the APK and EXE builds run on it. The full map is in `README.md`.

```
app/          screens and API
components/   interface components (studio/ — our own, ui/ — base components)
hooks/        useCapture, useLive, useNotifications and others
lib/          server helpers, i18n, audio and link handling, legal texts
db/           schema and connection
drizzle/      migrations
server/       all server maintenance
tools/        the owner's Windows programs (tools/windows) and dev tools (tools/dev)
scripts/      only forwarders from old paths
tests/        checks by folder: unit, integration, browser, sweeps, guards
docs/         documents by section
android/      the listener app
desktop/      the author studio
workers/      the live worker
```

Three workflows in GitHub Actions:

- **Web checks** — on every push to `design/six-screens` and every pull
  request: lint, `npm test` (build, repository guards, unit and integration
  checks), the browser checks on real Chrome, the screen-design sweep and the
  reader, player and home regressions.
- **Build Android APK** and **Build Windows EXE** — start by themselves when
  `android/` or `desktop/` changes on `design/six-screens`, or by hand
  (Actions → Run workflow). The APK build can publish to the site with
  `publish=true`.

The checks work with real things, not stubs: the live-archive check runs real
FFmpeg and verifies the whole path of a stream to a published episode, the
browser checks open a real browser, and the backup check breaks a copy in
different ways and makes sure verification catches it.

---

## 10. What to know before changing anything

- **The interface changes without rebuilding the app.** Update the server and
  you see the change. Only the native part is an exception.
- **The screens follow the owner's mock-ups** (`TrueThrills-Design-Preview.html`,
  14 September 2026, and later the PC redesign in
  `docs/design/DESKTOP-REDESIGN.md`): a floating bottom navigation on the
  phone, the home hero (the live stream if one is running; otherwise "continue
  listening" or the latest publication), section tiles, the author's platforms,
  search and sort in sections, the episode player as a sheet between the header
  and the navigation with a mini panel when collapsed, the reader in the same
  sheet, the live screen, and the author's side panel on a wide screen. The
  palette, logo, haptics and four languages are unchanged.
  `tests/sweeps/design-preview.mjs` photographs every screen on a production
  build into `outputs/ui/design-*.png` and requires that the home page does not
  overflow the width at five sizes and fits entirely at 390×844 and 412×915. At
  360×640 the requirement is softer: the hero, the tiles and support must
  reach the fold, and the platforms may be slightly below — hiding what the
  owner asked for is worse than letting one block scroll.
- **Design is shown first, then coded.** The owner rejected one complete
  rework of the home screen; the agreement is a mock-up first, then code.
- **Do not invent data.** A ticker that "showed" things that did not exist was
  removed at the owner's direct remark. Better to show nothing than to draw
  something plausible.
- **Look before deleting.** Every cleanup script only reports by default.
- **Something that only passed in CI must not be declared verified.** A real
  phone, PC and server are a separate check.

### Known rough edges

- The build prints one Turbopack warning "Encountered unexpected file in NFT
  list" with a trace through `app/api/live-stream/route.ts`: the tracer cannot
  evaluate the path to the stream files statically. It does not affect anything;
  the attempted remedies (`turbopackIgnore`, moving the path join out, a
  synchronous read) do not silence it.
- A live stream needs the PC switched on as the source of sound. If the PC
  drops out, untransmitted data cannot be recovered — the received part is
  kept.
- The audience is still small. Every load decision has a margin, but none has
  been tested on real crowds.
