#!/usr/bin/env bash
# Отметка «проверенная копия ушла с сервера» (13 декабря).
#
# Вызывает её программа копии на компьютере владельца
# (tools/windows/TrueThrills-Server.ps1), когда скачанная копия уже сверена по
# SHA-256 с той, что на сервере. По отметке монитор раз в сутки напоминает в
# Telegram, если копии вне сервера давно не было (server/offsite.mjs): иначе
# «автокопия тихо сломалась месяц назад» узнаётся только в день беды, когда
# Oracle уже забрал сервер.
#
# В отметке — время, отпечаток копии и имя снимка. Ни пароля, ни путей на
# компьютере владельца.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo 'Run with sudo.' >&2; exit 1; }
sha=${1:-} snapshot=${2:-}
[[ $sha =~ ^[a-f0-9]{64}$ ]] || { echo 'Invalid SHA-256.' >&2; exit 1; }
[[ $snapshot =~ ^TrueThrills-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]+Z$ ]] || { echo 'Invalid snapshot name.' >&2; exit 1; }
dir=${TT_OPERATIONS_DIR:-/opt/truethrills/data/operations}
mkdir -p -- "$dir"
tmp=$(mktemp "$dir/.offsite-backup.XXXXXX")
printf '{"at":"%s","sha256":"%s","snapshot":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$sha" "$snapshot" > "$tmp"
chmod 600 -- "$tmp"
# Монитор работает от пользователя службы и должен прочитать отметку.
if id truethrills >/dev/null 2>&1; then chown truethrills:truethrills -- "$tmp"; fi
mv -f -- "$tmp" "$dir/offsite-backup.json"
echo 'Отметка о копии вне сервера записана.'
