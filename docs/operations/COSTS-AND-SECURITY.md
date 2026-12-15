# Costs, limits and protection (15 October 2026)

The owner: "I am not going to spend money on this app for now… there must be
no costs at all, and if anything starts I must know at once." This file lists
what can cost money, what the code puts in place and what has to be done by
hand in Oracle and Telegram.

## What can cost money

| What | Cost | Why |
|---|---|---|
| Oracle Cloud server (Ampere, Always Free) | 0 | free tier |
| Oracle outbound traffic | 0 up to 10 TB a month | paid beyond that, **but only if the account has been upgraded to Pay As You Go** |
| Android notifications (Firebase Cloud Messaging) | 0 | FCM does not charge for messages |
| GitHub, code and checks | 0 | public repository |
| Telegram bot for alerts | 0 | |
| Domain truethrills.com | once a year at the registrar | the only planned expense |

The key point: **an Oracle account on the Free Tier cannot be charged at
all** — paid resources simply cannot be created on it. A bill is possible only
if the account has been upgraded. That is the real "hard limit", and only the
owner can check it (below).

In listeners: 10 TB is roughly 4 million minutes of 320 kbit/s audio a month,
i.e. tens of thousands of hours. That is a lot for a channel; the danger is not
listeners but a robot downloading episodes in a loop.

## What the code does

1. **Monthly traffic counter** — `server/traffic.mjs`, counted by the monitor
   (`server/monitor.mjs`, every 5 minutes) from `/proc/net/dev`. The limit is
   `TRAFFIC_MONTH_LIMIT_GB` in `.env`, **8000 GB** by default (80% of the free
   10 TB, with a margin). At 50% and 80% an alert is sent, once each per month.
2. **Emergency stop** — at the limit the monitor creates
   `data/operations/traffic-stop`, and until the 1st of the month listeners get
   no episode audio and no live stream (`lib/traffic-pause.ts`, response 503).
   The author works as usual. The flag clears itself with the new month; to
   raise the limit, change `TRAFFIC_MONTH_LIMIT_GB`.
3. **Per-IP limits in nginx** — 30 requests a second with a burst of 200 and
   60 simultaneous connections; the excess gets 429. A robot cannot download
   episodes over a hundred connections. The nginx version is hidden from
   responses.
4. **Telegram alerts** — `server/notify.mjs`: site failure, low disk space,
   certificate, backups, the live worker, traffic. "All good again" arrives as
   one message once the trouble has passed.
5. **Copy to Google Drive** (13 December) — every night the server sends an
   encrypted, verified copy to the owner's Google Drive (`server/drive-backup.sh`,
   12 of the free 15 GB, access only to its own files); after 3 days without an
   off-server copy, Telegram says so once a day.
   Insurance against Oracle reclaiming an idle Always Free machine or cutting
   the free tier again.
6. **External check** (13 December) — `.github/workflows/uptime.yml` opens the
   site from GitHub every 15 minutes and emails on failure or a certificate
   with less than 14 days left. It does not depend on the server, so it also
   catches the case when the server and its Telegram alerts are gone. Free:
   Actions minutes are free for a public repository.

## Protection

Already in place before: HTTPS; author sign-in by password with limited
attempts; HttpOnly and SameSite sign-in cookie; request-origin checks; request
size limits; upload content checks; the app runs as a separate user without
administrator rights; the data directory is closed (700), `.env` is 640; copies
are encrypted with a password before they leave the server.

Added on 15 October:

- **security headers** on every response (`next.config.ts`): the site cannot be
  embedded in someone else's page, the browser does not guess file types,
  HTTPS is pinned for a year (HSTS), camera and geolocation are disabled;
- **SSH by key only**, root sign-in closed (applied only if the server already
  has a key — otherwise the owner would be locked out);
- **fail2ban** — an address that brute-forces SSH or hammers the site beyond
  the limit is blocked for an hour;
- **automatic Ubuntu security updates**;
- **the Firebase key on the server** is 640, readable only by the service.

Added on 12 December:

- **real visitor addresses** (`TRUST_PROXY`, `server/trust-proxy.mjs`). The
  live server had this setting off, so for the app the whole internet was one
  visitor: ten wrong passwords from anyone locked the owner out of sign-in for
  ten minutes, notification sign-up had no per-address limit, and the usage
  counter shared one limit across all listeners. The update now reads the
  nginx configuration (`nginx -T`) and turns the setting on only if every
  place that passes requests to the app sets `X-Real-IP $remote_addr` and
  nothing rewrites the address from a header (`real_ip_header`). If nginx
  stops doing this, the setting is turned off again: otherwise a visitor could
  send any address and bypass the sign-in limit. The app listens only on
  127.0.0.1, so nginx is the only way in.

Added on 13 December, after a security audit from an attacker's point of view
(read-only review of the code at `30ec906`; the live server was not attacked):

