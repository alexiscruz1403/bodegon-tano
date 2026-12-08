import { z } from 'zod';
import type { NextOpening } from './schedule';

/** Catálogo: categorías, productos, variantes y grupos de adicionales (SPEC §2.6, §9.5). */

const MAX_PRICE = 9_999_999_999.99;

/** Precio de entrada: número con hasta 2 decimales. En las respuestas viaja como string decimal. */
export const priceSchema = z
  .number({ error: 'Escribí un precio.' })
  .min(0, 'No puede ser negativo.')
  .max(MAX_PRICE, 'Es demasiado alto.')
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Como máximo 2 decimales.');

const name = (max: number) =>
  z.string().trim().min(1, 'Escribí un nombre.').max(max, `Como máximo ${max} caracteres.`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Como máximo ${max} caracteres.`)
    .nullish()
    // Vacío = null; ausente sigue ausente (un PATCH no debe borrar lo que no manda).
    .transform((v) => (v === undefined ? undefined : v || null));

export const idsSchema = z.object({ ids: z.array(z.uuid()).min(1) });
export type IdsInput = z.infer<typeof idsSchema>;

/** Sin `branchId` cambia la disponibilidad global; con `branchId`, solo la de esa sucursal. */
export const availabilitySchema = z.object({
  isAvailable: z.boolean(),
  branchId: z.uuid().optional(),
});
export type AvailabilityInput = z.infer<typeof availabilitySchema>;

// ── Categorías ───────────────────────────────────────────────────────────

// Los esquemas de alta llevan defaults; los de edición (PATCH) no, para no pisar lo que no se manda.
const categoryFields = z.object({
  name: name(80),
  description: optionalText(500),
  isActive: z.boolean(),
});
export const categoryInputSchema = categoryFields.extend({ isActive: z.boolean().default(true) });
export type CategoryInput = z.input<typeof categoryInputSchema>;
export const categoryUpdateSchema = categoryFields.partial();
export type CategoryUpdate = z.input<typeof categoryUpdateSchema>;

export interface Category {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

// ── Variantes ────────────────────────────────────────────────────────────

const variantFields = z.object({
  name: name(60),
  price: priceSchema,
  isDefault: z.boolean(),
});
export const variantInputSchema = variantFields.extend({
  id: z.uuid().optional(),
  isDefault: z.boolean().default(false),
});
export type VariantInput = z.input<typeof variantInputSchema>;
export const variantUpdateSchema = variantFields.partial();
export type VariantUpdate = z.input<typeof variantUpdateSchema>;

export interface Variant {
  id: string;
  name: string;
  price: string;
  isDefault: boolean;
  sortOrder: number;
}

// ── Productos ────────────────────────────────────────────────────────────

function checkVariants(
  variants: { isDefault?: boolean; name: string }[] | undefined,
  ctx: z.RefinementCtx,
): void {
  if (!variants || variants.length === 0) return;
  const defaults = variants.filter((v) => v.isDefault).length;
  if (defaults !== 1) {
    ctx.addIssue({
      code: 'custom',
      path: ['variants'],
      message: 'Elegí una variante por defecto.',
    });
  }
  const names = variants.map((v) => v.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) {
    ctx.addIssue({ code: 'custom', path: ['variants'], message: 'Hay variantes repetidas.' });
  }
}

const productFields = z.object({
  categoryId: z.uuid('Elegí una categoría.'),
  name: name(120),
  description: optionalText(500),
  basePrice: priceSchema,
  imageUrl: z.url().nullish(),
  prepTimeMinutes: z
    .number({ error: 'Escribí los minutos.' })
    .int('Tiene que ser un número entero.')
    .min(0, 'No puede ser negativo.')
    .max(240, 'Como máximo 240 minutos.'),
  isAvailable: z.boolean(),
  variants: z.array(variantInputSchema).max(20),
  modifierGroupIds: z.array(z.uuid()).max(20),
});

export const productInputSchema = productFields
  .extend({
    isAvailable: z.boolean().default(true),
    variants: z.array(variantInputSchema).max(20).default([]),
    modifierGroupIds: z.array(z.uuid()).max(20).default([]),
  })
  .superRefine((v, ctx) => checkVariants(v.variants, ctx));
export type ProductInput = z.input<typeof productInputSchema>;
export type ProductInputParsed = z.output<typeof productInputSchema>;

export const productUpdateSchema = productFields
  .partial()
  .superRefine((v, ctx) => checkVariants(v.variants, ctx));
export type ProductUpdate = z.input<typeof productUpdateSchema>;
export type ProductUpdateParsed = z.output<typeof productUpdateSchema>;

export const productQuerySchema = z.object({
  categoryId: z.uuid().optional(),
  q: z.string().trim().max(80).optional(),
  available: z.enum(['true', 'false']).optional(),
  /** Con sucursal, `isAvailable` refleja la disponibilidad efectiva en ella. */
  branchId: z.uuid().optional(),
});
export type ProductQuery = z.infer<typeof productQuerySchema>;

export interface ProductSummary {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  basePrice: string;
  imageUrl: string | null;
  prepTimeMinutes: number;
  sortOrder: number;
  isAvailable: boolean;
  variantCount: number;
  /** Precio más bajo entre base y variantes, para "desde $". */
  fromPrice: string;
  modifierGroups: { id: string; name: string }[];
}

export interface Product extends Omit<
  ProductSummary,
  'variantCount' | 'fromPrice' | 'modifierGroups'
> {
  variants: Variant[];
  modifierGroupIds: string[];
}

// ── Grupos de adicionales ────────────────────────────────────────────────

const optionFields = z.object({
  name: name(80),
  priceDelta: priceSchema,
  isAvailable: z.boolean(),
});
export const modifierOptionInputSchema = optionFields.extend({
  id: z.uuid().optional(),
  priceDelta: priceSchema.default(0),
  isAvailable: z.boolean().default(true),
});
export type ModifierOptionInput = z.input<typeof modifierOptionInputSchema>;
export const modifierOptionUpdateSchema = optionFields.partial();
export type ModifierOptionUpdate = z.input<typeof modifierOptionUpdateSchema>;

const selectCount = z
  .number({ error: 'Escribí un número.' })
  .int('Tiene que ser un número entero.')
  .min(0, 'No puede ser negativo.')
  .max(20, 'Como máximo 20.');

const groupFields = z.object({
  name: name(80),
  minSelect: selectCount,
  maxSelect: selectCount.min(1, 'Al menos 1.'),
  options: z.array(modifierOptionInputSchema).min(1, 'Agregá al menos una opción.').max(40),
});

function checkMinMax(
  v: { minSelect?: number; maxSelect?: number; options?: unknown[] },
  ctx: z.RefinementCtx,
): void {
  if (v.minSelect !== undefined && v.maxSelect !== undefined && v.maxSelect < v.minSelect) {
    ctx.addIssue({
      code: 'custom',
      path: ['maxSelect'],
      message: 'No puede ser menor que el mínimo.',
    });
  }
  if (v.options && v.minSelect !== undefined && v.minSelect > v.options.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['minSelect'],
      message: 'Hay menos opciones que el mínimo.',
    });
  }
}

export const modifierGroupInputSchema = groupFields.superRefine(checkMinMax);
export type ModifierGroupInput = z.input<typeof modifierGroupInputSchema>;
export const modifierGroupUpdateSchema = groupFields.partial().superRefine(checkMinMax);
export type ModifierGroupUpdate = z.input<typeof modifierGroupUpdateSchema>;

export interface ModifierOption {
  id: string;
  name: string;
  priceDelta: string;
  isAvailable: boolean;
  sortOrder: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: ModifierOption[];
  products: { id: string; name: string }[];
}

/** Texto de la regla tal como lo ve el cliente: "Obligatorio, elegí 1". */
export function modifierRuleLabel(minSelect: number, maxSelect: number): string {
  const req = minSelect > 0 ? 'Obligatorio' : 'Opcional';
  if (maxSelect === 1) return `${req}, elegí 1`;
  if (minSelect > 0 && minSelect === maxSelect) return `${req}, elegí ${maxSelect}`;
  return `${req}, hasta ${maxSelect}`;
}

// ── Restaurante ──────────────────────────────────────────────────────────

export const restaurantUpdateSchema = z.object({
  hideUnavailableProducts: z.boolean().optional(),
  autoConfirmQrOrders: z.boolean().optional(),
});
export type RestaurantUpdate = z.infer<typeof restaurantUpdateSchema>;

export interface RestaurantSettings {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  currency: string;
  timezone: string;
  hideUnavailableProducts: boolean;
  autoConfirmQrOrders: boolean;
}

// ── Subida de imágenes (R2) ──────────────────────────────────────────────

export const UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

export const presignSchema = z.object({
  contentType: z.enum(UPLOAD_CONTENT_TYPES, { error: 'Usá una imagen JPG, PNG o WebP.' }),
  size: z.number().int().positive().max(UPLOAD_MAX_BYTES, 'La imagen pesa más de 5 MB.'),
  kind: z.enum(['product', 'logo']),
  entityId: z.uuid(),
});
export type PresignInput = z.infer<typeof presignSchema>;

export interface PresignResult {
  uploadUrl: string;
  publicUrl: string;
  key: string;
}

export const deleteUploadSchema = z.object({ key: z.string().min(1).max(300) });
export type DeleteUploadInput = z.infer<typeof deleteUploadSchema>;

// ── Carta pública ────────────────────────────────────────────────────────

export interface MenuOption {
  id: string;
  name: string;
  priceDelta: string;
  isAvailable: boolean;
}

export interface MenuGroup {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: MenuOption[];
}

export interface MenuProduct {
  id: string;
  name: string;
  description: string | null;
  basePrice: string;
  imageUrl: string | null;
  prepTimeMinutes: number;
  isAvailable: boolean;
  variants: { id: string; name: string; price: string; isDefault: boolean }[];
  modifierGroups: MenuGroup[];
}

export interface MenuCategory {
  id: string;
  name: string;
  description: string | null;
  products: MenuProduct[];
}

export interface PublicMenu {
  restaurant: { name: string; slug: string; logoUrl: string | null; currency: string };
  branch: {
    id: string;
    name: string;
    slug: string;
    address: string | null;
    isOpen: boolean;
    nextOpening: NextOpening | null;
    acceptsTakeaway: boolean;
  };
  categories: MenuCategory[];
}

export interface QrResolution {
  restaurantSlug: string;
  branchSlug: string;
  table: { id: string; label: string };
}
