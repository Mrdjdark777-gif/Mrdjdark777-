# True Thrills 0.9 — donations, live streams and recordings on the server

> English version of the original Russian record. The original text: [`docs/releases/RELEASE-0.9-RU.md` at commit 7a10ef6](https://github.com/Mrdjdark777-gif/Mrdjdark777-/blob/7a10ef6/docs/releases/RELEASE-0.9-RU.md).

Date: 9 September 2026. Branch `codex/stabilize-0.8` (PR #3) was merged into
`truethrills-app` as commit 9d1c73a and closed — one working branch from then
on. (Since 9 October 2026 the working branch is `design/six-screens`.)

## Owner's decision

All content is free. Monetisation is only a voluntary donation through an
external HTTPS link. No paid subscriptions, paid access or paywalled content in
the product or the plan. A device's technical subscription to notifications has
nothing to do with payment.

## What changed

- A "Donate" block on the home page and right on the live screen, for the
  author and the listener. When no link is set, the author sees the setting and
  the listener an honest explanation. A working payment address cannot be
  invented: the owner sets it in Settings → Donation link.
- A new live path: MediaRecorder WebM/Opus on the PC sends sequential fragments
  every two seconds over HTTPS. The VPS writes them to disk and a separate
  FFmpeg service builds HLS for listeners. Resending an accepted fragment does
  not add the sound twice; a wrong order or different bytes under the same
  number are rejected.
- Android 0.9 (versionCode 11) plays HLS through Media3/MediaSessionService.
  The live stream no longer depends on the WebView running in the background.
  Limited retries on network errors were added. A long real test on a phone was
  still needed.
- In a browser and the old shell, HLS.js or native HLS support is used. An old
  APK gets the web features but not the new native reliability; updating the
  APK is required to test background live playback.
- After "End", the client first sends the remaining sound. Then the VPS makes
  an M4A, determines the duration and publishes the recording among podcasts
  automatically. An ordinary new-podcast notification goes through the
  existing queue.
- The author sees statuses in "Live recordings": recording, ending, processing,
  ready, error. A finished M4A can be downloaded to the PC; a failed processing
  can be retried from the stored fragments.
- If the PC disappears, after 90 seconds without new fragments the VPS
  finalises the received part. The last unsent seconds, or sound during a total
  loss of network, cannot be recovered. The server's confirmation of saving
  matters more than the button press.
- Podcasts and stories already live in the VPS database and audio storage. The
  PC is not needed to access published content. Local unpublished drafts stay
  on the device. Video still plays from the external platform and is not
  copied to the VPS.

## When the PC is needed

During a live stream the PC must be on: it captures and sends the voice and
music. After the message "The server is preparing the recording — you can
switch the PC off", the VPS does the rest. The published archive, podcasts and
stories are available without the PC as long as the VPS is up.

The new scheme adds buffering and delay: the first sound appears after several
segments are prepared. The exact range had to be measured on the server and
phones; zero delay must not be promised. The new HLS path needs no TURN. The
old WebRTC APIs were kept for transitional compatibility at the time (they were
removed later); the TURN document refers to them.

The pilot guideline was up to 8 listeners. That is not a proven load capacity;
server-side HLS does not by itself mean an unlimited audience. One stream is
limited to 8 hours / 1 GiB of incoming data and requires at least 1 GiB of free
disk. The final M4A, HLS and the source fragments take extra space. Automatic
deletion of content was not enabled.

## Server

Needs Node 22, FFmpeg/ffprobe, the existing nginx/TLS and SQLite. Migration
`0006_perfect_galactus.sql` adds `live_recordings`; the earlier migrations,
including 0005, are applied before it. `LIVE_DIR` defaults to `data/live`. The
`truethrills-live.service` service runs the live worker through `flock`,
preventing a second instance. On restart, unfinished recordings are restored
from the received sequence; continuity of sound while the VPS itself is down is
not promised.

Maintenance: a daily consistent copy of the database, storage, live, `.env` and
the external Firebase service-account JSON. The backup is postponed during a
stream. Before copying, the app and the worker are stopped, and the services
that were running are started again afterwards. Copies are private and contain
notification data and secrets.

The monitor checks the app, disk, TLS, the age of the copy and the worker. The
optional `MONITOR_WEBHOOK_URL` sends status JSON to an HTTPS receiver chosen by
the owner; no real address was set and delivery to the owner was not tested at
the time (Telegram alerts were added on 15 October). Independent external
monitoring of the whole VPS remained an operational task. Automatic deletion of
old copies was not enabled until a retention policy was chosen (it was later:
the last five are kept).

## Checks and honest limits

The local check included real FFmpeg: HLS ready before the end, segment
loading, correct M4A duration, automatic publishing, redelivery without
duplicates, refusal of someone else's recording and of path traversal,
archiving after the PC disappears, and no access to an unpublished archive. A
full copy with the source live fragments and a separate Firebase JSON was
checked on test data. The 0.8 API regressions were kept.

This was not a check on the owner's real VPS/Windows/Android. Required: 30–60
minutes with the screen locked, for a podcast and separately for a stream;
Wi-Fi / mobile / network loss; minimise and return; end of stream; receiving a
push and opening the recording. "Call" means an incoming call to the listener
while listening. "Bluetooth" means wireless headphones disconnecting: sound
must not suddenly switch to the speaker. These are audio-behaviour checks, not
extra features or a requirement to buy devices.

## Next steps at the time

1. Compare the fresh Claude/Codex branches with the real server SHA. Do not
   overwrite parallel work.
2. Update by the operations guide after a backup. If branches diverged, the
   script stops.
3. Install the 0.9 APK/EXE and set your own donation link.
4. Run a real stream, end it and check the recording with the PC off; then the
   long background scenarios.
5. Download and check a backup off the VPS. Set up an external monitor and a
   retention policy based on free space.
6. Run a small pilot and fix the measured bugs. No new paid features in this
   plan.
