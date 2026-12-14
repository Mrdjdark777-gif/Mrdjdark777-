# True Thrills — server operations from Windows, a phone or the server

Domain: https://truethrills.com. Server: `ubuntu@129.152.8.230`, directory
`/opt/truethrills`. Check first that this is really the current server. You
need working SSH access; never send a password or key into a chat.

The server is updated from the **`design/six-screens`** branch, fast-forward
only.

## Updating from Windows

Use the program copy on the PC (the code folder with `package.json` and
`tools`). The commands below run on the PC; the script sends the server
commands through SSH.

The simplest way is a double click on `tools\windows\TrueThrills-Update.cmd`.
The same from PowerShell:

```powershell
$Key = Read-Host 'Path to your SSH key; Enter if sign-in already works without it'
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\windows\TrueThrills-Server.ps1 -Action Status -KeyPath $Key
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\windows\TrueThrills-Server.ps1 -Action Update -KeyPath $Key
```

For a different SSH account add `-Server 'user@address'`. To install exactly a
verified commit add `-ExpectedCommit 'full SHA'`. The PC and PowerShell do not
have to stay on after the update finishes: the services run on the VPS under
systemd.

What `Update` does: checks that the tracked code is clean and can be
fast-forwarded; fetches the target commit; refuses to update during an active
live stream; installs FFmpeg if missing; stops the services; makes a verified
copy before any schema change; updates dependencies and code, builds, applies
migrations; turns on `LIVE_ENABLED` and the services and timers; checks
health. `.env` is never replaced from the archive. The original APK signing key
is kept.

Success is two lines near the end, printed by `server/update-safe.sh` in
Russian: «Выложен коммит: …» ("Deployed commit") and «Сборка совпадает с
кодом: …» ("Build matches the code"), followed by
`Updated successfully to …`. Without the second line the update did not
arrive.

If the branches diverged or there are local changes, fix it with an assistant
while preserving the work; do not run `reset --hard`. If the update fails after
the code changed, the services stay stopped and the previous SHA is printed. Do
not repeat migrations blindly: find the cause first, or restore a compatible
pair of code and database.

## A copy on the PC

After a successful update, outside a live stream — double click
`tools\windows\TrueThrills-Backup.cmd`, or:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\windows\TrueThrills-Server.ps1 -Action Backup -KeyPath $Key
```

It asks for a password, makes a verified copy on the server, encrypts it and
downloads it to `Documents\TrueThrills-Backups` as `.tar.gz.enc`. The script
compares the SHA256 of the downloaded file with the server's and only then
deletes the temporary transfer file. The server keeps its own copies. The
Android signing key is not extracted from GitHub Secrets: the owner must keep
his own private copy of it.

`tools\windows\TrueThrills-Restore.cmd` opens a downloaded copy again.

### Every night, to Google Drive (since 13 December 2026)

The server itself sends an encrypted copy to the owner's Google Drive every
night; the PC is not needed. `truethrills-drive.timer` runs
`server/drive-backup.sh` at 05:00, an hour after the server's own copy:

1. It takes the newest verified snapshot; if it is already on the Drive, it
   does nothing.
2. It packs and encrypts it exactly like the manual copy (same password, same
   format): `tools\windows\TrueThrills-Restore.cmd` opens it. The archive is
   streamed to the Drive, so the server never needs space for a second copy.
3. It uploads under a temporary name (`….partial`), compares the MD5 on the
   Drive with what was sent, and only then gives it its real name. A broken
   upload is deleted.
4. It keeps the newest copies that fit in **12 GB** of the free 15 GB (to
   change: `sudo systemctl edit truethrills-drive`, `Environment=DRIVE_BUDGET_GB=…`), deleting from the oldest — permanently, not to the Drive's trash,
   which would still take space. The newest old copy stays until the new one is
   verified. Files it did not create are never touched.
5. During a live stream it waits an hour; on any failure systemd retries an
   hour later (up to five times).

Access is narrow (`drive.file`): the server sees only the files it created in
the folder `TrueThrills-Backups`, nothing else on the Drive. The Google key and
the copy password live in `/var/lib/truethrills-drive`, root only. Honest
limits: whoever takes over the server also gets that password and can delete
the copies on the Drive. Only a manual copy on the PC is out of the server's
reach, so take one by hand now and then (say, monthly).

The log: `sudo journalctl -u truethrills-drive -n 50`. Run it now:
`sudo systemctl start truethrills-drive`.

**State on 14 December 2026:** connected. Google Cloud project "True Thrills
Backup" (`true-thrills-backup`), OAuth client "True Thrills Server" (Desktop
app), scope `drive.file` only, app published "In production", account
thrillstrue@gmail.com. The first copy reached the Drive the same evening. The
client ID and secret are in
`D:\True Thrills\Private SSH - Key\Google Drive backup key - Client ID and Client secret.txt`;
`rclone.exe` 1.76.1 (checked against the official SHA256SUMS) lies in the PC
copy's `tools\windows`.

#### Connecting the Drive (the owner, once, about 15 minutes)

Google is switching off rclone's shared app key in 2026, so the owner needs his
own (free). Nobody else ever needs the Google password: it is typed only on
Google's own page.

1. <https://console.cloud.google.com> → create a project, e.g. "True Thrills
   Backup".
2. APIs & Services → Library → **Google Drive API** → Enable.
3. Google Auth Platform (OAuth consent screen) → Get started: app name
   "True Thrills Backup", your email, audience **External**, contact email →
   Create.
4. Data Access → Add or remove scopes → tick
   `…/auth/drive.file` ("only the specific files you use with this app") →
   Update → Save. Nothing else.
5. Audience → **Publish app** → Confirm. In "Testing" Google cuts the access
   every week. The button stays grey until Branding is filled in: home page
   `https://truethrills.com`, privacy policy `https://truethrills.com/privacy`,
   terms `https://truethrills.com/rules`, authorized domain `truethrills.com`
   → Save. No logo: a logo would require Google's verification.
