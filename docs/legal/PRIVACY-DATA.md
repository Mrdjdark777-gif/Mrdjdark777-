# What personal data passes through the system

A technical description compiled from the code and the database schema. It is
not the privacy policy and not a legal assessment: it is the source material a
lawyer can write a policy from, and the source the in-app policy
(`lib/legal/`) is written from.

First written on 22 September 2026, updated 12 December 2026. Verifiable
places are given as file paths.

## In short

The system deliberately collects little. There is no registration and no
listener accounts; names, emails and phone numbers are never asked for. The
owner signs in alone, with a password. Listening progress never leaves the
phone.

But "little" is not "nothing", and three caveats matter more than general
statements. First: on Android below 13, the notification subscription is
switched on **without a dialog**. Second: the web server writes an access log
with IP addresses by default. Third: external videos and images are loaded
from third-party platforms. The details below are exactly what a reviewer will
ask about.

## What is stored on the server

| What | Where | How long it lives |
|---|---|---|
| Notification subscription | `push_subscriptions` | until unsubscribed |
| Notification queue | `push_outbox` | deleted a day after expiry |
| Marks of sent events | `push_events` | indefinitely, event id only |
| Live-stream listener sessions | `peers` | deleted after 60 seconds without a signal |
| Attempt counters | `rate_limits` | deleted when the window expires |
| Open and listen counters (`/api/usage`, `lib/usage.ts`) | a hash of episode id + a random session code in `rate_limits`; the total per publication in `settings` (`usage:<id>`) | the session hash 24 hours; totals as anonymous sums while the publication exists |
| Publications, live streams, recordings | `posts`, `broadcasts`, `live_recordings` | the author's material, not listeners' |
| Owner sign-in | session cookie | for the cookie's lifetime |

### Notification subscription

`db/schema.ts`, table `push_subscriptions`. Stored:

- **delivery address** (`subscription`) — either a Web Push endpoint or an FCM
  token. It identifies a specific device and is issued by Google or the
  browser. It contains no name or email, but it is tied to a device, so it is
  pseudonymous personal data;
- **interface language** (`locale`) — ru, uk, ro or it;
- **chosen categories** (`preferences`) — a bit mask: live streams, episodes,
  stories;
- **timestamps** of creation and last check;
- **`manage_hash`** — a hash that lets a device manage its own subscription
  without knowing anyone else's.

Unsubscribing deletes the record. Registrations are limited to 10 per hour
per address.

**Consent is not always asked, and this must be known precisely.** On
Android 13 and newer the system shows a notification-permission dialog, and
without it there is no subscription. On Android 12 and older there is no such
dialog in the system: `NativeBridge.autoEnableIfNeeded()` treats permission as
granted and subscribes the device by itself at first launch. A person can turn
notifications off in the app, after which the auto-subscription never fires
again — but the first subscription happens without a separate action on their
part.

**The token is requested before any consent.** `FirebaseMessaging.getToken()`
is called when the app starts, not at the moment of subscribing. That is a
request to Google, and it happens whether or not the person turns
notifications on. Firebase auto-initialisation is not disabled in the
manifest.

### What is NOT stored

- **IP addresses do not reach the app database in clear form.** An address is
  used only for the attempt counter and is turned into HMAC-SHA256 with a
  server secret before it is written (`lib/rate-limit.ts`, function `key`).
  The address cannot be recovered from the database row, the row deletes
  itself when the window expires, and the address is read at all only when
  `TRUST_PROXY=true`. Until 12 December the live server had this off, so no
  address was read and all visitors shared one counter. The update now turns
  it on after checking that nginx supplies the address itself
  (`server/trust-proxy.mjs`); this matches what the in-app policy already
  says about a hashed IP address used for rate limiting.

  **This is about the database, not the whole server.** `server/vps-setup.sh`
  neither disables nor anonymises the nginx access log, which by default
  records the IP, User-Agent and requested address with its parameters. Until
  that setting changes, such a log exists on the server. Its retention is set
  by the operating system's log rotation, not by the app.
- **The app collects no advertising identifiers and no analytics.** The code
  has no Google Analytics, no pixels and no third-party SDKs other than
  Firebase for notification delivery. The app does not store the User-Agent
  itself — but it is in the web-server log, see above.
- **The shipped product has no comments, profiles or private messages**, so
  no user content either. The community code (listener profile and live-stream
  comments) is in the project but switched off: see the next section.

### The policy and rules live in the app itself

