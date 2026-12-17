import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordProblems, generatePassword } from '../../shared/password.js';

const codes = (pw, ctx) => (passwordProblems(pw, ctx) || []).map((p) => p.code);

test('password policy: strong passwords pass, each weakness is named', () => {
  assert.equal(passwordProblems('Kp#7vLm2qT9w'), null);
  assert.deepEqual(codes('short1A!'), ['LENGTH']);
  assert.ok(codes('alllowercase1!').includes('UPPER'));
  assert.ok(codes('NoSymbolHere12').includes('SYMBOL'));
  assert.ok(codes('NoDigitsHere!!x').includes('DIGIT'));
  assert.ok(codes('Abc12345!xyz').includes('PATTERN'), '1234 run');
  assert.ok(codes('Qwer#9Lm2vT8').includes('PATTERN'), 'keyboard run');
  assert.ok(codes('Kp#7vvvLm2qT').includes('PATTERN'), 'three in a row');
  assert.ok(codes('P@ssw0rd#2026').includes('COMMON'), 'letter swaps do not hide common words');
  assert.ok(codes('Rccms@2026').includes('COMMON'), 'company name');
  assert.ok(codes('Kp#7 vLm2qT9w').includes('CHARSET'), 'no spaces');
  assert.ok(codes('Kp#7vLm2qT9wក').includes('CHARSET'), 'no Khmer letters');
  assert.ok(codes('Sophea#9Lm2vT', { email: 'sophea@rccms.local', name: 'Sophea Chan' }).includes('PERSONAL'));
});

test('password generator always satisfies the policy', () => {
  for (let i = 0; i < 200; i++) {
    const pw = generatePassword();
    assert.equal(pw.length, 14);
    assert.equal(passwordProblems(pw), null, pw);
  }
});