6. Clients → Create client → type **Desktop app** → Create. Save the Client ID
   and Client secret in the password manager.
7. Download rclone from <https://rclone.org/downloads/> (Windows, Intel/AMD —
   64 Bit), unpack it and put `rclone.exe` next to
   `TrueThrills-GoogleDrive.cmd`. On the owner's PC `.zip` files open in
   WinRAR, so File Explorer's "Extract all" is greyed out: open the archive in
   WinRAR and use "Extract To".
8. After the server update, double click `tools\windows\TrueThrills-GoogleDrive.cmd`:
   Client ID, Client secret, the copy password twice (**the same** as for the
   manual copy), then Google opens in the browser. Sign in and allow. The
   page must ask only for files used with this app; if it asks for all of the
   Drive, close it. Google may warn that the app is not verified: it is your
   own app → Advanced → continue. The window then shows the first copy going
   to the Drive.

Disconnect: `TrueThrills-Server.ps1 -Action Drive -Disconnect` (the copies on
the Drive stay), and in Google: Account → Security → Third-party apps.

After every verified copy — to the Drive, or downloaded by hand — the server
marks it (`server/offsite-mark.sh` writes `data/operations/offsite-backup.json`). If no
verified copy has left the server for **3 days**, the monitor sends a Telegram
message once a day until a fresh one arrives (`server/offsite.mjs`). A server
that has never had one starts counting from the first check after the update.

About the password, honestly: **it cannot be recovered.** Forget it and the
copy is garbage. The server keeps it for the nightly Drive copies (root only),
but that is no place to look it up — keep it in the password manager. Write it down away from the
computer that holds the copies; together they are pointless.

The encryption is not decoration: the archive contains `.env`, the private
push-subscription keys and subscribers' device addresses. Such a file on
someone else's or a stolen disk is a leak, not a backup.

A copy opens **without installing anything**: decryption uses Windows itself
(.NET), unpacking the built-in `tar`. No openssl, Gpg4win or 7-Zip needed. This
is checked automatically (`tests/integration/backup-export.mjs`): the format and
parameters of both ends must match, or the run fails. The same test feeds the
password through the server command exactly as Windows PowerShell 5.1 and 7
deliver it, so a password always arrives byte for byte.

Next to the copies the script writes `LAST-BACKUP.json` with the date of the
last successful export. Look at it if you are unsure whether the copies are
fresh: "no copies" and "copies, but six months old" are different problems and
look the same at a glance.

A backup includes the database, audio storage, received live fragments and
outputs, `.env` as `server.env`, the external Firebase JSON and
`RESTORE-PATHS.json` with the original paths. The copy contains secrets; never
publish it or attach it to the source code. If the Firebase JSON is not
accessible, the copy is not marked as successful.

The checksum proves the transfer is intact. On 11 December 2026 the owner
opened an encrypted copy on his PC with the restore program: it decrypted and
unpacked completely. A full restore on another machine has not been done yet
(see "What is still missing").

