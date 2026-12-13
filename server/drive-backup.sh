#!/usr/bin/env bash
# Ночная копия на Google Диск владельца (13 декабря).
#
# Зачем. Сервер живёт в бесплатном Oracle: «простаивающую» машину Oracle
# вправе забрать, летом 2026 года он без объявления урезал бесплатный тариф.
# Ежедневные копии (server/backup-service.sh, 04:00) лежат на том же диске и
# пропадут вместе с ним. Эта задача каждую ночь (05:00, truethrills-drive.timer)
# отправляет самую свежую проверенную копию на Google Диск — компьютер для
# этого не нужен.
#
# Как:
#  1. Берёт самый свежий проверенный снимок (с VERIFIED.json). Если он уже на
#     Диске — ничего не делает.
#  2. Упаковывает и шифрует его тем же способом, что и ручная копия
#     (openssl AES-256-CBC, PBKDF2 200000, SHA-256): открывается той же
#     TrueThrills-Restore.cmd тем же паролем. Открытой копия не уходит никогда.
#     Временного файла нет: архив идёт на Диск потоком, место на сервере не
#     удваивается.
#  3. Заранее освобождает место: держит самые свежие копии, пока они вместе с
#     новой влезают в DRIVE_BUDGET_GB (12 из бесплатных 15 ГБ). Самая свежая
#     старая копия остаётся до проверки новой. Чужие файлы не трогаются.
#  4. Сверяет MD5 копии на Диске с отправленной. Не совпало — удаляет и падает.
#  5. Ставит отметку (server/offsite-mark.sh): монитор напомнит в Telegram,
#     если копия не уходила три дня.
#
# Доступ к Диску — только к файлам, созданным этой программой (drive.file):
# остальное на Диске владельца серверу не видно. Ключ доступа и пароль копии
# лежат в /var/lib/truethrills-drive, только для root. Подключает их
# server/drive-setup.sh (с компьютера — TrueThrills-GoogleDrive.cmd).
#
# Коды выхода: 0 — копия ушла или уже была на Диске (или Диск не подключён);
# 75 — идёт эфир, systemd повторит через час; другое — ошибка, повтор через час.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo 'Run as root: systemctl start truethrills-drive (or sudo).' >&2; exit 1; }
app=${TT_APP_DIR:-/opt/truethrills}
store=${TT_DRIVE_DIR:-/var/lib/truethrills-drive}
backups=${TT_BACKUP_DIR:-/var/backups/truethrills}
rclone=${TT_RCLONE:-rclone}
remote=gdrive:TrueThrills-Backups
budget=${DRIVE_BUDGET_BYTES:-$(( ${DRIVE_BUDGET_GB:-12} * 1000000000 ))}
cd "$app"

if [ ! -f "$store/rclone.conf" ] || [ ! -f "$store/backup-passphrase" ]; then
 echo 'Google Диск не подключён: на компьютере TrueThrills-GoogleDrive.cmd.'
 exit 0
fi
command -v "$rclone" >/dev/null || { echo 'Нет rclone: подключи Диск заново (TrueThrills-GoogleDrive.cmd) — он его поставит.' >&2; exit 1; }
R(){ "$rclone" --config "$store/rclone.conf" "$@"; }

# Вторая копия той же задачи (например, ручной запуск при подключении во время
# ночной) не нужна.
exec 9>"${TT_DRIVE_LOCK:-/run/lock/truethrills-drive.lock}"
flock -n 9 || { echo 'Копия на Диск уже отправляется.'; exit 0; }

# Во время эфира процессор нужен эфиру: упаковка и шифрование нескольких ГБ
# подождут час.
if curl -fsS --max-time 5 "${TT_LIVE_STATUS_URL:-http://127.0.0.1:3000/api/live?status=1}" 2>/dev/null |
 node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{try{process.exit(JSON.parse(s).live?0:1)}catch{process.exit(1)}})'; then
 echo 'Идёт эфир — копия на Диск отложена на час.'
 exit 75
fi

