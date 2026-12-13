#!/usr/bin/env node
/**
 * Сигналы о входах в студию (server/auth-alerts.mjs, аудит 13 декабря, п. 7).
 *
 * Обе ошибки здесь дорогие: промолчать о чужом входе — владелец не узнает о
 * краже пароля; повторять одно и то же каждые пять минут — он перестанет
 * читать сигналы, и важный утонет.
 */
import assert from 'node:assert/strict';
import {authAlerts, hourOf, THRESHOLD} from '../../server/auth-alerts.mjs';

const at = Date.UTC(2026, 11, 13, 6, 15);
const opts = {timeZone: 'Europe/Rome'};

// Первый запуск: прошлые входы — не новость.
let r = authAlerts({logins: 7, lastLogin: at, failures: {}}, {}, opts);
assert.deepEqual(r.messages, [], 'при первом запуске о прошлых входах не сообщаем');
assert.equal(r.state.logins, 7);

// Новый вход — одно сообщение со временем по Риму.
r = authAlerts({logins: 8, lastLogin: at, failures: {}}, r.state, opts);
assert.equal(r.messages.length, 1, 'о новом входе нужно сообщить');
assert.match(r.messages[0], /Вход в студию: 13\.12, 07:15/, 'время входа — по часам владельца: ' + r.messages[0]);
assert.match(r.messages[0], /не ты/, 'сообщение должно сказать, что делать, если вход чужой');
assert.equal(r.state.logins, 8);

// Тот же вход второй раз не повторяется.
assert.deepEqual(authAlerts({logins: 8, lastLogin: at, failures: {}}, r.state, opts).messages, [], 'о том же входе повторять нельзя');

// Несколько входов между проверками — одно сообщение с числом.
r = authAlerts({logins: 11, lastLogin: at + 60000, failures: {}}, r.state, opts);
assert.equal(r.messages.length, 1);
assert.match(r.messages[0], /и ещё 2/, 'три входа за пять минут — одно сообщение и счёт: ' + r.messages[0]);

// Волна неудачных входов: от порога — один раз на час.
const hour = hourOf(at);
let state = r.state;
assert.deepEqual(authAlerts({logins: 11, lastLogin: at, failures: {[hour]: THRESHOLD - 1}}, state, opts).messages, [], 'ниже порога — молчим: свои опечатки не тревога');
r = authAlerts({logins: 11, lastLogin: at, failures: {[hour]: THRESHOLD}}, state, opts);
assert.equal(r.messages.length, 1, 'волна неудачных входов — тревога');
assert.match(r.messages[0], new RegExp(`${THRESHOLD} неудачных попыток входа за час \\(06:00 UTC\\)`));
state = r.state;
assert.deepEqual(authAlerts({logins: 11, lastLogin: at, failures: {[hour]: THRESHOLD + 40}}, state, opts).messages, [], 'о том же часе второй раз не сообщаем');
const next = hourOf(at + 3600000);
r = authAlerts({logins: 11, lastLogin: at, failures: {[hour]: 60, [next]: THRESHOLD + 5}}, state, opts);
assert.equal(r.messages.length, 1, 'новый час подбора — новое сообщение');
assert.ok(r.state.alertedHours.includes(next));

// Вход и подбор вместе — оба сообщения.
r = authAlerts({logins: 12, lastLogin: at, failures: {[hourOf(at + 7200000)]: 99}}, r.state, opts);
assert.equal(r.messages.length, 2);

// Мусор в файле не роняет монитор и не выдумывает входов.
for (const junk of [null, {}, {logins: 'x', failures: 'y'}, {logins: -3}]) {
  const out = authAlerts(junk, {logins: 5, alertedHours: []}, opts);
  assert.deepEqual(out.messages, [], 'испорченный файл событий: ' + JSON.stringify(junk));
}
// Память о часах не растёт бесконечно.
const many = Object.fromEntries(Array.from({length: 100}, (_, i) => [hourOf(at + i * 3600000), 50]));
assert.ok(authAlerts({logins: 0, failures: many}, {logins: 0}, opts).state.alertedHours.length <= 48, 'память о сообщённых часах должна быть ограничена, иначе файл состояния растёт бесконечно');

console.log('PASS: сигналы о входах — новый вход один раз, волна неудачных один раз на час, мусор не роняет монитор');
