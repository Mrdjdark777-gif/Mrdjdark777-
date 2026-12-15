#!/usr/bin/env bash
# Одноразовая выгрузка ключа подписи Android-приложения (15 декабря 2026).
#
# Зачем. Ключ подписи (truethrills-release.jks и его пароль) жил только в
# секретах GitHub, а GitHub их никому не показывает — даже владельцу. Без ключа
# не выпустить ни одного обновления приложения: телефоны и магазины принимают
# только версию с той же подписью. Потеря аккаунта GitHub = потеря приложения.
#
# Что делает (запускает .github/workflows/export-signing-key.yml, вручную):
#  1. проверяет, что ключ открывается паролем и в нём есть ключ truethrills —
#     иначе выгружать нечего и ничего никуда не уходит;
#  2. складывает в архив файл ключа, его пароль и README с отпечатком
#     сертификата;
#  3. шифрует архив паролем от бэкапов владельца тем же способом, что и копии
#     сервера (AES-256-CBC, PBKDF2-SHA256, 200000 повторов): открывается
#     tools/windows/TrueThrills-Restore.cmd;
#  4. отправляет ТОЛЬКО зашифрованный файл в чат владельца с его ботом.
# Ни ключ, ни пароли не печатаются, не сохраняются в артефакты и в журнал.
# Токен бота не попадает в командную строку curl (он читает адрес из stdin).
#
# Переменные: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD,
# BACKUP_PASSPHRASE, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID; для проверок —
# TELEGRAM_API (по умолчанию https://api.telegram.org) и EXPORT_DATE.
set -euo pipefail
set +x
api=${TELEGRAM_API:-https://api.telegram.org}
date=${EXPORT_DATE:-$(date -u +%Y-%m-%d)}
[[ $date =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo 'Неверная дата.' >&2; exit 2; }

# Вставленное в GitHub значение может унести с собой перевод строки — тогда
# файл не откроется тем паролем, который владелец знает. Срезаем только его.
for v in ANDROID_KEYSTORE_BASE64 ANDROID_KEYSTORE_PASSWORD BACKUP_PASSPHRASE TELEGRAM_BOT_TOKEN TELEGRAM_CHAT_ID; do
 val=${!v:-}; val=${val%$'\n'}; val=${val%$'\r'}; export "$v=$val"
done
missing=()
for v in ANDROID_KEYSTORE_BASE64 ANDROID_KEYSTORE_PASSWORD BACKUP_PASSPHRASE TELEGRAM_BOT_TOKEN TELEGRAM_CHAT_ID; do
 [ -n "${!v:-}" ] || missing+=("$v")
done
if [ ${#missing[@]} -gt 0 ]; then
 echo "Не заданы секреты: ${missing[*]}. Добавь их в Settings → Secrets and variables → Actions." >&2
 exit 2
fi
# Длина пароля — в знаках, не в байтах; пароль не попадает в аргументы.
node -e 'process.exit([...process.env.BACKUP_PASSPHRASE].length>=12?0:1)' ||
 { echo 'BACKUP_PASSPHRASE короче 12 знаков: ключ подписи таким паролем не шифруется.' >&2; exit 2; }
[[ $TELEGRAM_CHAT_ID =~ ^-?[0-9]{5,20}$ ]] || { echo 'TELEGRAM_CHAT_ID — не номер чата (только цифры).' >&2; exit 2; }
[[ $TELEGRAM_BOT_TOKEN =~ ^[0-9]{5,}:[A-Za-z0-9_-]{30,}$ ]] || { echo 'TELEGRAM_BOT_TOKEN не похож на токен от @BotFather.' >&2; exit 2; }

umask 077
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/key"
name="TrueThrills-signing-key-$date"
printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$work/key/truethrills-release.jks" 2>/dev/null ||
 { echo 'ANDROID_KEYSTORE_BASE64 не раскодировался из base64.' >&2; exit 3; }

# Ключ должен открываться выгружаемым паролем, иначе копия бесполезна.
if ! keytool -list -v -keystore "$work/key/truethrills-release.jks" -storepass:env ANDROID_KEYSTORE_PASSWORD \
  -alias truethrills > "$work/list.txt" 2>&1; then
 echo 'Ключ не открывается паролем ANDROID_KEYSTORE_PASSWORD или в нём нет ключа truethrills. Ничего не отправлено.' >&2
 exit 3
fi
fingerprint=$(sed -n 's/^[[:space:]]*SHA256:[[:space:]]*//p' "$work/list.txt" | head -1)
[ -n "$fingerprint" ] || { echo 'Не удалось прочитать отпечаток сертификата. Ничего не отправлено.' >&2; exit 3; }

printf '%s\n' "$ANDROID_KEYSTORE_PASSWORD" > "$work/key/keystore-password.txt"
cat > "$work/key/README.txt" <<EOF
Ключ подписи Android-приложения True Thrills (com.truethrills.listener).
Выгружен из секретов GitHub $date.

truethrills-release.jks   файл ключа; имя ключа (alias): truethrills
keystore-password.txt     пароль хранилища и ключа (один и тот же)

Отпечаток сертификата SHA-256:
$fingerprint

Без этого ключа нельзя выпустить обновление приложения: телефоны и магазины
принимают только версию с той же подписью. Хранить: менеджер паролей
(вложением) и флешка. Никому не пересылать. В GitHub он лежит в секретах
ANDROID_KEYSTORE_BASE64 (файл в base64) и ANDROID_KEYSTORE_PASSWORD.
EOF
sed -i 's/$/\r/' "$work/key/README.txt"
tar -czf "$work/$name.tar.gz" -C "$work/key" truethrills-release.jks keystore-password.txt README.txt
openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt \
 -in "$work/$name.tar.gz" -out "$work/$name.tar.gz.enc" -pass env:BACKUP_PASSPHRASE
rm -f -- "$work/$name.tar.gz" "$work/key/keystore-password.txt"
sha=$(sha256sum "$work/$name.tar.gz.enc" | cut -d ' ' -f 1)
size=$(stat -c %s "$work/$name.tar.gz.enc")

printf 'url = "%s/bot%s/sendDocument"\n' "$api" "$TELEGRAM_BOT_TOKEN" |
 curl -sS --max-time 60 -K - -o "$work/reply.json" \
  --form-string "chat_id=$TELEGRAM_CHAT_ID" \
  -F "document=@$work/$name.tar.gz.enc;filename=$name.tar.gz.enc" \
  --form-string "caption=Ключ подписи True Thrills, зашифрован паролем от бэкапов. Сохрани на компьютер и флешку, проверь через TrueThrills-Restore.cmd. SHA-256 файла: $sha" ||
 { echo 'Telegram не ответил — файл не отправлен.' >&2; exit 4; }
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));if(!r.ok){console.error("Telegram отказал: "+(r.description||"без объяснения"));process.exit(1)}' "$work/reply.json" ||
 exit 4
echo "Отправлено в Telegram: $name.tar.gz.enc, $size байт, SHA-256 $sha."
echo "Отпечаток сертификата ключа: $fingerprint"