snapshot=$(node --input-type=module -e '
import {readdirSync,existsSync} from "node:fs";
const base=process.argv[1];
const names=readdirSync(base).filter(n=>/^TrueThrills-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]+Z$/.test(n)&&existsSync(base+"/"+n+"/VERIFIED.json")).sort();
if(!names.length){console.error("На сервере нет ни одной проверенной копии.");process.exit(1);}
console.log(names.at(-1));' "$backups")
name="$snapshot.tar.gz.enc"
# Закачка идёт под временным именем и получает настоящее только после сверки:
# оборванная на середине закачка не должна выглядеть готовой копией.
partial="$name.partial"

# mkdir ничего не портит, если папка есть, и сразу проверяет доступ: отозванный
# или протухший ключ Google падает здесь, со словами rclone.
R mkdir "$remote"
listing=$(R lsjson "$remote")
printf '%s' "$listing" | node server/drive-plan.mjs --partials |
 while IFS= read -r old; do R deletefile --drive-use-trash=false "$remote/$old"; echo "Оборванная закачка удалена с Диска: $old"; done
if printf '%s' "$listing" | node server/drive-plan.mjs --has "$name"; then
 echo "Копия $snapshot уже на Google Диске."
 exit 0
fi

# Место — заранее, по размеру снимка: сжатый архив не больше него (звук почти
# не сжимается, база сжимается).
estimate=$(du -sb -- "$backups/$snapshot" | cut -f1)
printf '%s' "$listing" | node server/drive-plan.mjs --budget "$budget" --incoming "$estimate" |
 while IFS= read -r old; do
  R deletefile --drive-use-trash=false "$remote/$old"
  echo "Старая копия удалена с Диска: $old"
 done

work=$(mktemp -d "${TMPDIR:-/var/tmp}/TrueThrills-drive-XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
# Хэши считаются на лету, по пути на Диск: файл копии нигде не лежит целиком.
tar -czf - -C "$backups" "$snapshot" |
 openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass file:"$store/backup-passphrase" |
 node -e '
const {createHash}=require("node:crypto"),{writeFileSync}=require("node:fs"),{Transform,pipeline}=require("node:stream");
const s=createHash("sha256"),m=createHash("md5");let n=0;
pipeline(process.stdin,new Transform({transform(c,_,done){s.update(c);m.update(c);n+=c.length;done(null,c);},
 flush(done){writeFileSync(process.argv[1],JSON.stringify({sha256:s.digest("hex"),md5:m.digest("hex"),size:n}));done();}}),
 process.stdout,(e)=>{if(e){console.error(e.message);process.exit(1);}});' "$work/sums.json" |
 R rcat --bwlimit "${DRIVE_BWLIMIT:-30M}" "$remote/$partial"

read -r sha md5 size < <(node -e 'const j=require(process.argv[1]);console.log(j.sha256,j.md5,j.size)' "$work/sums.json")
remote_md5=$(R md5sum "$remote/$partial" | cut -d ' ' -f 1)
if [ "$remote_md5" != "$md5" ]; then
 R deletefile --drive-use-trash=false "$remote/$partial" || true
 echo "Копия на Диске не совпала с отправленной (MD5 $remote_md5 вместо $md5) — удалена. Повтор через час." >&2
 exit 1
fi

R moveto "$remote/$partial" "$remote/$name"
bash server/offsite-mark.sh "$sha" "$snapshot" >/dev/null

# После проверки новой — бюджет уже без запаса на неё: старая «страховочная»
# копия уходит, если обе вместе не влезают.
R lsjson "$remote" | node server/drive-plan.mjs --budget "$budget" |
 while IFS= read -r old; do
  R deletefile --drive-use-trash=false "$remote/$old"
  echo "Старая копия удалена с Диска: $old"
 done
count=$(R lsjson "$remote" | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>console.log(JSON.parse(s).filter(f=>/^TrueThrills-.*\.tar\.gz\.enc$/.test(f.Name)).length))')
echo "Копия $snapshot ушла на Google Диск: $(( size / 1000000 )) МБ, проверена (MD5). Копий на Диске: $count."
