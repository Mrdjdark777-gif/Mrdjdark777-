# True Thrills: reading, player and counters — 29 September 2026

> English version of the original Russian record. The original text: [`docs/audits/READER-PLAYER-USAGE-2026-09-29.md` at commit 7a10ef6](https://github.com/Mrdjdark777-gif/Mrdjdark777-/blob/7a10ef6/docs/audits/READER-PLAYER-USAGE-2026-09-29.md).

## Base and scope

Base of the merged version: d863ce0e288649bb3bfa22fc190726a0b5bb6348 from
`design/six-screens`, including merge 0f886d8 and the home changes 2d16e98. The
Android and Windows native code, the database schema and dependencies did not
change. The page-turn geometry, shadows, themes, settings, the scrubber and the
full title were kept.

## Reader

The progress bar is solid turquoise #6FE7DE, 2 px, without the blue gradient,
and visible only together with the controls.

Tapping the centre hides the header, the bottom controls, the bar and the page
number, and the text uses the freed height. Another tap brings the controls
back. Small margins of 24/20 px remain, or the system safe areas if they are
larger. The page count is recomputed; the position is kept approximately by the
fraction of the story, as when the font size changes. The header is measured
with a border-box ResizeObserver, including changes of the safe inset.

The existing `requestFullscreen` was kept. Hiding the system clock/navigation
depends on full-screen support in the Android shell; this package was not
checked on a physical device.

## Player and sharing

The expanded player got a separate "Share" button; the audio catalogue has a
"Share" action too. The existing system share mechanism and the address
`/?mode=listen&post=<id>` are used. The link opens the specific published item;
without the app it opens the site; Android App Links were not changed. Whether
sound starts automatically depends on the browser; "Listen" may be needed.

The support heart uses the same running outline as the home page plus a calm
double beat with a pause. SVG gradients have unique ids. Reduced motion turns
both animations off. If the author has not set up support platforms, the heart
is still not shown.

## Counters in the studio

Story opens and audio starts are shown only to the author, next to the
publication. Video is not counted. The studio picks up the values with the
existing list refresh, roughly every 15 seconds and when the window regains
focus.

These are not unique audience, not completed reading or listening and not
financial analytics. Pausing and resuming in the same session does not count
again. After a full reload a new session appears and the number may grow again.
Past events are not reconstructed: counting starts after installation.

The client sends the publication id and a random code created only in memory.
The server excludes the author, drafts, video and missing records; a
transaction atomically filters repeats and increments the total. Totals live in
`settings` as `usage:<id>`; repeat hashes in the existing `rate_limits` with a
24-hour lifetime, removed at the next cleanup. The total is deleted with the
publication. Existing database backups cover it.

No new profiling, third-party analytics, cookies or persistent device
identifiers. The policy was updated in four languages with a description of the
actual processing; that is not a legal conclusion of compliance.

The existing rate limiter applies to `/api/usage` (120 requests per 10 minutes
per network bucket). It does not block playback. On a network error a count may
be missed; the client retries after 30 seconds while the component is active.
Without a trusted proxy a shared bucket is used, so a busy server may
under-count. Not designed to resist motivated inflation.

## Checks and limits

Passed: production build, TypeScript, ESLint of the changed files; checks of
localisations, selectors, the structure of the legal documents, link sharing,
page breaking and shadows.

A browser run of the real reader component: touch/mouse/keyboard seeking,
edges, the safe header, hiding the UI and freeing the height, 16 GPU pixel
comparisons, no-WebGL and reduced-motion. A browser run of the player: the
share button calls the action, two independent SVG gradients, the beat and the
outline, reduced-motion, buttons fit at 320 px, the start event is sent.

The counters were checked on a real in-memory SQLite through `node:sqlite`; the
API handler separately with mock auth/DB/rate-limit. That is not an end-to-end
check of authorisation on the production server. Mutations caught: double
counting, counting the author, the returned 160 px top margin, a broken share
action. The full `npm test` and the full `test:design` were not run.

## For Claude Code (at the time)

Use only the merged package on top of d863ce0. Do not apply the earlier
separate Reading-Player-Update to the new branch. Do not bring back the old
blue gradient and the permanent top margin. Do not present the counters as
unique users or completed listens. The owner's next check: full screen on a
phone with a notch, actually sending a link to another listener, then the values
in the studio after 15 seconds. Web-only changes need no new APK/EXE.
