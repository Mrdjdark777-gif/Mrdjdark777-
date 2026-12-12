# True Thrills 0.9.2 — six screens from the approved sheet

> English version of the original Russian record. The original text: [`docs/releases/RELEASE-0.9.2-RU.md` at commit 7a10ef6](https://github.com/Mrdjdark777-gif/Mrdjdark777-/blob/7a10ef6/docs/releases/RELEASE-0.9.2-RU.md).

Branch `design/six-screens`, based on `8da3db0`. It started with the sheet of
six screens (`5bc6112`) and grew through the owner's remarks on the live site —
the exact contents are in `git log 8da3db0..`. Android versionCode 22,
versionName 0.9.2. Windows studio: the native code was touched once — the
"About" window was rewritten in C++, so the EXE had to be rebuilt.

## What was done

**Design.** Six screens from the `REFERENCE-APPROVED.png` sheet: home S01,
photo player S02, editorial podcast header S03, typographic player S04, live
screen S05, live recording S06. The theme was carried over to video, stories,
settings, the reader and the studio. Three font roles at the time: Manrope in
the interface, Lora in editorial headings, Roboto Condensed in narrow ones (the
owner later removed Roboto Condensed). All four languages covered, including
ș/ț and Cyrillic.

The app background moved from `#101113` (the value in the spec text) to
`#121619`, the tone measured on the sheet itself. On it the photos sit in the
screen instead of hanging over a dead grey.

**New server features.**

- *Waveform.* The live worker computes peaks off the request path: one file per
  pass and only when no stream occupies the process. File size (400 MB),
  analysis time (120 s) and memory are limited. The cache is the `audio_peaks`
  table, keyed by the file key, with its sha256. Old episodes are filled in by
  the same pass. Rows without a file are removed by `prune-orphans`. Until the
  peaks exist, `/api/peaks` answers `pending`, and the player shows a calm state
  and a working seek bar.
- *"Next".* The next published audio episode in the section's display order.
  Drafts, video and episodes without a file are skipped; on the last one the
  block disappears. There is no automatic advance at the end.
- *A live-recordings filter* in the podcast catalogue; the "Live archive" card
  on the live screen opens it.

**Native.** The system "Back" button closes the player menu, then collapses
the player, then closes sheets, then returns home, and only then hands the press
to the system. Before, the WebView knew only the page history, and Back from the
expanded player threw you out of the app. A new APK build was required.

## What was added after the sheet

Everything below came from the owner's remarks on the live site and in the app.
The sheet did not describe it.

**Live and podcast fully separated.** A live recording appears neither in
"Listen", nor on the home page, nor in "Next" — it lives only in the live
archive. Deleting a recording in the studio deletes the episode, the sound and
the cover, so it disappears for the listener too; before, only the studio row
vanished. Forgotten recordings (episode left, live row gone) are visible to the
author in the same list and can be deleted. If no cover was attached to a
stream, the previous stream's cover is used — otherwise the recording went to
the archive with the logo.

**The author got his own settings page.** "Your platforms", the support button
and the notification background moved from the studio home to the settings.
Before, the author's home and settings were the same page.

**The listener's home.** A clean frame — cover and title, no duration. Below: an
entry to the live archive, quick links to the platforms as icons and a
"Continue" row with a ✕. Platforms and donations left the listener's settings:
the donation opens from the heart in the header in a separate window. The
"Podcasts" section was renamed "Listen" — songs, AI music and poems will go
there too.

**"Share".** One entry, three paths: on a phone the system sheet through
`Intent.ACTION_SEND` (bridge command `ui.share`, the origin is checked), in a
browser `navigator.share`, otherwise our own sheet with six platforms.

**Background.** `components/ui/kinetic-grid.tsx` — a grid in the app's colours:
still and computing nothing at rest, it answers a touch with a wave, follows the
finger and lets go smoothly. It does not intercept presses. Not on the home page
(at the time).

**Stopping point.** A whole class of bugs was closed: the timestamp was
overwritten with zero before it could be read — in the web player
(`timeupdate` before `loadedmetadata`), in the native player (the first
`player.load` reply is an echo with zero) and at app launch (a stopped
background player answers zero). From the catalogue an episode now always plays
from the start; from the stopping point only through the "Continue" row, which
can be removed with the ✕ so that it does not come back after a restart.

**Live screen.** The circle is the same size in every state, the whole screen
scrolls, the captions under the buttons are in place, the channel name fits in
the header. Scroll edges dissolve under the header instead of being cut. The PC
studio lost an extra scroll.

**The "About" window** of the PC studio was rewritten in C++ in the app's
style: a dark window scrolled by the wheel, closed by Esc/Enter/Space. (The
rights holder's name was later removed from it at the owner's request.)

**The installer version** is built from `FILEVERSION` in `desktop/client.rc`.
Before, the file name was a hard-coded string and lagged behind: the resources
said 0.9.2 while people installed `TrueThrills-Setup-0.9.0.exe`. Now there is a
single source of the version, and `tests/unit/desktop-shell.mjs` stops it from
being hard-coded again.

## Migrations

`drizzle/0009_first_dormammu.sql` — the `audio_peaks` table.
`drizzle/0010_busy_garia.sql` — a `description` field on `broadcasts`: the
stream description is shown to the listener and goes to the archive with the
recording. Both are applied by `update-safe.sh` with the update. Rollback:
`audio_peaks` is not used by old code and need not be deleted; `description`
has a default value, so old code does not trip on the column.

## Checked automatically

`npx tsc --noEmit`, `npm run lint`, `npm run build`, twenty-seven suites from
`tests/`, including `live-archive-integration` on real FFmpeg — it takes the
peaks to ready and checks that an unpublished recording also hides its
waveform. `design-preview` photographs every screen on a production build and
walks the system Back through the menu, the player and a section in a real
browser.

The APK on this branch was built by hand (`workflow_dispatch`): run 29 on
`dac1ff9`, run 32 on `37d6674` and run 33 on `8e90dc6`. The run 32 artefact had
both the `ui.share` bridge command and the stopping-point fix; the owner
installed it and confirmed that an episode from the catalogue starts from the
beginning again. Run 33 added the haptic strength to the bridge (`ui.haptic`
with `strength`); the owner installed it and confirmed that the reader toggle
gives a strong haptic. (Since then the APK, EXE and Web checks start by
themselves on `design/six-screens`.)

`browser-integration` in a sandbox without Google Chrome fails at the live step
for lack of AAC — that is not a signal about the code; it passes in CI.

## Not checked, needs a real device

- A pause surviving the app being minimised.
- A stream with the screen locked and the MediaStyle notification.
- A push on a locked phone, in all four languages.
- The system Back on the phone itself: the whole chain was checked in a
  browser, but the native `evaluateJavascript` call can only be checked on a
  device.
- Donations with real Boosty and PayPal URLs.
- The waveform on long real episodes: how long the worker's pass takes on the
  VPS and whether it gets in the way of a stream.
- The system "Share" sheet on the phone itself: `ui.share` was checked by
  parsing only, not by running it on a device.
- The "About" window of the PC studio: the owner confirmed its look with a
  screenshot on an earlier build. The installer is built with pinned Zig 0.13.0,
  the same toolchain as in CI (`ziglang==0.13.0` from PyPI). `desktop/verify.py`
  passed. Launching on Windows and signing in through WebView2 can only be
  checked on Windows.

## Release order

1. Take and verify a backup (`server/backup-data.mjs`, then
   `server/verify-backup.mjs`).
2. Make sure no stream is active.
3. Update the server with `server/update-safe.sh` — it applies migrations
   `0009` and `0010`.
4. Wait for the worker to compute peaks for existing episodes; watch the
   `peaks-ready` and `peaks-failed` events in the log.
5. Build and install the 0.9.2 APK and go through the live checks above.

Publishing is not automatic: the owner decides.
