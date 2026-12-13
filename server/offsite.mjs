/**
 * Напоминание о копии вне сервера (13 декабря).
 *
 * Сервер живёт в бесплатном Oracle, который может забрать «простаивающую»
 * машину или молча урезать тариф. Ежедневные копии лежат на том же сервере —
 * вместе с ним и пропадут. Поэтому каждую ночь проверенная зашифрованная копия
 * уходит на Google Диск владельца (server/drive-backup.sh), а ручная копия на
 * компьютер (TrueThrills-Backup.cmd) — когда он её снимает. И то и другое
 * отмечается на сервере (server/offsite-mark.sh).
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
        'Возможные причины: Google отозвал доступ, на Диске кончилось место, все ночи шли эфиры. ' +
        'Журнал: sudo journalctl -u truethrills-drive -n 50. Переподключить Диск — на компьютере TrueThrills-GoogleDrive.cmd.';
    }
  } else {
    if (!Number.isFinite(next.missingSince)) next.missingSince = now;
    if (now - next.missingSince > maxDays * DAY) {
      message = '💾 Копии вне сервера нет ни одной: всё лежит только на сервере Oracle. ' +
        'Подключи Google Диск: на компьютере TrueThrills-GoogleDrive.cmd — копия будет уходить туда сама каждую ночь.';
    }
  }
  if (!message) {
    delete next.notifiedAt;
    return {message: null, state: next};
  }
  if (Number.isFinite(next.notifiedAt) && now - next.notifiedAt < DAY) return {message: null, state: next};
  return {message, state: {...next, notifiedAt: now}};
}

/**
 * Сколько копий держать на Google Диске (13 декабря). Бесплатно там 15 ГБ;
 * копии занимают не больше budget байт — по умолчанию 12 ГБ, остальное запас.
 *
 * files — список из rclone lsjson: {Name, Size}. Учитываются только копии
 * True Thrills; чужие файлы не трогаются и в бюджет не входят. incoming —
 * размер копии, которая сейчас будет закачана (до закачки), или 0 (после).
 *
 * Держатся самые свежие подряд, пока они вместе с incoming влезают в бюджет.
 * Самая свежая копия на Диске остаётся всегда, даже сверх бюджета: удалить
 * последнюю целую копию раньше, чем закачалась новая, — значит на время
 * остаться без копии вовсе. Возвращает имена к удалению, от старых к новым.
 */
export const DRIVE_NAME = /^TrueThrills-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]+Z\.tar\.gz\.enc$/;
export function driveRetention(files, budget, incoming = 0) {
  const ours = (Array.isArray(files) ? files : [])
    .filter((f) => f && !f.IsDir && typeof f.Name === 'string' && DRIVE_NAME.test(f.Name) && Number.isFinite(f.Size) && f.Size >= 0)
    .sort((a, b) => (a.Name < b.Name ? 1 : a.Name > b.Name ? -1 : 0));
  let total = incoming;
  let cut = ours.length;
  for (let i = 0; i < ours.length; i++) {
    if (i > 0 && total + ours[i].Size > budget) { cut = i; break; }
    total += ours[i].Size;
  }
  return ours.slice(cut).map((f) => f.Name).reverse();
}
