import {consumeLoginAttempt,resetLoginAttempts} from '@/lib/rate-limit';
import { clearSessionCookie, createSessionCookie, revokeAllSessions, verifyPassword } from '@/lib/auth';
import { BODY_SMALL, failure, originCheck, readJson, requireOwner, result } from '@/lib/server';
import { noteSignIn } from '@/lib/auth-events';

export async function POST(req: Request) {
  try {
    originCheck(req);
    const d = await readJson(req, BODY_SMALL);
    if (d.action === 'logout') {
      return result({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
    }
    // «Выйти на всех устройствах». Обычный выход стирает cookie только в этом
    // браузере; её копия, снятая с чужого компьютера, оставалась годной до
    // своего срока, и смена пароля на это не влияла никак.
    if (d.action === 'revokeAll') {
      await requireOwner(req);
      revokeAllSessions();
      return result({ ok: true }, 200, { 'Set-Cookie': createSessionCookie(req) });
    }
    const retry=consumeLoginAttempt(req);if(retry)return result({error:'#err.loginLimited'},429,{'Retry-After':String(retry)});
    const password = String(d.password ?? '');
    // Каждый вход и каждая неудача идут в счёт для сигналов владельцу в
    // Telegram (аудит 13 декабря): чужой вход и подбор пароля видны сразу.
    if (!password || !verifyPassword(password)) { noteSignIn(false); throw new Error('#err.badPassword'); }
    noteSignIn(true);
    resetLoginAttempts(req);
    return result({ ok: true }, 200, { 'Set-Cookie': createSessionCookie(req) });
  } catch (e) {
    return failure(e);
  }
}