## Checking the services

```powershell
ssh -i $Key ubuntu@129.152.8.230
```

Without a key: `ssh ubuntu@129.152.8.230`. After signing in the commands are
Linux:

```bash
cd /opt/truethrills
systemctl status truethrills truethrills-live --no-pager
systemctl list-timers 'truethrills-*' --no-pager
curl -fsS https://truethrills.com/api/health
sudo journalctl -u truethrills-live -n 60 --no-pager
```

Do not publish the full journal if it contains personal data. A healthy
`/api/health` shows `ok=true`, the current version and `liveWorker=true`; it
is served without caching and always shows what is really running. Start a
stream, wait for sound on the phone, end it, wait for the finished recording
and check it with the PC switched off.

## Services run as their own user (since 0.9.1)

The system user `truethrills` owns `/opt/truethrills` and the backup
directory, and the app, the live worker and monitoring run under it. This is
installed by `server/install-operations.sh`, which `Update` calls every time:
it creates the user, transfers ownership and rewrites all four units. Do not do
the first such update from a phone: if something goes wrong the site stays
down until someone intervenes.

To check that the processes really run as that user:

```bash
systemctl show truethrills truethrills-live truethrills-monitor -p User
ps -o user= -p "$(systemctl show -p MainPID --value truethrills)"
ls -ld /opt/truethrills /opt/truethrills/data /var/backups/truethrills
curl -fsS https://truethrills.com/api/health
```

Expected: `User=truethrills` for all three, the same user for the live
process, and `truethrills` owning all three directories.
`truethrills-backup` stays root — it calls systemctl, an administrative
operation.

Then check by hand what permissions cannot prove: uploading an episode, a
cover, a stream from start to finished recording, and the daily backup (no
need to wait a day: `sudo systemctl start truethrills-backup.service`, then
`journalctl -u truethrills-backup -n 40 --no-pager`). Monitoring reads the
backup directory as the service user — if it reports missing copies, ownership
of the directory was not transferred; fix with
`sudo chown -R truethrills:truethrills /var/backups/truethrills`.

Rollback if the app does not start: put back the unit without `User=` and
restart.

```bash
sudo systemctl edit --full truethrills   # remove the User=/Group= lines
sudo systemctl daemon-reload && sudo systemctl restart truethrills
```

This is a stopgap for one evening: the edit disappears on the next update,
because the units are rewritten every time. Find the cause — almost always a
file the service cannot read or write, visible in
`journalctl -u truethrills -n 80 --no-pager`.

## Restoring

Before anything else, write down the current SHA and paths. Keep the broken
state separately for diagnosis. Stop `truethrills` and `truethrills-live`.
Unpack the backup into a separate private directory, run
`server/verify-backup.mjs`, check `RESTORE-PATHS.json`. Restore the database
together with matching code; do not leave old WAL/SHM files next to the
restored database. Restore storage/live, `server.env` to `.env`, the Firebase
JSON to the recorded path and the correct service-user permissions. After
starting, check the publications and a few recordings. If the backup predates
migration 0006, it needs compatible older code or a deliberate migration run on
the restored copy.

Do not delete a verified backup until the restore is accepted. The server keeps
the last five daily copies and deletes older ones itself
(`server/backup-service.sh`, `server/prune-backups.mjs --keep 5`); copies
exported to the PC are never deleted automatically. Monitoring warns about low
disk space; a new live stream is blocked when less than 1 GiB is free.

## Alerts

`server/notify.mjs` sends alerts to Telegram (site failure, low disk space,
certificate, backups, the live worker, traffic) once the owner connects a bot —
see `docs/operations/COSTS-AND-SECURITY.md`. `MONITOR_WEBHOOK_URL` is an
optional HTTPS endpoint that receives JSON `checkedAt/ok/issues`; keep any
secret in the URL only in `.env`.

Those alerts die with the server. **From outside**, every 15 minutes GitHub runs
`.github/workflows/uptime.yml` (`tools/dev/uptime-check.sh`): `/api/health`
must answer 200 with `ok:true`, the home page must open, and the HTTPS
certificate must have at least 14 days left. A failure fails the run, and GitHub
emails the account the schedule belongs to; the reason is in the run's summary.
A restart during an update survives three retries 20 seconds apart. GitHub may
delay a scheduled run by a few minutes, and in a public repository it switches
the schedule off after 60 days without commits — then turn it back on in
Actions → Uptime.

## Updating the server from a phone (Termux)

For when there is no computer at hand. Set up once, then a single word.

