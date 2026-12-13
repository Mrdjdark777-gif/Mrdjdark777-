/**
 * Сигналы владельцу о входах в студию (аудит 13 декабря, п. 7).
 *
 * Пароль автора подбирают с тысяч адресов — на каждый даётся по 10 попыток в
 * 10 минут, и о волне неудачных входов владелец не узнавал. А вход с
 * украденным паролем выглядел так же, как его собственный. Теперь:
 * - о каждом успешном входе в студию приходит сообщение: свой вход владелец
 *   узнает, чужой — увидит сразу;
 * - о волне неудачных входов (THRESHOLD за час и больше) — одно сообщение на
 *   этот час.
 *
 * Приложение пишет события в data/operations/auth-events.json
 * (lib/auth-events.ts), монитор раз в пять минут читает их и решает, о чём
 * сказать. Здесь только решение, без файлов и сети, — его проверяет
 * tests/unit/auth-alerts.mjs.
 */

export const THRESHOLD = 20;

/** Час события в виде 2026-12-13T07 (UTC) — так приложение копит неудачи. */
export function hourOf(ms) {
  return new Date(ms).toISOString().slice(0, 13);
}

function when(ms, timeZone) {
  try {
    return new Intl.DateTimeFormat('ru-RU', {timeZone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  }
}

/**
 * events — содержимое auth-events.json: {logins, lastLogin, failures: {час: число}}.
 * state — что монитор уже сообщил: {logins, alertedHours: [час…]}.
 * Возвращает сообщения и новое состояние. Сохранять состояние надо только
 * после доставки: не дошло — скажем в следующий раз.
 */
export function authAlerts(events, state, {timeZone = 'Europe/Rome', threshold = THRESHOLD} = {}) {
  const messages = [];
  const logins = Number.isSafeInteger(events?.logins) && events.logins >= 0 ? events.logins : 0;
  // Первый запуск: прошлые входы — не новость, запоминаем точку отсчёта.
  const known = Number.isSafeInteger(state?.logins) ? state.logins : logins;
  if (logins > known) {
    const extra = logins - known - 1;
    messages.push('🔑 Вход в студию: ' + when(events.lastLogin, timeZone) +
      (extra > 0 ? ` (и ещё ${extra} с прошлой проверки)` : '') +
      '. Если это был не ты — смени пароль автора и выйди на всех устройствах.');
  }
  const alerted = new Set(Array.isArray(state?.alertedHours) ? state.alertedHours : []);
  for (const [hour, count] of Object.entries(events?.failures ?? {}).sort()) {
    if (!(Number(count) >= threshold) || alerted.has(hour)) continue;
    alerted.add(hour);
    messages.push(`⚠️ Подбирают пароль студии: ${count} неудачных попыток входа за час (${hour.slice(11, 13)}:00 UTC). ` +
      'Если пароль — те 16 случайных символов от сервера, подобрать его нельзя; если ставил свой — замени на длинный случайный.');
  }
  return {messages, state: {logins: Math.max(logins, known), alertedHours: [...alerted].sort().slice(-48)}};
}