| # | Hole | Fix | Where |
|---|---|---|---|
| 1 | Anyone could take all 50 live seats with a script and keep them; real listeners saw "the live is full" | at most `LIVE_SEATS_PER_ADDRESS` (4) seats and 20 joins per 10 minutes from one address | `app/api/live/route.ts`, migration `0012` |
| 4 | The server update ran the install scripts of all 653 npm packages as root | `npm ci --ignore-scripts`, scripts only for `better-sqlite3` and `esbuild`; a new dependency with an install script stops the checks | `server/install-deps.sh`, `tests/guards/install-scripts.mjs` |
| 5 | Downloading 8 TB on purpose switched audio off for everyone until the 1st | at most `TRAFFIC_ADDRESS_DAY_GB` (30 GB) of audio per address per day, counting what was actually sent | `lib/rate-limit.ts` |
| 6 | A thousand made-up phone tokens filled the notification device limit | a new FCM token is checked with Google (`validate_only`) before it is saved | `lib/push.ts` |
| 7 | Password guessing and a sign-in with a stolen password went unnoticed | a Telegram message on every studio sign-in and on 20+ failed passwords in an hour | `lib/auth-events.ts`, `server/auth-alerts.mjs` |
| 8 | The Windows studio opened any website inside its own window (a fake sign-in page would look like the app) | other sites open in the normal browser; studio 0.9.4 | `desktop/client.cpp` |
| 9 | The content security policy allowed scripts from anywhere | `script-src 'self' 'unsafe-inline'`, no `eval`; `worker-src 'self' blob:`; `form-action 'self'` | `next.config.ts` |
| 10 | Failed live recordings were downloadable by link; the open counter could be inflated | failed recordings are owner-only; at most 3 counted opens per post per address per day | `app/api/live-stream/route.ts`, `app/api/usage/route.ts` |
| 2 | The APK signing key sat in repository-wide GitHub secrets, readable by a build from any branch | the Android build runs in the `android-release` environment; the owner moves the secrets there (below) | `.github/workflows/android-build.yml`, `tests/guards/release-secrets.mjs` |

Not closed by code, and why:

- **`next build` still runs as root.** Install scripts are closed (item 4), but
  build-time code of dependencies still runs with root rights. Building as a
  separate user needs a different ownership model for `node_modules` and
  `.next` (the code is root-owned on purpose, see `server/install-operations.sh`)
  and a test on a real server. Next step.
- **Web push subscriptions** (browsers, not the Android app) cannot be checked
  without showing the listener a notification; they stay limited to 10 per
  address per hour.
- **The GitHub account and the owner's PC** are the keys to everything: whoever
  holds them can put code on the server and sign the app. Only the owner can
  close this — steps 4 and 5 below.

`server/install-operations.sh` installs all of this during an ordinary update.
Every step is checked (`nginx -t`, `sshd -t`) and rolled back on failure
without breaking the site. As of 15 October it had only been run in a sandbox
with stubs instead of nginx, sshd and apt. The visitor-address step is covered
by `tests/unit/trust-proxy.mjs` and `tests/integration/trust-proxy-step.mjs`
(real bash, stubs instead of nginx and systemctl).

## Keys

The repository is public. Checked on 15 October and again on 12 December:
**neither the code nor the whole git history contains keys, passwords, the APK
signing file or the Firebase key**. `.gitignore` was extended so that such
files cannot get there by accident.

Where each one must live:

