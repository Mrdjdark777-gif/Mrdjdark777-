# True Thrills — what it is and where to start

An index for whoever receives the project: the owner, a developer, a lawyer or
a buyer. An AI assistant continuing the work starts with
`docs/owner/HANDOFF.md`. Someone given temporary access to help starts with
`CONTRIBUTING.md` in the root.

**True Thrills** is a self-hosted platform for podcasts, stories, video and
live audio streams of one channel. Three parts: the site and web app (Next.js
on our own server), the listener app for Android, and the author's studio for
Windows. All content is free; support is voluntary donations only.

---

## For the owner: releasing a version

1. Read what changed: the git history and `docs/owner/HANDOFF.md` ("Current
   state"); release notes are in `docs/releases/`.
2. Update the server (`docs/operations/OPERATIONS.md`). Three ways:
   `tools/windows/TrueThrills-Update.cmd` from Windows in one click,
   `tt-update` in Termux on a phone, or `server/update-safe.sh` on the server
   itself. The script makes a backup, applies migrations and stops with a clear
   message if the build fails.
3. The APK and EXE are built by GitHub Actions by themselves when `android/` or
   `desktop/` changes on `design/six-screens`; by hand: Actions → Build Android
   APK or Build Windows EXE → Run workflow, branch `design/six-screens`. The
   APK signing key stays the same (it is in GitHub Secrets).
4. In the author settings, set your own HTTPS donation link; the support button
   appears in the listener's header and on the live screen.
5. Check a live stream end to end: go live → end the stream → the finished
   recording in the live archive (it must not appear in "Listen", which holds
   episodes only) → listen with the PC switched off. During the stream itself
   the PC is needed as the sound source.
6. Backups: every night the server sends an encrypted copy to Google Drive by
   itself (connected on 14 December; to reconnect,
   `tools/windows/TrueThrills-GoogleDrive.cmd`, steps in OPERATIONS.md). Now
   and then download a copy to the PC (`tools/windows/TrueThrills-Backup.cmd`)
   and check that it opens (`tools/windows/TrueThrills-Restore.cmd`): only a
   copy that opens is a backup.

---

## For a developer

| Step | Where to look |
|---|---|
| 1. The whole project | `docs/owner/PROJECT-BRIEF.md` |
| 2. Where the project is now and what is next | `docs/owner/HANDOFF.md` |
| 3. Commands, dependencies, CI, repository map | `README.md` |
| 4. Server: update, backups, restore | `docs/operations/OPERATIONS.md` |
| 5. Working rules for AI assistants | `CLAUDE.md` |
| 6. Rules and glossary for temporary helpers | `CONTRIBUTING.md` |
| 7. Image sizes: site, apps, social networks | `docs/design/COVERS.md` |

Getting started:

```bash
npm ci
npm run lint
npm test          # build plus the guard, unit and integration suites; needs ffmpeg and a JDK
npm run dev
```

Browser suites and screen audits run separately: `npm run test:browser`,
`npm run test:design`, `npm run test:live`, `npm run test:reader`,
`npm run test:player-enhancements`, `npm run test:home-depth`,
`npm run test:phones`.

Directories:

- `app/`, `components/`, `hooks/`, `lib/` — the site and web app (Next.js 16,
  React 19, TypeScript);
- `db/`, `drizzle/` — the SQLite schema and migrations (latest 0012);
- `android/` — the listener app: Java, WebView, Media3, Firebase;
- `desktop/` — the author studio: C++ and WebView2;
- `server/` — server maintenance: update with rollback, verified backups,
  cleanup, monitoring, the live worker;
- `tools/windows/` — the owner's Windows programs (update, backup, restore);
  `tools/dev/` — icons, the licence inventory, APK publishing;
- `scripts/` — only forwarders from old paths (the server timers and the old
  update program call them); edit in `server/` and `tools/`;
- `tests/` — checks by folder: `unit/`, `integration/`, `browser/`, `sweeps/`,
  `guards/`, data in `fixtures/`; `tests/guards/suite-complete.mjs` makes sure
  none is left unrun and each sits in its folder;
- `docs/` — documents by section: `owner/`, `releases/`, `operations/`,
  `audits/`, `legal/`, `design/`;
- `workers/`, `public/`, `vendor/` — a browser worker for audio files, static
  files, vendored CSS.

---

## For a lawyer

| Question | Document |
|---|---|
| Licence and rights holder | `LICENSE` in the root |
| The rights position and what is still to decide | `docs/legal/RIGHTS.md` |
| Third-party components and their licences | `docs/legal/LICENSES.md` |
| What personal data passes through the system | `docs/legal/PRIVACY-DATA.md` |
| The legal part: what is done, what to fill in, what the community implies | `docs/legal/LEGAL.md` |
| Machine-readable inventory of every third-party package | `docs/legal/third-party-licenses.csv` |

What to know straight away:

- **The rights holder is Dumitru Paiul.** The name appears only in documents:
  `LICENSE`, `docs/legal/RIGHTS.md` and this file. The product itself
  deliberately does not carry it — it shows the channel name. An automated
  check guards both directions: the name must not disappear from the documents
  and must not return to the code.
- **The licence is proprietary: all rights reserved.** Access to the code grants
  no rights by itself — including receiving this repository or an archive of
  it. Permissions are granted only in writing. The repository is public for
  viewing; see `docs/legal/RIGHTS.md`.
- **Of 653 third-party packages, 188 are shipped.** The vast majority are under
  permissive licences. Four need a closer look; they are named in
  `docs/legal/LICENSES.md`.
- **The system collects little personal data.** There is no registration; names,
  emails and phone numbers are never asked for; listening marks never leave the
  device; there is no analytics and no third-party tracker in the code. IP
  addresses are never stored in clear form in the app database. Details and
  retention periods: `docs/legal/PRIVACY-DATA.md`. The privacy policy and rules
  are in the app (`/privacy`, `/rules`, four languages).

The licence inventory is generated by a script and checked automatically: it
cannot go stale unnoticed.

---

## What the project does not and must not contain

- a `.env` with the real server settings — only the `.env.example` template with
  empty values;
- the private SSH key to the server;
- `firebase-service-account.json` and `google-services.json`;
- the Android signing key;
- `node_modules/`, `.next/`, `data/` — they are installed and created anew.

## The author's material

Covers, sound, live recordings and the texts of publications are not in the
repository: they live on the server in the data directory. The images in
`tests/fixtures/` are for automated layout checks only.
