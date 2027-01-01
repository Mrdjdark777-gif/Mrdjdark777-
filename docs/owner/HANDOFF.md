# Handoff: continue from the same point

Updated on 29 December 2026. The last commit on `design/six-screens` is in
`git log`; read this file before any work.

This file is for a new AI session (Claude Code or another assistant). After it,
read:
- `CLAUDE.md` — the working rules, mandatory;
- `README.md` — the repository map and commands;
- `docs/design/DESKTOP-REDESIGN.md` — the PC site redesign: every owner decision
  of 12–14 October, item by item;
- `docs/releases/` — release notes and the September–October work log.

## Who the owner is and how to work with him

- The owner is Dima (Дима). He writes in Russian, informally («ты»); answer in
  Russian.
- Answer directly and briefly, without empty praise.
- End every answer with **one** concrete next action for him.
- Say which stage the work is at.
- He is not a programmer.
  - He gives tasks in words and with screenshots of his monitor: a curved
    Samsung 1920×1080, Chrome with the bookmarks bar, a window of about
    1920×945.
  - He checks the result by eye.
- Before a visible change where two reasonable options exist, ask before the
  work (rule from `CLAUDE.md`). Fix obvious breakages without asking.
- Never present something unverified as verified. If you did not run it, say
  so. A browser in a sandbox is not a check on his phone.
- Never publish or ask for in a chat: the SSH key, the server `.env`,
  `firebase-service-account.json`, the APK signing key.
- Do not switch the community on: that is his decision, not a setting.
- Monetisation is voluntary donations only. No subscriptions.

## The project

True Thrills is his own channel of stories, audio, video and live streams.
- Site: Next.js 16 + SQLite on an Oracle server, `/opt/truethrills`, domain
  truethrills.com.
- Android listener app: a WebView + Media3 shell, currently 0.9.4
  (versionCode 24).
- Windows author studio: a WebView2 shell, 0.9.4.
- Site version in `package.json`: 0.9.3. Node `>=22.13.0 <23`.
- The full description: `docs/owner/PROJECT-BRIEF.md`.

## Git and releasing

- The main and default branch is `design/six-screens`. The server updates from
  it **by fast-forward only**: never rewrite this branch's history.
- Work in a session branch and open a pull request into `design/six-screens`;
  merged branches are deleted automatically. The owner approves merges.
- Every push and pull request runs Web checks on GitHub (`web-checks.yml`,
  about 20 minutes): lint, `npm test`, browser checks, the screen-design sweep
  and the reader/player/home regressions. All green as of 14 December 2026.
- Dependabot is on (alerts, malware alerts, grouped security updates). Its pull
  requests change `package-lock.json` and therefore always fail
  `tests/guards/licenses.mjs` until
  `node tools/dev/license-inventory.mjs --write` is run on their branch.
- Commit trailers as in recent commits: `Co-Authored-By` and `Claude-Session`
  at the end.
- Through the session's access GitHub answers 403 to changing repository
  settings, deleting branches and tags. The owner does these in the web
  interface, or the assistant does them in his signed-in browser with his
  permission.

### The server update command

