# True Thrills

**True Thrills** is a self-hosted media platform for one channel: audio stories,
podcasts, music, video, written stories and live audio streams, served from the
channel's own server. One codebase powers three products:

- **the website and web app** — truethrills.com;
- **the listener app for Android** — background playback, lock-screen controls
  and notifications;
- **the author studio for Windows** — publishing, recording and going live.

All content is free; the channel is supported by voluntary donations only.
Published episodes are served by the server even when the author's computer is
off; the computer is needed only while recording or streaming.

The rights holder and the licence terms are in [`LICENSE`](LICENSE): all rights
reserved.

> **Given temporary access?** Read [CONTRIBUTING.md](CONTRIBUTING.md) first: what
> the project is, the ground rules (pull requests only, the owner approves every
> merge, the repository is public), the first hour and a glossary.

## Features

- **Listening** — audio episodes served byte for byte with seeking (HTTP Range),
  a player with a waveform, speed, sleep timer and "Next", "Continue" from the
  stopping point; progress is kept on the device only.
- **Live streams** — the studio sends 2-second Opus chunks over HTTPS; a server
  worker turns them into HLS (AAC 320 kbit/s) for listeners and publishes the
  recording to the live archive when the stream ends.
- **Reading** — a book-style reader with real page layout, a WebGL page turn,
  themes, font sizes and bookmarks.
- **Video** — safe embeds of YouTube (privacy-enhanced), Rutube, VK and TikTok.
- **Notifications** — Web Push in browsers and Firebase Cloud Messaging on
  Android, by category, without accounts.
- **Four languages** — Russian, Ukrainian, Romanian and Italian, chosen from the
  device language; a missing translation key fails the build.
- **Privacy by design** — no listener accounts, no analytics or trackers, IP
  addresses never stored in clear form; the privacy policy and terms are in the
  app (`/privacy`, `/rules`).
- **Operations** — one-click updates with a verified backup and rollback, daily
  verified backups, encrypted off-server copies, monitoring with Telegram
  alerts, a monthly traffic cap, hardened server defaults.

## Architecture

| Part | Technology | Location |
|---|---|---|
| Server and web interface | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, SQLite (drizzle-orm, better-sqlite3) | `app/`, `components/`, `hooks/`, `lib/`, `db/`, `drizzle/` |
| Live worker | Node.js + FFmpeg, a separate systemd service | `server/live-worker.mjs` |
| Android listener app | Java, WebView, Media3/ExoPlayer, Firebase Cloud Messaging | `android/` |
| Windows author studio | C++, Microsoft Edge WebView2 | `desktop/` |
| Server maintenance | Bash and Node.js scripts, systemd units and timers, nginx | `server/` |
| Owner's Windows tools | PowerShell and `.cmd` launchers | `tools/windows/` |

Both native apps are shells around the same web interface: a server update
changes the interface everywhere without a new app build. Native builds are
needed only when the player, notifications or the bridge change.

Current versions: web 0.9.3, Android 0.9.4 (versionCode 24, targetSdk 36),
Windows studio 0.9.4. Node.js `>=22.13.0 <23`.

A complete description for a newcomer: [docs/owner/PROJECT-BRIEF.md](docs/owner/PROJECT-BRIEF.md).

## Where to start

| You are | Read |
|---|---|
| Given temporary access to help | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Reviewing the project (developer, lawyer, buyer) | [docs/owner/START-HERE.md](docs/owner/START-HERE.md) |
| Continuing development (human or AI) | [docs/owner/HANDOFF.md](docs/owner/HANDOFF.md), then the rules in [CLAUDE.md](CLAUDE.md) |
| Running the server | [docs/operations/OPERATIONS.md](docs/operations/OPERATIONS.md) |
| Publishing the Android app in Galaxy Store | [docs/operations/GALAXY-STORE.md](docs/operations/GALAXY-STORE.md) |
| Making covers and images (sizes for the site, apps and social networks) | [docs/design/COVERS.md](docs/design/COVERS.md) |
| Looking for the legal position | [docs/legal/RIGHTS.md](docs/legal/RIGHTS.md), [docs/legal/LEGAL.md](docs/legal/LEGAL.md) |

## Getting started

```bash
npm ci
cp .env.example .env      # then set ADMIN_PASSWORD and SESSION_SECRET
npm run dev
```

The studio opens after signing in at `/login` with `ADMIN_PASSWORD`; a
signed-in owner sees the listener site with `?mode=listen`. The PC layout needs
a window at least 1024 points wide and a mouse; anything else gets the phone
layout.

Production runs on Ubuntu behind nginx; the first installation is
`server/vps-setup.sh`, every later update `server/update-safe.sh` (see the
operations guide).

## Checks

```bash
npm run lint
npm test                # build + test:guards + test:unit + test:integration (no browser needed)
npm run test:live       # the real live pipeline: FFmpeg and HLS
npm run test:browser    # browser checks; needs Chrome: npx playwright install chrome chromium
npm run test:design     # screenshots of a production build, the phone layout lock
npm run test:reader && npm run test:player-enhancements && npm run test:home-depth && npm run test:phones
```

Browser checks accept a browser path: `TT_BROWSER_EXECUTABLE=/path/to/chrome`.

### Guards

- `tests/guards/suite-complete.mjs` — every check sits in its folder and runs
  from that folder's script; none is left unrun.
- `tests/guards/selectors-alive.mjs` — checks do not look for things the product
  no longer has.
