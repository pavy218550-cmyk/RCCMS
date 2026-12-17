import { z } from 'zod';

export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const optDate = z.union([date, z.literal(''), z.null()]).optional().transform((v) => (v ? v : null));
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
export const money = z.coerce.number().min(0).max(999999999999).refine((v) => Number.isFinite(v), 'Invalid amount')
  .refine((v) => Math.round(v * 100) / 100 === v || /^\d+(\.\d{1,2})?$/.test(String(v)), 'Max 2 decimals');
export const positiveMoney = money.refine((v) => v > 0, 'Must be greater than 0');
export const currency = z.enum(['USD', 'KHR']);
export const id = z.string().regex(/^[A-F0-9]{32}$/i, 'Invalid id');
export const optId = z.union([id, z.literal(''), z.null()]).optional().transform((v) => (v ? v : null));
export const text = (max = 200) => z.string().trim().max(max);
export const optText = (max = 200) => z.union([z.string().trim().max(max), z.null()]).optional().transform((v) => (v ? v : null));
export const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');