### Once

Get Termux from F-Droid: the Google Play version has not been updated for a
long time and breaks on new Android versions.

```
pkg update && pkg upgrade -y
pkg install openssh -y
termux-setup-storage
```

Move the key to the phone yourself — by cable or your own cloud. Never send it
through chats or messengers. Put it in "Downloads" and move it in:

```
mkdir -p ~/.ssh
cp /sdcard/Download/ssh-key-2026-09-06.key ~/.ssh/truethrills.key
chmod 600 ~/.ssh/truethrills.key
rm /sdcard/Download/ssh-key-2026-09-06.key
```

The last line is mandatory: "Downloads" is open to other apps, the Termux
directory is not.

Connection check:

```
ssh -i ~/.ssh/truethrills.key ubuntu@129.152.8.230 "echo OK"
```

One-word commands:

```
cat >> ~/.bashrc <<'EOF'
tt-update(){ termux-wake-lock; ssh -i ~/.ssh/truethrills.key ubuntu@129.152.8.230 "cd /opt/truethrills && sudo bash .update-staging/update-safe.sh design/six-screens"; termux-wake-unlock; }
tt-status(){ ssh -i ~/.ssh/truethrills.key ubuntu@129.152.8.230 "cd /opt/truethrills && git log -1 --format=%H && systemctl is-active truethrills && curl -fsS http://127.0.0.1:3000/api/health"; }
tt-clean(){ ssh -i ~/.ssh/truethrills.key ubuntu@129.152.8.230 "cd /opt/truethrills && sudo node --env-file=.env server/prune-live-posts.mjs $1"; }
EOF
source ~/.bashrc
```

### Every time

```
tt-update
```

It takes a couple of minutes and ends with `Updated successfully to …`.
`termux-wake-lock` keeps the phone from falling asleep halfway through the
build.

What is on the server now: `tt-status`. Show live recordings that have no live
row: `tt-clean`; delete them: `tt-clean --delete`.

## If the app opens neither on the PC nor on the phone

Both apps are shells around the server. If it fails everywhere at once, the
server is down, not the apps. Look at the journal:

```bash
systemctl is-active truethrills truethrills-live
sudo journalctl -u truethrills -n 40 --no-pager
```

**`EACCES: permission denied` on any project file** — the service cannot read
its own code. This happened on 23 September 2026: maintenance runs under
`umask 077`, files are created "owner only", and after the code's owner changed
to root the service could not even read it. The fix is
`server/install-operations.sh`, which sets the permissions again:

```bash
cd /opt/truethrills && sudo bash server/install-operations.sh && sudo systemctl restart truethrills truethrills-live
```

**`Cannot find module .../node_modules/next/dist/bin/next`** — the same thing
with a different message. Node does not distinguish "file missing" from "file
unreadable" and says "module not found" in both cases. Check permissions the
way the service reads them first, and only then suspect an incomplete install:

```bash
sudo runuser -u truethrills -- test -x /opt/truethrills/node_modules/next/dist/bin/next && echo readable || echo NOT-READABLE
```

If it really is not installed — install and rebuild:

```bash
cd /opt/truethrills && sudo npm ci --include=dev && sudo npm run build \
  && sudo bash server/install-operations.sh \
  && sudo systemctl restart truethrills truethrills-live
```

To check that the channel is up: `curl -fsS http://127.0.0.1:3000/api/health`.

## What is still missing

An external review called this a blocker, and by the scripts it is right.

`truethrills-backup.timer` takes a verified copy daily and stores it in
`/var/backups/truethrills` — **on the same disk as the server itself**. That
protects against a failed update and one's own mistakes, but not against
losing the machine, the disk or the account; the encrypted export to the PC is
the off-server copy. A timer existing does not prove that a copy is taken: the
job stops the app and the worker, so it can be skipped during a live stream.

Not done yet:

1. ~~A check of the age of the last copy.~~ Since 13 December the server
   sends an encrypted copy to Google Drive nightly and the monitor reminds after
   3 days without one; if the server itself is gone, the external check above
   emails instead.
2. Retrying a skipped job after a live stream instead of waiting a day.
3. A restore drill on another machine: database, sound, images and settings,
   then a check of real media addresses. Write down how much data may be lost
   and how long the system takes to come back.

**Until a copy has been restored on another machine, assume there are no
copies.** A script that finished without errors is not proof.

A copy contains `.env`, the private push-subscription keys and personal data.
It must not be handed over like an ordinary source archive or put into the
repository.
