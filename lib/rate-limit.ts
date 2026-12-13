import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {getDb} from '@/db';

/**
 * Счётчики попыток в таблице rate_limits.
 *
 * Адрес берётся из X-Real-IP и только когда TRUST_PROXY=true: без прокси
 * заголовку верить нельзя. Когда адреса нет, все запросы попадали бы в одно
 * ведро — для входа владельца это допустимо (он один), а для подписки на
 * уведомления означало бы, что десятый слушатель закрывает регистрацию всем
 * остальным. Поэтому ведро без адреса возвращается отдельно, и вызывающий
 * решает, что с этим делать.
 */
function clientIp(req: Request) {
  if (process.env.TRUST_PROXY !== 'true') return null;
  const ip = req.headers.get('x-real-ip') ?? '';
  return isIP(ip) ? ip : null;
}
function key(bucket: string, who: string) {
  return createHmac('sha256', process.env.SESSION_SECRET ?? '').update(bucket + ':' + who).digest('hex');
}
/** Возвращает 0, если попытка разрешена, иначе секунды до снятия блокировки. */
function consume(id: string, max: number, windowMs: number) {
  const db = getDb().$client, now = Date.now();
  return db.transaction(() => {
    db.prepare('DELETE FROM rate_limits WHERE expires_at<=?').run(now);
    const row = db.prepare('SELECT attempts,expires_at FROM rate_limits WHERE id=?').get(id) as {attempts: number; expires_at: number} | undefined;
    if (row && row.attempts >= max) return Math.max(1, Math.ceil((row.expires_at - now) / 1000));
    db.prepare('INSERT INTO rate_limits(id,attempts,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET attempts=attempts+1').run(id, now + windowMs);
    return 0;
  })();
}

export function consumeLoginAttempt(req: Request) {
  return consume(key('login', clientIp(req) ?? 'direct'), 10, 600000);
}
export function resetLoginAttempts(req: Request) {
  getDb().$client.prepare('DELETE FROM rate_limits WHERE id=?').run(key('login', clientIp(req) ?? 'direct'));
}
/**
 * Регистрация устройства для уведомлений. Своё устройство человек
 * перерегистрирует редко — при смене токена FCM и при смене языка, — так что
 * десяток попыток в час с одного адреса это с большим запасом. Общий предел
 * числа устройств остаётся последним рубежом.
 *
 * Без доверенного прокси адреса нет и ограничивать нечего: глобальное ведро
 * закрыло бы регистрацию всем сразу, а это хуже, чем её отсутствие.
 */
export function consumeSubscribeAttempt(req: Request) {
  const ip = clientIp(req);
  return ip === null ? 0 : consume(key('subscribe', ip), 10, 3600000);
}

/** Aggregate usage events: bound abuse; does not limit media playback. */
export function consumePublicAttempt(req:Request,bucket:string,max:number,windowMs:number){
 return consume(key(bucket,clientIp(req)??'direct'),max,windowMs);
}

/**
 * Ключ адреса для учёта мест и трафика: HMAC адреса, а не сам адрес — в базе
 * адрес не хранится. Без доверенного прокси адреса нет, и ключа тоже.
 */
export function addressKey(req: Request, bucket: string) {
  const ip = clientIp(req);
  return ip === null ? null : key(bucket, ip);
}
/**
 * Входы в эфир с одного адреса. Слушатель входит раз и потом изредка
 * переподключается — при смене сети или после паузы. Десятки входов за
 * минуты — это скрипт, который занимает места (аудит 13 декабря).
 */
export function consumeLiveJoin(req: Request) {
  const ip = clientIp(req);
  return ip === null ? 0 : consume(key('live-join', ip), 20, 600000);
}

/**
 * Суточный предел звука на один адрес (аудит 13 декабря, п. 5).
 *
 * Месячный «стоп-кран» трафика (lib/traffic-pause.ts) бережёт деньги, но им
 * можно было воспользоваться нарочно: несколько серверов качают выпуски по
 * кругу, пока не наберётся предел месяца, — и до 1-го числа звук выключен у
 * всех слушателей. Теперь один адрес за сутки получает не больше
 * TRAFFIC_ADDRESS_DAY_GB (по умолчанию 30 ГБ). Слушатель, который восемь
 * часов подряд слушает эфир в 320 кбит/с, тратит чуть больше гигабайта: запас
 * оставлен на абонентов одного оператора за общим адресом.
 */
