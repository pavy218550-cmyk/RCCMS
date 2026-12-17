import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitAmount, checkAmount, cardToken } from '../src/routes/crews.js';
import { D } from '../src/lib/money.js';

const sum = (a) => a.reduce((s, x) => s.plus(x), D(0)).toString();

test('crew split: shares always add up to the exact total, in whole cents / riel', () => {
  assert.deepEqual(splitAmount('100', [1, 1, 1], 'USD'), ['33.34', '33.33', '33.33']);
  assert.deepEqual(splitAmount('150000', [1, 1, 1], 'KHR'), ['50000', '50000', '50000']);
  assert.deepEqual(splitAmount('100000', [1, 1, 1], 'KHR'), ['33334', '33333', '33333']);
  // By days present, with half days; nobody with 0 days gets anything.
  const s = splitAmount('600000', ['22', '20.5', '0', '18'], 'KHR');
  assert.equal(sum(s), '600000');
  assert.equal(s[2], '0');
  assert.ok(D(s[0]).gt(s[1]) && D(s[1]).gt(s[3]));
  // 0.1 + 0.2 style totals stay exact.
  assert.equal(sum(splitAmount('0.30', [1, 2], 'USD')), '0.3');
  assert.throws(() => splitAmount('10.5', [1], 'KHR'), /decimals/);
  assert.throws(() => splitAmount('10', [0, 0], 'USD'), /share/);
});

test('crew amounts: positive and within the currency precision; card QR parsing', () => {
  assert.equal(checkAmount('12.5', 'USD').toString(), '12.5');
  assert.throws(() => checkAmount('12.345', 'USD'), /2 decimals/);
  assert.throws(() => checkAmount('1000.5', 'KHR'), /whole/);
  assert.throws(() => checkAmount('0', 'USD'), /greater/);
  assert.throws(() => checkAmount('-5', 'KHR'), /greater/);
  const t = 'Ab3_dEf-9hIjKlMnOpQrStUv';
  assert.equal(cardToken(`https://rccms.example.com/verify-card/${t}`), t);
  assert.equal(cardToken(`http://192.168.1.5:4000/verify-card/${t}?x=1`), t);
  assert.equal(cardToken(t), t);
  assert.equal(cardToken('RCCMS:ATT:whatever'), null);
  assert.equal(cardToken('https://evil.example/verify-card/short'), null);
});
