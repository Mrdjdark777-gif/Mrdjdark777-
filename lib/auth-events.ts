import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import path from 'node:path';

/**
 * События входа в студию для сигналов владельцу (аудит 13 декабря, п. 7).
 *
 * Пишутся в data/operations/auth-events.json: сколько всего было входов,
 * когда последний, и сколько неудачных попыток пришлось на каждый час (за
 * последние три часа). Адресов, паролей и браузеров здесь нет — только счёт.
 * Монитор (server/monitor.mjs, server/auth-alerts.mjs) раз в пять минут
 * читает файл и пишет владельцу в Telegram.
 *
 * Запись никогда не ломает вход: ошибка файла проглатывается.
 */
type AuthEvents = {logins: number; lastLogin: number; failures: Record<string, number>};

const file = () => path.join(process.env.TT_OPERATIONS_DIR || path.join(process.cwd(), 'data', 'operations'), 'auth-events.json');
const hourOf = (ms: number) => new Date(ms).toISOString().slice(0, 13);

export function noteSignIn(ok: boolean, now = Date.now()) {
  try {
    const target = file();
    let events: AuthEvents = {logins: 0, lastLogin: 0, failures: {}};
    try {
      const saved = JSON.parse(readFileSync(target, 'utf8')) as Partial<AuthEvents>;
      events = {logins: Number(saved.logins) || 0, lastLogin: Number(saved.lastLogin) || 0, failures: saved.failures && typeof saved.failures === 'object' ? saved.failures : {}};
    } catch {}
    if (ok) {
      events.logins += 1;
      events.lastLogin = now;
    } else {
      const hour = hourOf(now);
      events.failures[hour] = (Number(events.failures[hour]) || 0) + 1;
    }
    const oldest = hourOf(now - 3 * 3600000);
    for (const hour of Object.keys(events.failures)) if (hour < oldest) delete events.failures[hour];
    mkdirSync(path.dirname(target), {recursive: true, mode: 0o700});
    const temp = target + '.' + process.pid + '.tmp';
    writeFileSync(temp, JSON.stringify(events), {mode: 0o600});
    renameSync(temp, target);
  } catch {}
}