`/privacy` and `/rules`, four languages, text in `lib/legal/`; the privacy policy also has an English translation at `/privacy?lang=en`, which the phone language never selects. The author fills
in the data controller and the contact address in the studio (done on
11 December 2026); while they are empty, the pages say honestly that the
document is not filled in. The legal overview and how to switch on the
community: `docs/legal/LEGAL.md`.

### The community is off and is switched on deliberately

`lib/community/`, `COMMUNITY_ENABLED`. The module will not switch itself on:
besides `COMMUNITY_ENABLED=true` it requires a valid HTTPS address for the
privacy policy and a contact address, and refuses to run with the `CHANGE_ME`
placeholder. While it is off, the app creates no profiles, accepts no comments
and shows no profile sign-in.

Switching it on changes the picture, and it is a decision, not a setting:

- user content appears, and with it the duty to moderate it — and Google
  Play's UGC rules for the Android app;
- nicknames, sign-in code hashes and comment texts appear in the database;
  comments are kept for 30 days and then delete themselves;
- the statement above that there is "no user content" stops being true, and
  this document has to be rewritten together with the policy.

A profile is created without a name, email or phone: the app issues a
nickname and a sign-in code and stores only the hash of the code. A member
can export their data and delete the profile together with all comments; both
keep working after the community is switched off.

### Listening progress stays on the device

`lib/listening-progress.ts`. Where a person stopped, what they have already
opened and which cards they dismissed — all of this lives in the browser's or
WebView's `localStorage` and is never sent to the server. Clearing the app's
data erases these marks completely.

## Who receives data outside

- **Google (Firebase Cloud Messaging)** delivers notifications on Android.
  Google receives the device token and the notification text. It is a data
  processor; the terms are the Firebase and Google APIs Terms of Service.
- **Google (Google Drive)** stores the nightly encrypted backups
  (`server/drive-backup.sh`, since 13 December 2026). The copy is encrypted on
  the server with the owner's password before it leaves; Google has no key. It
  is a data processor for this storage; the terms are Google's.
- **The browser's push service** (for web subscriptions) — Mozilla, Apple or
  Google, depending on the browser. The notification content is encrypted on
  the server with the device's keys (`lib/push.ts`), so the push service
  cannot read it.
- **External videos.** Embedded through the platform's iframe (YouTube as
  `youtube-nocookie`, Rutube, VK, TikTok). Opening a page with such a video is
  a request from the person's browser to the platform, with their IP and
  User-Agent, before they press "play". `youtube-nocookie` reduces what is
  sent but does not reduce it to nothing. The same applies to covers given as
  an external link.
- **Links to the author's platforms and to support** are ordinary links:
  following them is the person's choice.

The actual list of requests to third parties has to be captured by
intercepting traffic on a phone and in a browser. The code shows who can be
called, not what exactly leaves: that check has not been done.

## Where the data physically lives

The project's own Oracle Cloud server, directory `/opt/truethrills`, a SQLite
database, files on the same disk. Domain `truethrills.com`. The location of
the data centre and the jurisdiction are confirmed by the owner; the code does
not fix them.

Backups (`server/backup-service.sh`, `server/backup-data.mjs`) include the
whole database, and therefore the subscriptions table. The server makes one
copy a day and keeps the last five in `/var/backups/truethrills`, which only
root and the service account can read (`chmod -R u=rwX,g=rX,o=`); the copy of
the server `.env` inside a backup is readable by root alone (600). On the
server the copies are not encrypted. The owner can take a copy off the
server to his computer; such a copy is encrypted with his password before it
leaves the server (`server/export-backup.sh`). Every night an encrypted copy
also goes to the owner's Google Drive (`server/drive-backup.sh`); there the
newest copies within 12 GB are kept and older ones are deleted automatically.

## Access

Listeners see no data at all. The owner is the only account; sign-in is by a
password from `.env`, and the owner binding is stored in `settings`. There is
no second administrator.

## To settle with a lawyer

1. ~~Whether a privacy policy is needed~~ — there has been one since
   29 September, structured after GDPR Article 13 since 14 October
   (`/privacy`, `lib/legal/`).
2. Auto-subscription on Android 12 and older: whether to keep it at all, and
   if so, what to show the person before it. Right now it happens silently.
3. Whether consent to processing is needed and in what form: the notification
   subscription is already asked for explicitly, but there is no written
   wording for it.
4. How to answer deletion requests: technically, unsubscribing erases the
   only record about a person, but the procedure is not written down anywhere.
5. Age restrictions of the audience and content labelling.
6. Google Play requirements if the app goes to the store: a Data Safety
   declaration is needed, and its content must match this document.
