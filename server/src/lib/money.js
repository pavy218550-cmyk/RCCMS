// All money math uses decimal.js — never JS floating point arithmetic.
import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export const D = (v) => new Decimal(v == null || v === '' ? 0 : v);
export const r2 = (v) => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
/** Decimal -> JS number with exactly 2 decimals (safe to bind to Oracle NUMBER). */
export const n2 = (v) => Number(r2(v).toFixed(2));

/** Convert an amount to USD using the rate stored with the transaction. */
export function toUSD(amount, currency, usdToKhr) {
  if (currency === 'USD') return r2(amount);
  if (!usdToKhr || D(usdToKhr).lte(0)) throw new Error('Exchange rate required for KHR');
  return r2(D(amount).div(usdToKhr));
}
export function toKHR(amount, currency, usdToKhr) {
  if (currency === 'KHR') return D(amount).toDecimalPlaces(0);
  return D(amount).mul(usdToKhr).toDecimalPlaces(0);
}
export function convert(amount, from, to, usdToKhr) {
  if (from === to) return r2(amount);
  return to === 'USD' ? toUSD(amount, from, usdToKhr) : toKHR(amount, from, usdToKhr);
}

/** 'HH:MM' -> hours between start and end (handles shifts past midnight). */
export function hoursBetween(start, end) {
  const toMin = (s) => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s || '');
    if (!m) throw new Error(`Invalid time ${s}`);
    return Number(m[1]) * 60 + Number(m[2]);
  };
  let diff = toMin(end) - toMin(start);
  if (diff <= 0) diff += 24 * 60;
  return r2(D(diff).div(60));
}

/** Overtime Amount = Approved Hours × Hourly Rate × Multiplier */
export function overtimeAmount(hours, hourlyRate, multiplier = 1.5) {
  return r2(D(hours).mul(hourlyRate).mul(multiplier));
}

/** Hourly rate derived from monthly salary: salary / (working days × hours per day). */
export function hourlyRate(monthlySalary, workingDays = 26, hoursPerDay = 8) {
  return D(monthlySalary).div(D(workingDays).mul(hoursPerDay)).toDecimalPlaces(4);
}

/**
 * Gross = Basic + Overtime + Allowances + Bonuses + Other income
 * Net   = Gross − Loan repayment − Other deductions
 */
export function calcPayroll({ basic = 0, overtime = 0, allowances = 0, bonuses = 0, otherIncome = 0,
  loanDeduction = 0, otherDeductions = 0 }) {
  const parts = [basic, overtime, allowances, bonuses, otherIncome, loanDeduction, otherDeductions];
  if (parts.some((p) => D(p).isNegative())) throw new Error('Payroll components cannot be negative');
  const gross = r2(D(basic).plus(overtime).plus(allowances).plus(bonuses).plus(otherIncome));
  const net = r2(gross.minus(loanDeduction).minus(otherDeductions));
  return { gross, net, insufficient: net.isNegative() };
}

/**
 * Decide this month's loan deductions.
 * Never deducts more than a loan's remaining balance, nor more than the pay available.
 * loans: [{ id, principal, repaid, monthly }] (same currency as payroll)
 */
export function planLoanDeductions(loans, availablePay) {
  let left = D(availablePay).isNegative() ? D(0) : D(availablePay);
  const plan = [];
  let shortfall = D(0);
  for (const l of loans) {
    const remaining = D(l.principal).minus(l.repaid);
    if (remaining.lte(0)) continue;
    const wanted = Decimal.min(D(l.monthly), remaining);
    const take = Decimal.min(wanted, left);
    if (take.lt(wanted)) shortfall = shortfall.plus(wanted.minus(take));
    if (take.gt(0)) plan.push({ loanId: l.id, amount: r2(take), remainingAfter: r2(remaining.minus(take)) });
    left = left.minus(take);
  }
  const total = plan.reduce((s, p) => s.plus(p.amount), D(0));
  return { plan, total: r2(total), shortfall: r2(shortfall) };
}

/** Validate a repayment against a loan; returns the new repaid total or throws. */
export function applyRepayment(principal, repaid, amount) {
  const a = D(amount);
  if (a.lte(0)) throw new Error('Repayment must be greater than zero');
  const remaining = D(principal).minus(repaid);
  if (remaining.lte(0)) throw new Error('Loan is already fully repaid');
  if (a.gt(remaining)) throw new Error(`Repayment exceeds remaining balance (${remaining.toFixed(2)})`);
  const newRepaid = r2(D(repaid).plus(a));
  return { repaid: newRepaid, remaining: r2(D(principal).minus(newRepaid)), paidOff: newRepaid.eq(principal) };
}

/** Fuel: Total = Quantity × Unit price (2 dp). */
export const fuelTotal = (liters, unitPrice) => r2(D(liters).mul(unitPrice));
