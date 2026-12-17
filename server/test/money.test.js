import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcPayroll, planLoanDeductions, applyRepayment, overtimeAmount, hoursBetween, hourlyRate, toUSD, toKHR, convert, fuelTotal, D } from '../src/lib/money.js';
import { schedule } from '../src/routes/loans.js';
import { workHours, lateFlags, halfFor, sessionHours } from '../src/routes/attendance.js';
import { can, permissionsFor } from '../src/lib/permissions.js';
import { splitSql } from '../scripts/migrate.js';

test('critical payroll example: gross 370, net 310', () => {
  const r = calcPayroll({ basic: 300, overtime: 50, allowances: 20, bonuses: 0, loanDeduction: 50, otherDeductions: 10 });
  assert.equal(r.gross.toFixed(2), '370.00');
  assert.equal(r.net.toFixed(2), '310.00');
  assert.equal(r.insufficient, false);
});

test('payroll uses exact decimals (no float drift)', () => {
  const r = calcPayroll({ basic: 0.1, overtime: 0.2 });
  assert.equal(r.gross.toFixed(2), '0.30');
  const big = calcPayroll({ basic: 1234567.89, overtime: 0.01, allowances: 0.1 });
  assert.equal(big.gross.toFixed(2), '1234568.00');
});

test('payroll flags insufficient net salary and rejects negatives', () => {
  assert.equal(calcPayroll({ basic: 100, loanDeduction: 150 }).insufficient, true);
  assert.throws(() => calcPayroll({ basic: -1 }));
});

test('loan example: 100 repaid 30 + 30 + 40 → 0, further repayment refused', () => {
  let repaid = D(0);
  for (const amt of [30, 30, 40]) repaid = applyRepayment(100, repaid, amt).repaid;
  assert.equal(repaid.toFixed(2), '100.00');
  assert.equal(D(100).minus(repaid).toFixed(2), '0.00');
  assert.throws(() => applyRepayment(100, repaid, 1), /already fully repaid/);
});

test('repayment can never exceed remaining balance', () => {
  assert.throws(() => applyRepayment(100, 70, 31), /exceeds remaining/);
  assert.throws(() => applyRepayment(100, 0, 0), /greater than zero/);
  assert.equal(applyRepayment(100, 70, 30).paidOff, true);
});

test('loan deduction plan caps at remaining balance and available pay', () => {
  const p = planLoanDeductions([{ id: 'a', principal: 100, repaid: 90, monthly: 30 }], 500);
  assert.equal(p.total.toFixed(2), '10.00');
  const short = planLoanDeductions([{ id: 'a', principal: 300, repaid: 0, monthly: 200 }, { id: 'b', principal: 100, repaid: 0, monthly: 50 }], 220);
  assert.equal(short.total.toFixed(2), '220.00');
  assert.equal(short.shortfall.toFixed(2), '30.00');
  assert.equal(planLoanDeductions([{ id: 'x', principal: 50, repaid: 50, monthly: 10 }], 300).plan.length, 0);
});

test('loan schedule ends exactly at zero', () => {
  const s = schedule(100, 0, 30, '2026-01');
  assert.deepEqual(s.map((x) => x.amount), [30, 30, 30, 10]);
  assert.equal(s.at(-1).balance, 0);
  assert.equal(s.at(-1).month, '2026-04');
});

test('overtime = hours × rate × multiplier', () => {
  assert.equal(overtimeAmount(2, 10, 1.5).toFixed(2), '30.00');
  assert.equal(hoursBetween('17:30', '20:00').toFixed(2), '2.50');
  assert.equal(hoursBetween('22:00', '02:00').toFixed(2), '4.00');
  assert.equal(hourlyRate(416, 26, 8).toFixed(4), '2.0000');
  assert.throws(() => hoursBetween('25:00', '26:00'));
});

test('currency conversion with stored rate', () => {
  assert.equal(toUSD(410000, 'KHR', 4100).toFixed(2), '100.00');
  assert.equal(toKHR(25, 'USD', 4100).toFixed(0), '102500');
  assert.equal(convert(100, 'USD', 'USD', 4100).toFixed(2), '100.00');
  assert.throws(() => toUSD(1000, 'KHR', 0));
});

test('fuel total = liters × unit price', () => {
  assert.equal(fuelTotal(152.5, 1.059).toFixed(2), '161.50');
  assert.equal(fuelTotal(100, 4300).toFixed(2), '430000.00');
});

test('attendance hours and late/early flags', () => {
  assert.equal(workHours('07:00', '17:00', 60), 9);
  assert.equal(workHours('07:00', '11:00', 60), 4);
  assert.throws(() => workHours('17:00', '07:00'));
  const s = { work_start: '07:00', work_end: '17:00', late_grace_minutes: 10 };
  assert.deepEqual(lateFlags('07:10', '17:00', s), { late: false, early: false });
  assert.deepEqual(lateFlags('07:11', '16:59', s), { late: true, early: true });
});

test('morning / afternoon scan windows', () => {
  const sess = { am_start: '07:00', am_end: '12:00', pm_start: '13:00', pm_end: '17:00', grace_minutes: 10 };
  assert.deepEqual(halfFor('04:59', sess), { error: 'EARLY' }, 'more than 2 h before start');
  assert.deepEqual(halfFor('05:00', sess), { half: 'AM', late: false });
  assert.deepEqual(halfFor('07:10', sess), { half: 'AM', late: false }, 'inside the grace period');
  assert.deepEqual(halfFor('07:11', sess), { half: 'AM', late: true });
  assert.deepEqual(halfFor('11:59', sess), { half: 'AM', late: true });
  assert.deepEqual(halfFor('12:00', sess), { half: 'PM', late: false }, 'noon starts the afternoon; lunch scans are on time');
  assert.deepEqual(halfFor('13:10', sess), { half: 'PM', late: false });
  assert.deepEqual(halfFor('13:11', sess), { half: 'PM', late: true });
  assert.deepEqual(halfFor('17:00', sess), { error: 'CLOSED' });
  assert.equal(sessionHours(sess, true, true), 9);
  assert.equal(sessionHours(sess, true, false), 5);
  assert.equal(sessionHours(sess, false, true), 4);
});

test('role permissions', () => {
  assert.equal(can('EMPLOYEE', 'payroll', 'view'), false);
  assert.equal(can('ACCOUNTANT', 'expenses', 'approve'), true);
  assert.equal(can('PM', 'income', 'view'), false);
  assert.equal(can('HR', 'audit', 'view'), false);
  assert.equal(can('SUPER_ADMIN', 'audit', 'view'), true);
  assert.equal(!!permissionsFor('EMPLOYEE').dashboard?.view, false); // staff only see their own page
  assert.equal(!!permissionsFor('DRIVER').dashboard?.view, false);
  assert.equal(permissionsFor('HR').dashboard.view, true);
  assert.equal(can('PM', 'recruitment', 'view'), false); // applications are HR's
  assert.equal(can('ADMIN', 'payroll', 'approve'), false); // the director (Super Admin) approves money
  assert.equal(can('ADMIN', 'users', 'roles'), false); // only the Super Admin changes permissions
});

test('SQL splitter handles PL/SQL blocks', () => {
  const s = splitSql('CREATE TABLE a (x NUMBER);\nCREATE OR REPLACE TRIGGER t\nBEFORE DELETE ON a\nBEGIN\n  NULL;\nEND;\n/\nSELECT 1 FROM dual;');
  assert.equal(s.length, 3);
  assert.match(s[1], /END;$/);
});