The owner runs `tools/windows/TrueThrills-Update.cmd` with a double click, or
in PowerShell on his PC:

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force; $f=$null; foreach($r in 'D:\','C:\Users','C:\'){ if(-not $f){ $f=Get-ChildItem $r -Recurse -Filter TrueThrills-Obnovit.ps1 -Force -ErrorAction SilentlyContinue | Select-Object -First 1 } }; if($f){ & $f.FullName } else { Write-Host 'Not found' -ForegroundColor Red }
```

- Success is the line «Сборка совпадает с кодом: <7 characters of the commit>»
  ("Build matches the code").
- His program copy on the PC is `D:\True Thrills\App\Source Code - 860c2f0`
  (unpacked 14 December: the code that runs on the server; documentation-only
  commits after it are copied into it as well). He runs the buttons from its
  `tools\windows`. The older copy `c2fedd5` was
  deleted on 14 December. The forwarders in `scripts/` stay: server timers
  installed by older updates may still call them.

## Current state

- 29 December: illustrations in the reader, still and moving («живые
  иллюстрации», the owner's idea: "like in Harry Potter"). A picture is a marker
  line inside the story text, `[[иллюстрация глава|страница|текст <uuid> WxH
  живая?]]` (`lib/story-pictures.mjs`); the author never types it: the editor has
  the button «Вставить иллюстрацию» and a list with the place of each picture
  (`components/studio/story-pictures.tsx`, `lib/story-edit.ts`). Chapters are
  recognised by `chapterLines` in `lib/page-text.ts` and start on a new page.
  A moving picture is uploaded as a clip up to 20 seconds (`/api/motion`,
  `lib/story-clip.ts`): ffmpeg drops the sound, hides the seam of the loop and
  stores two files under one id, `motion/<uuid>` and its first frame
  `cover/<uuid>`. The still is always on the page; the movement plays only on
  the open page and gives way to the reader's switch, to "reduce motion", to
  data saving and to the traffic limit. Whoever cleans up or copies files must
  ask `pictureKeys`, otherwise illustrations look unreferenced and get deleted.
  Checks: `tests/browser/story-pictures.mjs`, `tests/unit/page-text.mjs`,
  `tests/integration/media-refs.mjs`. Not checked on a real phone yet.
- 29 December: a design pass over the secondary places, after the owner asked
  what looked out of place. Own 404 page (`app/not-found.tsx`), all dialogs on
  the common panel surface with a 44 px close button, toasts in the app
  colours, a book instead of a play icon on "Read", an honest empty search,
  a number on video cards, the audio type in the player, equal tiles on the
  PC home. Check: `tests/browser/design-consistency.mjs`.
- 29 December: listeners do not see the publication date anywhere; the order
  still follows it, and the author sees it on the cards in the studio. Check:
  `tests/browser/surfaces.mjs`.
- 29 December: the privacy policy and the rules on the phone. «Назад» returns to
  the screen the reader came from (settings, not home): the studio writes the
  current section into the address before leaving (`keepPlace` in
  `app/studio.tsx`). The header has a language button and two tabs, keeps clear
  of the phone status bar and stays on screen while scrolling. The date of the
  last change is gone, see `docs/legal/LEGAL.md`. The rules now have an English
  text too: both documents exist in all five languages. Needs a server update only,
  no new APK. Check: `tests/browser/legal-pages.mjs`.
- 29 December: the author's prompter («Суфлёр») is part of the studio on the PC
  (pull request #28). The owner chose: an even pace that stops at the pauses,
  letters that fit the screen by themselves, the studio's look, and the entrance
  as a tile on the studio home page, not in the side panel. Dropped at his
  request: the second screen on a tablet. Following the voice was offered and
  not chosen. The old standalone HTML prompter is imported as a file. Needs a
  server update: migration 0013. Not checked on the owner's own PC or in the
  Windows program. Details: `docs/design/SURFACES.md`, "The author's prompter".
- 20 December: documentation pass for newcomers. `CONTRIBUTING.md` added (rules
  for anyone given temporary access, the first hour, a glossary); the README
  and `START-HERE.md` point to it. `docs/design/COVERS.md` re-measured on the
  live site (phone 390×844, PC 1366×768 and 1920×1080) and in the Windows
  studio: the old "3:2 home frame" and "nothing on top of the PC cover" are
  replaced by the measured overlays, and image sizes for YouTube, Shorts,
  TikTok, Instagram and Facebook are added. Two findings wait for the owner
  (see "What is left"). Documents only; no server update needed.
- The server runs `860c2f0`, last confirmed on 14 December: the update window said
  «Сборка совпадает с кодом: 860c2f0», `/api/health` shows build `860c2f0`,
  migrations up to 0012 are applied and the log listed every protection as on.
  Later commits that change only documents need no server update. Check what
  runs now with `tt-status`, the Status action of `TrueThrills-Server.ps1`, or
  `https://truethrills.com/api/health`.
- 14–15 December: the nightly encrypted copy to Google Drive and Telegram
  alerts are connected and tested.
- 13 December, merged (pull requests #16–#20):
  - documentation in English; `TRUST_PROXY` so that per-address limits see
    real visitor addresses behind nginx;
  - the privacy policy in English (`/privacy?lang=en`) and the Galaxy Store
    preparation (`docs/operations/GALAXY-STORE.md`);
  - the security audit fixes (live seats and traffic per address, Telegram on
    every studio sign-in, CSP, the studio's navigation check, the signing key
    behind the `android-release` environment) — see
    `docs/operations/COSTS-AND-SECURITY.md`;
  - the nightly copy to Google Drive (`server/drive-backup.sh`), the 3-day
    off-server reminder and the external uptime check every 15 minutes
    (`.github/workflows/uptime.yml`); the privacy policy names Google Drive as
    the store of the encrypted copies.
- 11 December: the owner filled in the data controller in the studio and
  exported an encrypted backup; it decrypted fully on his PC with the restore
  program.
- 11–12 December, merged into `design/six-screens`:
  - backup export: the server's `.enc` copy is accepted, the password travels in
    base64 (Windows PowerShell 5.1 added CRLF/BOM), `.cmd` files are CRLF and
    pinned by `.gitattributes`;
  - CI: the check machine pinned to Ubuntu 24.04; software WebGL allowed in the
    screen sweep (Chrome 159 dropped the automatic fallback);
  - the privacy policy states the real backup retention (five daily copies on
    the server, exported copies encrypted), checked against the code;
  - Next.js 16.4.2 → 16.4.5 and three development-tool security updates;
  - the repository tidied: default branch `design/six-screens`, merged branches
    deleted, the Blender bot moved to its own private repository
    `Mrdjdark777-gif/blender-helper-bot`;
  - the documentation translated to English with English file names.

## Owner decisions that must not be reversed

The full list of the PC redesign decisions with dates is in
`docs/design/DESKTOP-REDESIGN.md`. The most important:
- Do not bring back: "Latest" cards in sections, a build number in the app, a
  donation card or block, a beating heart, "Share" on tiles and list rows, a
  search in the top bar, a side menu, filters on "New".
- The QR code for the app on the PC is mandatory; YouTube and TikTok as plates
  with logos.
- The first "New" row fits entirely on the first screen; the 4:1 cover is never
  cropped.
- Covers are 4:5 everywhere, as in the app.
- Monetisation — voluntary donations only.
- The repository stays public (decided 12 December 2026).

Decisions that override the original six-screen sheet (`REFERENCE-APPROVED.png`
is the source, but not the final word):
- The narrow all-caps grotesque (Roboto Condensed) is gone from the interface.
  Section headings and the typographic player use Lora, the same face as episode
  titles. The app ships no third font.
- The 01/02/03 section numbering is gone: it did not mean anything.
- A listener cannot remove anything from the home screen. The long-press menu
  with "Remove from the home screen" and its "…" button are gone (1 January):
  a listener could hide the poster by accident and another episode took its
  place. Marks left on phones by the old menu are ignored.
- Subtitles under section tiles are gone; a "new" mark replaces them.
- The fifth navigation item "Live" stays, although the sheet has four: without
  it the live screen is unreachable when no stream is running.
- The author decides what goes into the home frame ("Put in the home frame"),
  not only the publication date.

Long-standing product rules: all content is free; listening progress stays on
the device; live recordings live only in the live archive, never in "Listen" or
on the home page; from the catalogue an episode always starts from the
beginning, from the stopping point only through "Continue".

## What is left

**For the owner:**
- Decide (found 20 December, see "Known gaps" in `docs/design/COVERS.md`):
  - show the size hints in the studio on a wide window again — one CSS rule
    hides the calm-circle and notification-background sizes and the poster safe
    zone;
  - add a link preview image (1200×630) so links to the site shared to
    Facebook or Telegram carry a picture — there is none now.
- Replace the uploaded images that do not fit (December 2026): the calm-circle
  image is 1122×1402 instead of a 1080×1080 square, the video cover «Выжить
  любой ценой» is 1092×1440 instead of 4:5, and most uploaded images are 2–2.7 MB
  PNGs where a 300–600 KB JPEG does.
- On 15 December: check that the Drive folder `TrueThrills-Backups` holds a
  second copy (the first nightly run at 05:00).
- Install the studio 0.9.4 (the navigation fix from the audit is only there)
  and the Android app 0.9.4 from `https://truethrills.com/app/TrueThrills-0.9.4.apk`.
- The security steps from his private checklist (not in the repository).
- A restore drill: download a copy from Google Drive and open it with
  `tools/windows/TrueThrills-Restore.cmd`.
- Galaxy Store: register in Seller Portal and take the phone screenshots
  (`docs/operations/GALAXY-STORE.md`).
- After 15 December: merge Dependabot's Next.js security update once its
  licence inventory is refreshed.

**Next in the redesign:** the expanded player with a queue (round 2 of the
package) — the owner has not started it.

**Ideas the owner has not chosen** (do not do them without his word):
- a carousel with arrows on "New" — the owner refused it;
- a right column on wide screens: live, "continue", fresh videos.

**Known minor issues:**
- npm reports deprecated packages on install: `eslint` 9 is no longer
  supported (upgrading to ESLint 10 needs `eslint-config-next` support),
  `@esbuild-kit/*` comes with `drizzle-kit` (development only),
  `prebuild-install` with `better-sqlite3`. None is a security alert; they need
  a planned upgrade with a network-enabled session;
- `browser-integration.mjs` in a sandbox without Google Chrome fails at the
  live step: no AAC. Not a code bug; it passes in CI.
- three moderate Dependabot alerts remain in development tools only (two
  minimatch, one nested esbuild inside drizzle-kit); none is shipped.

## How to check before pushing

- `npm test` = build + `test:guards` + `test:unit` + `test:integration`.
- Separately:
  - `test:browser`, `test:design` (the phone layout lock), `test:live`;
  - `test:reader`, `test:player-enhancements`, `test:home-depth`,
    `test:phones` (long, about an hour).
- In a sandbox browser: `TT_BROWSER_EXECUTABLE=/opt/pw-browsers/chromium`.
- New checks by mutation: break, see the check name the breakage in words,
  restore.
- Re-take the phone lock `tests/fixtures/layout-lock.json` only for a
  deliberate phone change, noted in the commit.

## Working with a chat-only assistant

An assistant in a chat cannot read the repository, run checks or push. Then the
owner is the intermediary:

```
the assistant hands over finished files
        ↓
the owner puts them into the repository (GitHub)
        ↓
the owner runs the server update
        ↓
the owner looks at the phone and reports what happened
```

Requirements for such an assistant:

- **Hand over whole files, not fragments**, with name and path (for example
  `lib/page-curl.ts`). The owner does not edit code by hand.
- **Never present something unverified as verified.** It cannot run the build
  or the checks, so it must say plainly: "not checked, check on the phone".
- Keys, `.env` and signing files are never given to it; it does not need them.

How the owner applies such files: GitHub → the repository → branch
`design/six-screens` → the folder → "Add file" → "Upload files" → "Commit
changes"; or with Git for Windows (`git add`, `git commit`, `git push origin
design/six-screens`). Then the server update above, and on the phone:
Settings → Apps → True Thrills → Storage → **Clear cache** (not "Clear data"),
open again. `https://truethrills.com/api/health` always shows what really runs.

If native code changed (`android/` — the player, notifications, the bridge
`android/app/src/main/java/com/truethrills/listener/NativeBridge.java`), the
APK must be rebuilt: GitHub → Actions → **Build Android APK** → Run workflow on
`design/six-screens` (it also starts by itself on changes to `android/`), then
download `TrueThrills-Android-apk` from Artifacts and install it over the old
one — the same signature, so the app updates without losing reading places and
bookmarks. The build signs the app by itself; the signing key is never handed
to anyone. `docs/operations/UPDATE-WORKFLOW.md` records the agreed procedure for
archives prepared by an assistant.

Since 12 December 2026 the app is being prepared for Samsung Galaxy Store: the
same APK goes to the site and to Seller Portal on every Android release, with
the same package name, signing key and `versionCode`. The store rules, the
owner's decisions (countries, seller account) and the listing texts are in
`docs/operations/GALAXY-STORE.md`.

Reader notes for whoever touches it:
- Text layout is our own, not the browser's: `lib/page-text.ts`. The same
  layout feeds the real text and the image for the turn.
- The page turn: `lib/page-curl.ts` — a 112-column mesh on a paper profile with
  perspective; the profile is an arch, not a curl.
- The reader: `components/studio/story-reader.tsx` and `story-reader.css`.
- Without WebGL the paper does not bend: the outgoing page slides and fades.
- The WebGL context is created once and the paper colour is passed separately
  (`Curl.paper()`). **Never recreate the canvas** — that killed the turn for the
  rest of the session.
- The page and the canvas must match to the pixel, pictures included: one
  `fitPicture` for both, and one baseline rule for text. When a turn starts on a
  moving picture, the sheet takes the frame that was on screen (`begin`).
- A page snapshot remembers the settings it was taken with (size, serifs,
  background, column width).
- The turn speed on a real phone has not been measured.

## First message for a new session

> Read docs/owner/HANDOFF.md, then CLAUDE.md and README.md. Check git status and the latest commits on design/six-screens. Use tt-ecc-workflow. Briefly confirm where we stopped and what is left, and wait for my task.
