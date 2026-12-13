#!/usr/bin/env bash
# Внешняя проверка сайта (13 декабря). Запускается с GitHub каждые 15 минут
# (.github/workflows/uptime.yml), то есть снаружи, а не с самого сервера.
#
# Свой монитор сервера (server/monitor.mjs) пишет в Telegram, пока сервер жив.
# Если машину выключит Oracle, она зависнет или пропадёт сеть, монитор
# замолчит вместе с ней, и об этом никто не узнает. Эта проверка падает, и
# GitHub присылает владельцу письмо о неудачном запуске.
#
# Проверяет: /api/health отвечает 200 и ok:true (база открывается, места на
# диске больше 1 ГБ, запись эфиров работает); главная страница открывается;
# сертификат HTTPS действует ещё не меньше TT_UPTIME_TLS_DAYS дней (Certbot
# продлевает его сам за 30 дней до конца; если осталось меньше 14, продление
# сломалось).
#
# Секретов не нужно: проверяется только то, что видит любой посетитель.
set -euo pipefail
url=${TT_UPTIME_URL:-https://truethrills.com}
tls_host=${TT_UPTIME_TLS_HOST:-truethrills.com}
tls_port=${TT_UPTIME_TLS_PORT:-443}
min_days=${TT_UPTIME_TLS_DAYS:-14}
retries=${TT_UPTIME_RETRIES:-3}
problems=()
tmp=$(mktemp)
trap 'rm -f -- "$tmp"' EXIT

# Перезапуск сервиса при обновлении длится меньше минуты: три повтора через
# 20 секунд его переживают, и письма о каждом обновлении не будет.
fetch(){ curl --silent --show-error --max-time 20 --retry "$retries" --retry-all-errors --retry-delay 20 "$@"; }

# 1. Сервер отвечает и сам считает себя здоровым.
if ! code=$(fetch --output "$tmp" --write-out '%{http_code}' "$url/api/health"); then
 problems+=("Сайт не отвечает: $url/api/health недоступен — сервер выключен, завис или пропала сеть.")
elif [ "$code" != 200 ]; then
 problems+=("Сервер отвечает, но считает себя нездоровым: /api/health вернул $code. Ответ: $(head -c 300 -- "$tmp")")
elif ! node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(j&&j.ok===true?0:1)' "$tmp" 2>/dev/null; then
 problems+=("/api/health вернул 200, но без ok:true — отвечает не наш сервер или что-то сломалось. Ответ: $(head -c 300 -- "$tmp")")
fi

# 2. Главная страница открывается: API может быть жив, а страницы — нет.
if ! code=$(fetch --output /dev/null --write-out '%{http_code}' "$url/"); then
 problems+=("Главная страница не открывается: $url/ недоступна.")
elif [ "$code" != 200 ]; then
 problems+=("Главная страница вернула $code вместо 200.")
fi

# 3. Сертификат HTTPS. Сама цепочка сертификата уже проверена curl в пункте 1
# (по https он не соединится с негодным); здесь — сколько ему осталось.
if ! end=$(timeout 30 openssl s_client -connect "$tls_host:$tls_port" -servername "$tls_host" </dev/null 2>/dev/null |
  openssl x509 -noout -enddate 2>/dev/null); then
 problems+=("Не удалось прочитать сертификат $tls_host:$tls_port.")
else
 end=${end#notAfter=}
 left=$(( ($(date -u -d "$end" +%s) - $(date -u +%s)) / 86400 ))
 if [ "$left" -lt "$min_days" ]; then
  problems+=("Сертификат $tls_host истекает через $left дн. ($end): автопродление Certbot не сработало. На сервере: sudo certbot renew.")
 fi
fi

if [ ${#problems[@]} -eq 0 ]; then
 echo "Сайт в порядке: $url отвечает, сертификат действует ещё $left дн."
 exit 0
fi
for p in "${problems[@]}"; do
 echo "::error::$p"
 if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "- $p" >> "$GITHUB_STEP_SUMMARY"; fi
done
exit 1
