#!/usr/bin/env bash
# Поддельный rclone для tests/integration/drive-backup.mjs: «Google Диск» —
# местная папка $FAKE_DRIVE, каждый вызов дописывается в $FAKE_LOG. Знает
# только команды, которыми пользуются server/drive-backup.sh и
# server/drive-setup.sh; на любую другую команду или флаг — падает, чтобы
# незамеченный новый вызов не прошёл проверку вслепую.
printf '%s\n' "$*" >> "$FAKE_LOG"
conf=; args=()
while [ $# -gt 0 ]; do
 case $1 in
  --config) conf=$2; shift 2;;
  --bwlimit) shift 2;;
  --drive-use-trash=false) shift;;
  -*) echo "fake rclone: unexpected flag $1" >&2; exit 2;;
  *) args+=("$1"); shift;;
 esac
done
set -- "${args[@]}"
[ -f "$conf" ] || { echo "fake rclone: no config $conf" >&2; exit 2; }
if [ -n "${FAKE_AUTH_FAIL:-}" ]; then echo 'Failed to create file system: couldnt fetch token: invalid_grant' >&2; exit 1; fi
p(){ case $1 in gdrive:TrueThrills-Backups) echo "$FAKE_DRIVE";; gdrive:TrueThrills-Backups/*) echo "$FAKE_DRIVE/${1#gdrive:TrueThrills-Backups/}";; *) echo "/nonexistent/unexpected-remote";; esac; }
cmd=$1; shift
case $cmd in
 mkdir) mkdir -p "$(p "$1")";;
 lsjson) node -e 'const fs=require("fs"),d=process.argv[1];console.log(JSON.stringify(fs.readdirSync(d).map(n=>{const s=fs.statSync(d+"/"+n);return {Path:n,Name:n,Size:s.isDirectory()?-1:s.size,IsDir:s.isDirectory()};})))' "$(p "$1")";;
 rcat) f=$(p "$1"); cat > "$f"; if [ -n "${FAKE_CORRUPT:-}" ]; then printf x >> "$f"; fi
  # Место на Диске кончилось: Google отказывает, закачка не ложится.
  if [ -n "${FAKE_QUOTA:-}" ] && [ "$(du -sb "$FAKE_DRIVE" | cut -f1)" -gt "$FAKE_QUOTA" ]; then rm -f -- "$f"; echo 'googleapi: Error 403: The user'"'"'s Drive storage quota has been exceeded., storageQuotaExceeded' >&2; exit 1; fi;;
 md5sum) f=$(p "$1"); echo "$(md5sum < "$f" | cut -d ' ' -f 1)  $(basename "$f")";;
 moveto) mv -- "$(p "$1")" "$(p "$2")";;
 deletefile) rm -- "$(p "$1")";;
 *) echo "fake rclone: unexpected command $cmd" >&2; exit 2;;
esac
