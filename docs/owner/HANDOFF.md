# Handoff: continue from the same point

Updated on 12 December 2026. The last commit on `design/six-screens` is in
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
  and the reader/player/home regressions. All green as of 12 December 2026.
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
- His program copy on the PC (`D:\True Thrills\App\Source Code - c2fedd5`) is
  older than the code (2 October). It reaches the server through
  `scripts/update-safe.sh`, `scripts/backup-data.mjs`,
  `scripts/verify-backup.mjs` and `scripts/export-backup.sh`, so the forwarders
  in `scripts/` must not be touched. The three backup fixes of 11 December are
  applied both in that copy and in the code.

## Current state

- The last **confirmed** server update was `2c035df` (14 October). Check what
  runs now with `tt-status`, the Status action of `TrueThrills-Server.ps1`, or
  `https://truethrills.com/api/health`. Everything newer has to be deployed with
  the update command.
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
- The "…" button on the home frame is hidden from view; it stays in the markup
  and reachable from the keyboard, because a long press is not available to a
  keyboard.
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
- Update the server to the latest commit and look at the reader with his story,
  the live page and the background.
- After 15 December: merge Dependabot's Next.js security update (eight high
  severity fixes announced for that day) once its licence inventory is
  refreshed.
- Connect Google Drive once for the nightly copies: the steps are in
  `docs/operations/OPERATIONS.md`, "Connecting the Drive".
- A restore drill on another machine. (The uptime monitor independent of the
  server exists since 13 December: `.github/workflows/uptime.yml`.)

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
bookmarks. The signing key lives in GitHub Secrets (`ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `GOOGLE_SERVICES_JSON_BASE64`), never on the
computer. `docs/operations/UPDATE-WORKFLOW.md` records the agreed procedure for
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
- A page snapshot remembers the settings it was taken with (size, serifs,
  background, column width).
- The turn speed on a real phone has not been measured.

## First message for a new session

> Read docs/owner/HANDOFF.md, then CLAUDE.md and README.md. Check git status and the latest commits on design/six-screens. Use tt-ecc-workflow. Briefly confirm where we stopped and what is left, and wait for my task.