export function trafficPerAddressLimit() {
  const raw = process.env.TRAFFIC_ADDRESS_DAY_GB;
  if (raw === undefined) return 30e9;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error('TRAFFIC_ADDRESS_DAY_GB должен быть числом больше нуля.');
  return value * 1e9;
}
/**
 * Учёт отданного звука по адресу. Окно — сутки с первой отдачи. Каждая
 * функция возвращает 0, когда отдавать можно, иначе — секунды до нового
 * окна. Без адреса (нет доверенного прокси) не учитывается ничего.
 */
function trafficTx<T>(req: Request, work: (row: {attempts: number; expires_at: number} | undefined, add: (bytes: number) => void, wait: number, max: number) => T, none: T): T {
  const ip = clientIp(req);
  if (ip === null) return none;
  const max = trafficPerAddressLimit(), id = key('traffic', ip), db = getDb().$client, now = Date.now();
  return db.transaction(() => {
    db.prepare('DELETE FROM rate_limits WHERE expires_at<=?').run(now);
    const row = db.prepare('SELECT attempts,expires_at FROM rate_limits WHERE id=?').get(id) as {attempts: number; expires_at: number} | undefined;
    const wait = row ? Math.max(1, Math.ceil((row.expires_at - now) / 1000)) : 86400;
    const add = (bytes: number) => { if (bytes > 0) db.prepare('INSERT INTO rate_limits(id,attempts,expires_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET attempts=attempts+excluded.attempts').run(id, bytes, now + 86400000); };
    return work(row, add, wait, max);
  })();
}
/** Кусок известного размера (сегмент эфира): не влезает в предел — не отдаётся. */
export function consumeTraffic(req: Request, bytes: number) {
  return trafficTx(req, (row, add, wait, max) => {
    if ((row?.attempts ?? 0) + bytes > max) return wait;
    add(bytes);
    return 0;
  }, 0);
}
/** Исчерпан ли предел адреса — до начала отдачи файла. */
export function trafficWait(req: Request) {
  return trafficTx(req, (row, _add, wait, max) => (row?.attempts ?? 0) >= max ? wait : 0, 0);
}
/** Учесть уже отданное; вернуть паузу, если предел этим превышен. */
function addTraffic(req: Request, bytes: number) {
  return trafficTx(req, (row, add, wait, max) => {
    add(bytes);
    return (row?.attempts ?? 0) + bytes > max ? wait : 0;
  }, 0);
}
/**
 * Поток файла со счётчиком: учитывается то, что действительно ушло, а не
 * запрошенный диапазон. Плеер просит «с этого места до конца» и обрывает
 * запрос при перемотке — считать весь остаток значило бы наказывать за
 * перемотку. Учёт — каждые 4 МБ и в конце; превысил предел посреди файла —
 * отдача обрывается.
 */
export function meterTraffic(req: Request, body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  if (clientIp(req) === null) return body;
  const reader = body.getReader();
  let pending = 0, done = false;
  const flush = () => { const bytes = pending; pending = 0; return bytes ? addTraffic(req, bytes) : 0; };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const part = await reader.read();
      if (part.done) { if (!done) { done = true; flush(); } controller.close(); return; }
      pending += part.value.byteLength;
      controller.enqueue(part.value);
      if (pending >= 4 * 1024 * 1024 && flush()) {
        done = true;
        await reader.cancel().catch(() => {});
        controller.error(new Error('#err.trafficAddress'));
      }
    },
    async cancel(reason) {
      if (!done) { done = true; flush(); }
      await reader.cancel(reason).catch(() => {});
    },
  // Читать из файла только по запросу получателя: с запасом впрок счётчик
  // учёл бы и то, что так и не ушло.
  }, {highWaterMark: 0});
}
/**
 * Попытка из ведра на адрес, которая без адреса не ограничивается вовсе: общее
 * ведро на весь интернет отрезало бы всех разом (как с подпиской).
 */
export function consumeAddressAttempt(req: Request, bucket: string, max: number, windowMs: number) {
  const ip = clientIp(req);
  return ip === null ? 0 : consume(key(bucket, ip), max, windowMs);
}