| Key | Where | Why |
|---|---|---|
| server `.env`, Firebase key | on the server only | the server does not work without them; closed by permissions, encrypted in exported copies |
| SSH key (`D:\True Thrills\Private SSH - Key\…`) | on the owner's PC only, plus a copy on a USB stick | it is the way into the server |
| APK signing key (`.jks`, alias `truethrills`, certificate SHA-256 `E3:DF:99:3D:…:D9:A9`) and its password | GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`); since 15 December also `D:\True Thrills\Private SSH - Key\TrueThrills-signing-key-2026-12-15.tar.gz.enc` (encrypted with the backup password, opens with `TrueThrills-Restore.cmd`; checked by the owner), the owner's Telegram chat with the bot, and a USB stick (the owner to copy it there). Exported once by a workflow that was removed afterwards (pull requests #23 and this one) | lose it and you cannot update the app; have it stolen and someone can release a fake under your name |
| backup password | the owner's password manager; on the server in `/var/lib/truethrills-drive` (root only) for the nightly Drive copies | forget it and no copy opens |
| Google Drive app key (Client ID and secret) | `D:\True Thrills\Private SSH - Key\Google Drive backup key - Client ID and Client secret.txt`; on the server in `/var/lib/truethrills-drive` | needed only to reconnect the Drive; if it leaks, delete the client in Google Cloud and create a new one |

What to do on the PC (once):

1. Turn on **BitLocker** for drive D: (Windows Pro: Start → "Manage
   BitLocker"). On Windows Home, the free **VeraCrypt**: create an encrypted
   container and move the key folder into it.
2. Passwords for the APK key, Oracle, GitHub and email — in a password manager
   (for example the free Bitwarden), not in a text file.
3. A copy of the keys on a USB stick kept at home, separately from the PC.
4. Never send keys through messengers, email or clouds — neither to yourself
   nor to others.

## What the owner does by hand

### 1. Check that the Oracle account is free

Oracle Cloud → profile in the top right → **Tenancy**, or **Billing & Cost
Management → Upgrade and Manage Payment**. If it offers "Upgrade your account",
the account is on the Free Tier and cannot be charged. If it says "Pay As You
Go", the account is paid: then step 2 is mandatory, and going back to free is
only possible through Oracle support. Oracle renames menu items; if you cannot
find it, send a screenshot.

### 2. An email alert on any spending

Oracle Cloud → **Billing & Cost Management → Budgets → Create Budget**: amount
**1 USD** a month, alert rule **Actual spend** above **1%**, address — your
email. If even a cent is ever spent, the email arrives the same day. Worth
doing on a free account too.

### 3. Server alerts in Telegram

1. In Telegram open **@BotFather** → `/newbot` → choose a name → it sends a
   token.
2. Open your new bot and press **Start**.
3. Update the server first (the new code must be there). Then on the PC in
   PowerShell — the command goes straight through ssh; an old copy of the
   programs on the PC does not get in the way:

```powershell
$k='D:\True Thrills\Private SSH - Key\ssh-key-2026-09-06.key'; $s=Read-Host -AsSecureString 'Bot token'; $t=[Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); $t | ssh -i $k ubuntu@129.152.8.230 'cd /opt/truethrills && sudo node server/set-telegram.mjs'
```

In the current copy of the programs the button
`tools/windows/TrueThrills-Telegram.cmd` does the same with a double click
(it runs `TrueThrills-Server.ps1 -Action Telegram`). Connected on 15 December
2026: the bot "True Thrills Server"; the test message arrived. Run it again
only to change the bot.

Paste the token — the server finds your chat itself and sends a test message.

### 4. GitHub: the account and the signing key (audit, 13 December)

Whoever controls the GitHub account controls the server (the next update runs
whatever is on `design/six-screens`) and, through the build secrets, the APK
signing key.

1. **Sign-in:** GitHub → Settings → Password and authentication → add a
   **passkey** (or an authenticator app). Remove SMS as a second factor if it
   is there. Save the recovery codes in the password manager.
2. **What else has access:** Settings → Applications (OAuth and GitHub Apps),
   Developer settings → Personal access tokens, SSH and GPG keys, and in the
   repository Settings → Deploy keys. Remove everything you do not recognise.
3. **Signing key in a protected environment:** repository → Settings →
   Environments → **New environment** `android-release` → Deployment branches
   and tags → **Selected branches** → add `design/six-screens`. Then in that
   environment → **Add environment secret** three times, with the same names and
   values as now: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
   `GOOGLE_SERVICES_JSON_BASE64`. Run **Build Android APK** once by hand to make
   sure it still signs. Only after that delete the three from Settings →
   Secrets and variables → Actions (repository secrets). Until they are
   deleted there, a build from any branch can still read them.
4. **Main branch:** Settings → Rules → Rulesets → New branch ruleset for
   `design/six-screens`: **Restrict deletions** and **Block force pushes**.

### 5. The PC: the SSH key and the passwords (audit, 13 December)

The update never asks for the SSH key's password, so the key has none: any
program that reads `D:\True Thrills\Private SSH - Key` gets the server.

1. Give the key a password, in PowerShell:
   `ssh-keygen -p -f "D:\True Thrills\Private SSH - Key\ssh-key-2026-09-06.key"`.
   The update and backup windows will then ask for it; to type it once per
   Windows session, turn on the **OpenSSH Authentication Agent** service
   (Services → set to Automatic → Start) and run
   `ssh-add "D:\True Thrills\Private SSH - Key\ssh-key-2026-09-06.key"`.
2. Move the studio password, the backup password and the other passwords from
   documents into a password manager (Bitwarden or KeePassXC), then delete the
   documents and empty the Recycle Bin.
3. BitLocker or VeraCrypt for drive D: (see Keys above) — then a stolen or
   lost PC does not give out the key.

### 6. Google and Oracle: two-step sign-in (14 December)

The Google account thrillstrue@gmail.com now holds the encrypted server copies
and the Google Cloud project; the Oracle account can delete the server itself.

1. **Google:** myaccount.google.com → Security → **2-Step Verification** → on;
   add a passkey or an authenticator app. Save the backup codes in the password
   manager.
2. **Oracle Cloud:** the profile in the top right → your user → security
   settings → **multi-factor authentication** → enable with an authenticator
   app. Oracle renames menu items; if you cannot find it, send a screenshot.
3. The Google Cloud project needs no billing account: ignore the "Start your
   Free Trial" banner, it asks for a card.
