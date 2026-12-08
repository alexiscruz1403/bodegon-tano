import { z } from 'zod';
import type { NextOpening } from './schedule';

/** Sucursales, horarios y cierres (SPEC §2.2, §2.4, §9.2). */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Como máximo ${max} caracteres.`)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null));

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Al menos 2 caracteres.')
  .max(80, 'Como máximo 80 caracteres.')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Solo minúsculas, números y guiones.');

const branchFields = z.object({
  name: z.string().trim().min(1, 'Escribí un nombre.').max(120, 'Como máximo 120 caracteres.'),
  slug: slugSchema,
  address: optionalText(255),
  phone: optionalText(30),
  acceptsTakeaway: z.boolean(),
  acceptsOnline: z.boolean(),
  isActive: z.boolean(),
});

export const branchInputSchema = branchFields.extend({
  acceptsTakeaway: z.boolean().default(true),
  acceptsOnline: z.boolean().default(true),
  isActive: z.boolean().default(true),
});
export type BranchInput = z.input<typeof branchInputSchema>;
export const branchUpdateSchema = branchFields.partial();
export type BranchUpdate = z.input<typeof branchUpdateSchema>;

/** Convierte un nombre en slug sugerido ("Villa Crespo" → "villa-crespo"). */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

// ── Horarios ─────────────────────────────────────────────────────────────

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const timeSchema = z.string().regex(TIME_RE, 'Usá el formato 20:30.');

export const openingHourSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    opensAt: timeSchema,
    closesAt: timeSchema,
  })
  .refine((v) => v.opensAt !== v.closesAt, {
    path: ['closesAt'],
    message: 'Tiene que cerrar a otra hora.',
  });
export type OpeningHourInput = z.infer<typeof openingHourSchema>;

export const openingHoursSchema = z.object({
  hours: z.array(openingHourSchema).max(42, 'Demasiadas franjas.'),
});
export type OpeningHoursInput = z.infer<typeof openingHoursSchema>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const dateSchema = z.string().regex(DATE_RE, 'Elegí una fecha.');

export const closureInputSchema = z.object({
  date: dateSchema,
  reason: optionalText(160),
});
export type ClosureInput = z.input<typeof closureInputSchema>;

// ── Vistas ───────────────────────────────────────────────────────────────

export interface OpeningHourView {
  id: string;
  dayOfWeek: number;
  opensAt: string;
  closesAt: string;
}

export interface ClosureView {
  id: string;
  date: string;
  reason: string | null;
}

export interface BranchView {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  phone: string | null;
  acceptsTakeaway: boolean;
  acceptsOnline: boolean;
  isActive: boolean;
  isOpen: boolean;
  userCount: number;
  tableCount: number;
}

export interface BranchStatus {
  isOpen: boolean;
  nextOpening: NextOpening | null;
}
