/**
 * Напоминание о копии вне сервера (13 декабря).
 *
 * Сервер живёт в бесплатном Oracle, который может забрать «простаивающую»
 * машину или молча урезать тариф. Ежедневные копии лежат на том же сервере —
 * вместе с ним и пропадут. Поэтому каждый день проверенная копия уезжает на
 * компьютер владельца (tools/windows/TrueThrills-AutoBackup.ps1), а сервер
 * отмечает это (server/offsite-mark.sh).
 *
 * Здесь — решение монитора, о чём напомнить: копия старше MAX_DAYS дней или
 * её не было ни разу (после такого же срока с первой проверки — чтобы было
 * время её настроить). Напоминание — не чаще раза в сутки. Без файлов и сети:
 * проверяет tests/unit/offsite.mjs.
 */
export const MAX_DAYS = 3;
const DAY = 86400000;

/**
 * marker — содержимое data/operations/offsite-backup.json или null.
 * state — что монитор помнит: {missingSince, notifiedAt}.
 * Возвращает текст напоминания (или null) и новое состояние. Состояние с
 * notifiedAt сохраняется только после доставки.
 */
export function offsiteNotice(marker, state, now, {maxDays = MAX_DAYS} = {}) {
  const next = {};
  if (Number.isFinite(state?.missingSince)) next.missingSince = state.missingSince;
  if (Number.isFinite(state?.notifiedAt)) next.notifiedAt = state.notifiedAt;
  const at = typeof marker?.at === 'string' ? Date.parse(marker.at) : NaN;
  let message = null;
  if (Number.isFinite(at)) {
    delete next.missingSince;
    const days = Math.floor((now - at) / DAY);
    if (now - at > maxDays * DAY) {
      message = `💾 Копия вне сервера не обновлялась ${days} дн. (последняя — ${marker.at.slice(0, 10)}). ` +
        'Если компьютер был выключен — включи его, автокопия догонит сама. Если включён — загляни в журнал автокопии или запусти TrueThrills-Backup.cmd.';
    }
  } else {
    if (!Number.isFinite(next.missingSince)) next.missingSince = now;
    if (now - next.missingSince > maxDays * DAY) {
      message = '💾 Копии вне сервера нет ни одной: всё лежит только на сервере Oracle. ' +
        'Запусти на компьютере TrueThrills-AutoBackup.cmd — копия будет уезжать сама каждый день.';
    }
  }
  if (!message) {
    delete next.notifiedAt;
    return {message: null, state: next};
  }
  if (Number.isFinite(next.notifiedAt) && now - next.notifiedAt < DAY) return {message: null, state: next};
  return {message, state: {...next, notifiedAt: now}};
}
