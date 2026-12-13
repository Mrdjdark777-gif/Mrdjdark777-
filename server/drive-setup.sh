#!/usr/bin/env bash
# Подключение Google Диска для ночных копий (13 декабря).
#
# Запускает с компьютера владельца TrueThrills-GoogleDrive.cmd: там владелец
# сам входит в Google и разрешает доступ, а сюда по ssh, через стандартный ввод,
# приходят четыре строки, каждая в base64:
#   1) пароль копии (тот же, что для ручной копии на компьютер);
#   2) ключ доступа Google — JSON, который выдал rclone authorize;
#   3) Client ID и 4) Client secret собственного приложения владельца в Google
#      Cloud (общий ключ rclone Google выключает в 2026 году).
# В командной строке и в журнале ничего из этого не появляется. base64 — потому
# что Windows PowerShell 5.1 портит не-ASCII и дописывает \r и BOM при передаче
# в родную программу (см. выгрузку копии в TrueThrills-Server.ps1).
#
# Сохраняет всё в /var/lib/truethrills-drive (только root), ставит rclone, если
# его нет, проверяет доступ и сразу отправляет первую копию.
#
#   sudo bash server/drive-setup.sh --disconnect   — забыть ключ и пароль
#   (копии на Диске остаются; доступ в Google снимается в настройках аккаунта:
#    «Сторонние приложения с доступом к аккаунту»).
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo 'Run with sudo.' >&2; exit 1; }
app=${TT_APP_DIR:-/opt/truethrills}
store=${TT_DRIVE_DIR:-/var/lib/truethrills-drive}
rclone=${TT_RCLONE:-rclone}
cd "$app"

if [ "${1:-}" = --disconnect ]; then
 rm -f -- "$store/rclone.conf" "$store/backup-passphrase"
 echo 'Google Диск отключён: ключ доступа и пароль копии удалены с сервера. Копии на Диске остались.'
 exit 0
fi

lines=()
while IFS= read -r line || [ -n "$line" ]; do lines+=("$line"); done
[ "${#lines[@]}" -ge 4 ] || { echo 'Ожидаются четыре строки: пароль, ключ Google, Client ID, Client secret.' >&2; exit 1; }
# base64 -di пропускает \r и BOM, которые может дописать Windows.
decode(){ printf '%s' "$1" | base64 -di; }
pass=$(decode "${lines[0]}")
token=$(decode "${lines[1]}")
client_id=$(decode "${lines[2]}")
client_secret=$(decode "${lines[3]}")

# Длина — в знаках, как считает компьютер владельца, а не в байтах: «${#pass}»
# в локали C считал бы кириллицу вдвое. Пароль — через стандартный ввод, не в
# аргументах: те видны в списке процессов.
printf '%s' "$pass" | node -e 'let s="";process.stdin.setEncoding("utf8").on("data",c=>s+=c).on("end",()=>process.exit([...s].length>=12?0:1))' ||
 { echo 'Пароль копии пустой или короче 12 знаков — копия без надёжного пароля не уходит.' >&2; exit 1; }
case $pass in *$'\n'*|*$'\r'*) echo 'В пароле копии перевод строки.' >&2; exit 1;; esac
[[ $client_id =~ ^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$ ]] || { echo 'Client ID не похож на ключ Google (…apps.googleusercontent.com).' >&2; exit 1; }
[[ $client_secret =~ ^[A-Za-z0-9_-]{8,100}$ ]] || { echo 'Client secret не похож на ключ Google.' >&2; exit 1; }
# Ключ доступа пересобирается в одну строку из проверенного JSON: в настройки
# rclone не попадёт ничего, кроме него, — ни лишней строки, ни чужого параметра.
token=$(printf '%s' "$token" | node -e '
let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{
 let j;try{j=JSON.parse(s)}catch{console.error("Ключ Google — не JSON.");process.exit(1)}
 if(!j||typeof j.refresh_token!=="string"||!j.refresh_token||typeof j.access_token!=="string"){console.error("В ключе Google нет refresh_token: доступ продержался бы час. Подключи заново.");process.exit(1)}
 const out={access_token:j.access_token,token_type:typeof j.token_type==="string"?j.token_type:"Bearer",refresh_token:j.refresh_token};
 if(typeof j.expiry==="string")out.expiry=j.expiry;
 console.log(JSON.stringify(out));
});')

if ! command -v "$rclone" >/dev/null; then
 [ "$rclone" = rclone ] || { echo "Нет $rclone." >&2; exit 1; }
 echo 'Ставлю rclone (Ubuntu)…'
 DEBIAN_FRONTEND=noninteractive apt-get install -y -q rclone >/dev/null
fi

install -d -m 700 -o root -g root "$store" 2>/dev/null || { mkdir -p -- "$store"; chmod 700 -- "$store"; }
umask 077
tmp=$(mktemp "$store/.setup.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
printf '[gdrive]\ntype = drive\nclient_id = %s\nclient_secret = %s\nscope = drive.file\ntoken = %s\n' \
 "$client_id" "$client_secret" "$token" > "$tmp"
# Проверка доступа до того, как старые настройки будут заменены.
if ! "$rclone" --config "$tmp" mkdir gdrive:TrueThrills-Backups; then
 echo 'Google не принял ключ — настройки не изменены. Подключи заново.' >&2
 exit 1
fi
mv -f -- "$tmp" "$store/rclone.conf"
printf '%s' "$pass" > "$store/backup-passphrase.new"
mv -f -- "$store/backup-passphrase.new" "$store/backup-passphrase"
pass=; token=; client_secret=
echo 'Google Диск подключён. Отправляю первую копию — для большой копии это может занять несколько минут…'
bash server/drive-backup.sh
