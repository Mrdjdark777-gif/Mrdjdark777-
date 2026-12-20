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
| 2 | Build secrets were readable by a build from any branch | the Android build runs in a protected environment | `.github/workflows/android-build.yml`, `tests/guards/release-secrets.mjs` |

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
  close this, outside the repository.

`server/install-operations.sh` installs all of this during an ordinary update.
Every step is checked (`nginx -t`, `sshd -t`) and rolled back on failure
without breaking the site. As of 15 October it had only been run in a sandbox
with stubs instead of nginx, sshd and apt. The visitor-address step is covered
by `tests/unit/trust-proxy.mjs` and `tests/integration/trust-proxy-step.mjs`
(real bash, stubs instead of nginx and systemctl).

## Keys and passwords

The repository is public. **Neither the code nor the git history contains keys,
passwords, the APK signing file or the Firebase key**, and `.gitignore` keeps
such files out. Where they are kept and how they are protected is known only to
the owner and is deliberately not written here or anywhere else in the
repository.

## What the owner does by hand

The owner keeps his own private checklist for the accounts, keys and the
hosting (spending alerts, two-step sign-in, backups of keys). It is not part of
the repository.
