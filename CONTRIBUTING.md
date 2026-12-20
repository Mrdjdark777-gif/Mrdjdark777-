# Working on True Thrills with temporary access

For anyone the owner has let into this repository for a while: a developer, a
designer, a reviewer or an AI assistant. Read this page first; it takes ten
minutes and saves the owner from undoing work.

## What you are looking at

True Thrills is one person's media channel with its own platform: true stories
of survival told as audio episodes, music, videos, written stories and live
audio streams. Everything is free; the channel lives on voluntary donations.

The platform is one Next.js codebase served from the channel's own server, and
three products share it:

| Product | Who uses it | What it is |
|---|---|---|
| The site truethrills.com | listeners on a phone or a PC | the web app itself |
| The Android app | listeners | a WebView shell with a native player, lock-screen controls and notifications (`android/`) |
| The Windows studio | the owner only | a WebView2 shell for publishing, recording and going live (`desktop/`) |

Both native apps show the same web interface, so most changes are web changes.
The full description is in [docs/owner/PROJECT-BRIEF.md](docs/owner/PROJECT-BRIEF.md);
where the work stands now is in [docs/owner/HANDOFF.md](docs/owner/HANDOFF.md).

## Ground rules

1. **The owner approves every merge.** Work in your own branch and open a pull
   request into `design/six-screens`. Never push to `design/six-screens`
   directly, never force-push, never rewrite its history: the production server
   updates from it by fast-forward only.
2. **The repository is public.** Anything you push can be read by anyone.
   Never commit `.env`, keys, tokens, `firebase-service-account.json`,
   `google-services.json` or the signing key. `.gitignore` keeps the usual
   files out; your care covers the rest.
3. **No server access is needed and none is given.** Do not deploy. The owner
   updates the server himself after a merge.
4. **Ask before changing what people see.** If a change removes or moves
   something on a screen, brings back something the owner removed, or chooses
   between two reasonable looks, ask first. Obvious breakages are fixed without
   asking. The full rule is in [CLAUDE.md](CLAUDE.md).
5. **Product promises are fixed.** No listener accounts, no analytics or
   trackers, listening progress stays on the device, donations only, the
   community stays off until the owner fills in the data controller. The
   privacy policy and terms in four languages promise this to listeners
   (`lib/legal`, [docs/legal/PRIVACY-DATA.md](docs/legal/PRIVACY-DATA.md)).
6. **Access grants no rights.** The code is proprietary, all rights reserved
   ([LICENSE](LICENSE), [docs/legal/RIGHTS.md](docs/legal/RIGHTS.md)). Temporary
   access to the repository is not a licence to reuse it.
7. **Say what you did not check.** "Builds" is not "works on the phone". A
   result you did not run is reported as not run.

## The first hour

```bash
npm ci
cp .env.example .env     # set ADMIN_PASSWORD and SESSION_SECRET to anything for local work
npm run dev              # http://localhost:3000
```

- Node.js `>=22.13.0 <23`; `npm test` also needs `ffmpeg` and a JDK.
- The owner's studio opens after signing in at `/login` with `ADMIN_PASSWORD`.
- A signed-in owner sees the listener site with `?mode=listen`.
- The PC layout appears only in a window at least 1024 points wide with a
  mouse; phones and touch tablets get the phone layout
  (`hooks/use-wide-screen.ts`).

## Before you open a pull request

```bash
npm run lint
npm test                 # build + guards + unit + integration
```

- Browser checks, the layout lock and long walkthroughs run in CI
  (`.github/workflows/web-checks.yml`); locally see the "Checks" section of
  [README.md](README.md).
- A new check must be proven by mutation: break the code, see the check name
  the breakage, put it back.
- Interface text lives in `lib/i18n/` in four languages (Russian, Ukrainian,
  Romanian, Italian); a missing key fails the build.
- Documents are in English, under `docs/<section>/`; links and paths in them are
  checked by `tests/guards/doc-links.mjs`.
- Describe in the pull request what changed on screen, what you ran and what
  you did not.

## Words used in this project

| Word | Meaning |
|---|---|
| Studio | the owner's side of the same site: publishing, recording, live, settings (`app/studio.tsx`) |
| Episode, post | one publication: audio, video or written story (`posts` table) |
| Live, broadcast | a live audio stream from the studio; its recording goes to the live archive, never to "Listen" |
| Calm circle | the live screen when nothing is on air: a 4-4-4-4 breathing circle with an image |
| Home poster | the 15:7 image at the top of the phone home page, bound to one chosen episode |
| PC cover | the 4:1 image at the top of the PC site, bound to the same episode |
| "New" | the row of latest episodes on the home page: a carousel on the phone, tiles on the PC |
| Surfaces | the shells the site gives each visitor: phone, PC listener, Windows program, studio, Android ([docs/design/SURFACES.md](docs/design/SURFACES.md)) |
| Layout lock | saved coordinates of key phone elements that PC work must not move (`tests/fixtures/layout-lock.json`) |

## Where to look

| Task | Start here |
|---|---|
| Any change | [README.md](README.md) (map and commands), [CLAUDE.md](CLAUDE.md) (rules) |
| Images and covers | [docs/design/COVERS.md](docs/design/COVERS.md) |
| The PC site | [docs/design/DESKTOP-REDESIGN.md](docs/design/DESKTOP-REDESIGN.md) — the owner's decisions, do not reverse them |
| Server, backups, updates | [docs/operations/OPERATIONS.md](docs/operations/OPERATIONS.md) |
| Security and costs | [docs/operations/COSTS-AND-SECURITY.md](docs/operations/COSTS-AND-SECURITY.md) |
| Personal data | [docs/legal/PRIVACY-DATA.md](docs/legal/PRIVACY-DATA.md) |