- `tests/guards/doc-links.mjs` — links and paths in documents point to things
  that exist.
- `tests/guards/compat-shims.mjs` — the old script paths still work.
- `tests/guards/licenses.mjs`, `legal-docs.mjs`, `i18n-keys.mjs`,
  `windows-scripts.mjs`, `service-hardening.mjs` — licences, legal documents and
  their promises, translations, Windows script encodings and line endings,
  server service permissions.

New checks are run by mutation: the code is broken on purpose to make sure the
check names the breakage (see `CLAUDE.md`).

CI: `.github/workflows/web-checks.yml` runs on every push to
`design/six-screens` and every pull request — lint, `npm test`, then the browser
checks and walkthroughs. `android-build.yml` builds the APK and
`desktop-build.yml` the Windows installer when their folders change.
`uptime.yml` opens the live site every 15 minutes and fails, emailing the
owner, when it is down, unhealthy or its certificate is about to expire.
Dependabot watches dependencies for security updates.

## Repository map

```
app/            pages and API routes
components/     interface: studio/ — screens, ui/ — shared elements
hooks/          sound capture, live, screen width, the Windows program
lib/            shared logic: storage, media checks, translations (lib/i18n), legal texts (lib/legal)
db/ drizzle/    SQLite schema and migrations
workers/        a browser worker that parses audio files
public/         static files, the downloadable APK (public/app)
android/        the listener app: Java, WebView, Media3, Firebase
desktop/        the Windows author studio: C++ and WebView2
vendor/         vendored CSS with its licence next to it

server/         everything that runs on the server (VPS):
                update-safe.sh — update with a backup and rollback;
                install-operations.sh — systemd services and timers, hardening;
                live-worker.mjs — the live worker; monitor.mjs, notify.mjs — monitoring and alerts;
                backup-*, export-backup.sh, verify-backup.mjs — backups and their verification;
                prune-*, server-cleanup.sh, data-status.mjs — cleanup and reports;
                vps-setup.sh, enable-https.sh — first-time server setup
tools/windows/  the owner's Windows programs: one-click server update,
                encrypted backup to the PC, connecting Google Drive for the
                nightly copy, connecting Telegram alerts, opening a backup
tools/dev/      development tools: icons, the licence inventory, APK publishing,
                the external uptime check
scripts/        ONLY forwarders from old paths — see below
.claude/        roles and workflow for AI assistants (docs/owner/ECC-SETUP.md)

tests/unit/         pure logic, no processes or network
tests/integration/  temporary database, server, ffmpeg, server scripts
tests/browser/      the real build in Chromium
tests/sweeps/       large walkthroughs with screenshots: design, phones, reader, player
tests/guards/       order in the repository itself (see "Guards")
tests/fixtures/     test data: covers, the phone layout lock

docs/owner/       start here, handoff, the project brief, AI assistant setup
docs/releases/    release notes and the work log
docs/operations/  server operations, costs and security, update workflow, Galaxy Store, TURN (historical)
docs/audits/      reviews and audits
docs/legal/       rights, third-party licences, personal data, the legal overview
docs/design/      covers guide, the surfaces contract, the PC redesign
```

### Why `scripts/` exists

Server scripts moved to `server/` and the Windows programs to `tools/windows/`
on 9 October 2026. The old paths keep working because they are still used by:
- the update program on the owner's computer — an older copy that fetches
  `scripts/update-safe.sh`, `scripts/backup-data.mjs`,
  `scripts/verify-backup.mjs` and `scripts/export-backup.sh` from the server;
- timers and services written by the earlier installation;
- commands from older instructions.

`scripts/` contains only two- or three-line forwarders. Edit `server/` and
`tools/`. `tests/guards/compat-shims.mjs` makes sure that every file has a
forwarder, that each forwarder points to the right place, and that an update
from the old program reaches `server/update-safe.sh`.

## Surfaces

The site detects who opened it and gives each their own shell:
- **phone and touch tablet** — the phone shell with a bottom bar;
- **listener on a PC** — the "Sound Studio" site with sections in the top bar;
- **the Windows program** — the same, without "Get the app";
- **the author** — the studio;
- **Android** — the native player.

The contract is in [docs/design/SURFACES.md](docs/design/SURFACES.md) and is
enforced by `tests/browser/surfaces.mjs`.

## Branches

| Branch | Role |
|---|---|
| `design/six-screens` | main and default branch: the server updates from it (fast-forward only, history is never rewritten); CI and the APK and EXE builds run on it |
| `feature/plugin-system-v1` | the owner's draft (PR #5), left as is |
| `fix/…`, `claude/…` and other topic branches | working branches; GitHub deletes them after a pull request is merged |

On 12 December 2026 all merged branches and `design/cinema-home` were deleted.
The Telegram bot for Blender (formerly the `blender-helper-bot` branch) moved
with its full history to its own private repository
`Mrdjdark777-gif/blender-helper-bot`.

## Security and secrets

The SSH key, the server `.env`, `firebase-service-account.json` and the APK
signing key are never in the repository, in archives or in conversations;
where they are kept is not written anywhere in the repository. Checked across every
branch and every version of every file on 12 December 2026. Server hardening and
costs: [docs/operations/COSTS-AND-SECURITY.md](docs/operations/COSTS-AND-SECURITY.md).

## Licence

Proprietary. See [`LICENSE`](LICENSE). Third-party components keep their own
licences: [docs/legal/LICENSES.md](docs/legal/LICENSES.md) and
`docs/legal/third-party-licenses.csv`.
