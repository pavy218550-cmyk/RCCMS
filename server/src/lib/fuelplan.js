// How much fuel a crew needs: the sum over its machines of liters/hour × hours/day.
// A machine without its own rate uses the usual rate for its type (typical diesel use on road works).
import { D } from './money.js';

export const TYPE_RATE_LPH = {
  EXCAVATOR: 15, BULLDOZER: 20, MOTOR_GRADER: 14, ROAD_ROLLER: 8, ASPHALT_PAVER: 12, DUMP_TRUCK: 10,
  WATER_TRUCK: 8, PICKUP: 3, WHEEL_LOADER: 14, BACKHOE: 7, CAR: 2, CONCRETE_MIXER: 9, CRANE_TRUCK: 10, OTHER: 8,
};

/** Working days in a month used for the monthly plan (Mon–Sat, 26 days). */
export const WORK_DAYS_MONTH = 26;

/** Liters/hour actually used for this machine. */
export const rateOf = (v) => D(v.fuel_rate_lph ?? TYPE_RATE_LPH[v.vehicle_type] ?? TYPE_RATE_LPH.OTHER);

/** Liters a day for one machine, rounded to 0.1 L. */
export const dailyLiters = (v) => rateOf(v).mul(v.hours_per_day ?? 8).toDecimalPlaces(1);

/**
 * Plan for a list of machines over `days` working days.
 * Machines in maintenance / out of service burn nothing and are left out of the total.
 */
export function crewPlan(machines, days = WORK_DAYS_MONTH) {
  let daily = D(0);
  const rows = machines.map((v) => {
    const working = !['MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'].includes(v.status);
    const perDay = dailyLiters(v);
    if (working) daily = daily.plus(perDay);
    return { ...v, rate_lph: rateOf(v).toNumber(), rate_is_default: v.fuel_rate_lph == null, daily_liters: perDay.toNumber(), working };
  });
  return { machines: rows, daily_liters: daily.toNumber(), days, period_liters: daily.mul(days).toDecimalPlaces(1).toNumber() };
}
