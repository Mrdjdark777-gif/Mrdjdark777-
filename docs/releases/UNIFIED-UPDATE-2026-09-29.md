# True Thrills unified update — 29 September 2026

> English version of the original Russian record. The original text: [`docs/releases/UNIFIED-UPDATE-2026-09-29.md` at commit 7a10ef6](https://github.com/Mrdjdark777-gif/Mrdjdark777-/blob/7a10ef6/docs/releases/UNIFIED-UPDATE-2026-09-29.md).

## Verified starting version

GitHub `Mrdjdark777-gif/Mrdjdark777-`, branch `design/six-screens`, base
d863ce0e288649bb3bfa22fc190726a0b5bb6348. The change log the owner uploaded
matched the file of that version byte for byte.

The merge combined three versions: Reader Controls (6752928), the current
Claude branch and the prepared Reading/Player changes. The full old
`app/studio.tsx`, dictionaries and `design-preview.mjs` were not copied over the
new branch: the changes of both sides were kept in them.

## Kept from Claude

- The home poster at 4:5; the top of the cover is not cropped; the rule for
  short phones is kept.
- The continuous shimmer of "Support the project", two bands, a 2.6-second
  cycle.
- No build stamp on screen. The installed commit is still checked through
  `/api/health` and the standard updater.
- New checks for the shimmer, the live ring, the absence of the stamp, the
  current layout lock and `selectors-alive`.
- Both previously accepted reader changes: shadows/gestures and
  seeking/safe header/title.

## Added from the prepared package

- A turquoise progress bar; a reading mode without panels, progress and page
  number, with the available height recomputed.
- An animated outline and a double heartbeat of the heart in the player, with
  reduced-motion support.
- A visible button to share a link to an audio publication in the player and
  the catalogue.
- Private counters of story opens and audio starts in the studio. They are not
  unique people and not completed consumption; video and the author's own
  actions are excluded. Details: `docs/audits/READER-PLAYER-USAGE-2026-09-29.md`.

## Checks

Re-run: production build, ESLint of the changed code, targeted checks of the
counters, the API handler (with stubbed auth/DB), link sharing, languages, the
structure of the legal documents, selectors and the inclusion of tests in the
run. The reader and player browser checks passed on the merged sources.
Mutation checks from the earlier package were kept: they catch double
counting, counting the author, losing share, and the return of an empty margin.

The full `npm test` and the full `test:design` were not run on the merged
version. Checking that Claude's changes were kept meant comparing sources and
keeping his tests, not a new full visual run. Nothing was run on a physical
Android, Windows PowerShell or the production server. No guarantee of the
absence of all bugs is given.

## One-step installation (as delivered)

The archive contained `source/` (the full sources), `replacement/` (full files
for the update), `Apply-And-Update.ps1` (runs everything from the owner's PC)
and `manifest.json` (checksums). The script fetched the current branch,
required base d863ce0, checked the files and Claude's preserved styles, ran the
checks, made an ordinary commit and pushed it without force, then ran the
standard server update with `ExpectedCommit`.

Install outside a live stream. The standard updater makes a backup and stops
the services temporarily; an error after the stop does not mean an automatic
rollback — keep the output and use the standard restore. Success is confirmed
by `/api/health` and the line «Сборка совпадает с кодом» ("Build matches the
code"). The Android/Windows shells did not change; no new APK/EXE was needed.
