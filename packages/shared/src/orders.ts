import { z } from 'zod';
import {
  ItemStatus,
  OrderSource,
  OrderStatus,
  OrderType,
  type PaymentMethod,
  type PaymentStatus,
  paymentMethodSchema,
  paymentStatusSchema,
} from './enums';

/** Pedidos (SPEC §2.8, §6, §9.7, §9.9). */

export const MAX_ORDER_LINES = 50;
export const MAX_ITEM_QUANTITY = 50;

const ORDER_STATUSES = Object.values(OrderStatus) as [OrderStatus, ...OrderStatus[]];
const ORDER_TYPES = Object.values(OrderType) as [OrderType, ...OrderType[]];
const ORDER_SOURCES = Object.values(OrderSource) as [OrderSource, ...OrderSource[]];

export const orderStatusSchema = z.enum(ORDER_STATUSES);
export const orderTypeSchema = z.enum(ORDER_TYPES);
export const orderSourceSchema = z.enum(ORDER_SOURCES);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Como máximo ${max} caracteres.`)
    .nullish()
    .transform((v) => v || null);

export const customerNameSchema = z
  .string()
  .trim()
  .min(2, 'Escribí tu nombre.')
  .max(80, 'Como máximo 80 caracteres.');

export const customerPhoneSchema = z
  .string()
  .trim()
  .min(6, 'Escribí un teléfono válido.')
  .max(30, 'Como máximo 30 caracteres.')
  .regex(/^[+\d][\d\s()-]*$/, 'Escribí un teléfono válido.');

// ── Entrada ──────────────────────────────────────────────────────────────

/** Un ítem del pedido: solo ids y cantidades; el precio lo calcula el servidor (RF-ORD-08). */
export const orderItemInputSchema = z.object({
  productId: z.uuid(),
  variantId: z.uuid().nullish(),
  modifierOptionIds: z.array(z.uuid()).max(30).default([]),
  quantity: z.number().int().min(1).max(MAX_ITEM_QUANTITY),
  notes: optionalText(200),
});
export type OrderItemInput = z.input<typeof orderItemInputSchema>;
export type OrderItemInputParsed = z.output<typeof orderItemInputSchema>;

const itemsSchema = z
  .array(orderItemInputSchema)
  .min(1, 'El pedido no tiene productos.')
  .max(MAX_ORDER_LINES, 'Demasiados productos en un pedido.');

/** Pedido del cliente: desde la mesa (QR) o para retirar (online). */
export const publicOrderInputSchema = z
  .object({
    branchId: z.uuid(),
    type: orderTypeSchema,
    qrToken: z.string().trim().min(1).max(32).nullish(),
    customerName: customerNameSchema.nullish(),
    customerPhone: customerPhoneSchema.nullish(),
    notes: optionalText(200),
    items: itemsSchema,
  })
  .superRefine((v, ctx) => {
    if (v.type === OrderType.DINE_IN && !v.qrToken) {
      ctx.addIssue({ code: 'custom', path: ['qrToken'], message: 'Falta la mesa.' });
    }
    if (v.type === OrderType.TAKEAWAY) {
      if (!v.customerName) {
        ctx.addIssue({ code: 'custom', path: ['customerName'], message: 'Escribí tu nombre.' });
      }
      if (!v.customerPhone) {
        ctx.addIssue({
          code: 'custom',
          path: ['customerPhone'],
          message: 'Escribí un teléfono válido.',
        });
      }
    }
  });
export type PublicOrderInput = z.input<typeof publicOrderInputSchema>;
export type PublicOrderInputParsed = z.output<typeof publicOrderInputSchema>;

/** Pedido cargado por el personal (salón o mostrador). Nace confirmado. */
export const staffOrderInputSchema = z
  .object({
    type: orderTypeSchema,
    tableId: z.uuid().nullish(),
    customerName: customerNameSchema.nullish(),
    notes: optionalText(200),
    items: itemsSchema,
  })
  .superRefine((v, ctx) => {
    if (v.type === OrderType.DINE_IN && !v.tableId) {
      ctx.addIssue({ code: 'custom', path: ['tableId'], message: 'Elegí una mesa.' });
    }
    if (v.type === OrderType.TAKEAWAY && v.tableId) {
      ctx.addIssue({
        code: 'custom',
        path: ['tableId'],
        message: 'Un pedido para llevar no tiene mesa.',
      });
    }
  });
export type StaffOrderInput = z.input<typeof staffOrderInputSchema>;
export type StaffOrderInputParsed = z.output<typeof staffOrderInputSchema>;

export const orderItemsUpdateSchema = z.object({ items: itemsSchema });
export type OrderItemsUpdate = z.input<typeof orderItemsUpdateSchema>;

/**
 * Hace cuántos segundos pasó de verdad un cambio que se hizo sin conexión y se envía después. Es
 * relativo para no depender del reloj del dispositivo. Sin el campo, el cambio es de ahora.
 */
export const MAX_AGO_SECONDS = 86_400;
const agoSeconds = z.number().int().min(0).max(MAX_AGO_SECONDS).optional();

export const orderStatusChangeSchema = z.object({
  agoSeconds,
  status: orderStatusSchema,
  note: optionalText(200),
});
export type OrderStatusChange = z.input<typeof orderStatusChangeSchema>;

export const cancelOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Contá brevemente el motivo.')
    .max(200, 'Como máximo 200 caracteres.'),
});
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `status` admite una lista separada por comas (ej. `PENDING,CONFIRMED`). */
export const orderListQuerySchema = z.object({
  status: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').filter(Boolean) : undefined))
    .pipe(z.array(orderStatusSchema).optional()),
  type: orderTypeSchema.optional(),
  source: orderSourceSchema.optional(),
  q: z.string().trim().max(80).optional(),
  /** Rango de fechas de negocio (`YYYY-MM-DD`), ambos inclusive. */
  from: z.string().regex(DATE_RE).optional(),
  to: z.string().regex(DATE_RE).optional(),
  waiterId: z.uuid().optional(),
  tableId: z.uuid().optional(),
  paymentStatus: paymentStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type OrderListQuery = z.input<typeof orderListQuerySchema>;
export type OrderListQueryParsed = z.output<typeof orderListQuerySchema>;

/** Atajo de cocina: solo empezar o terminar (SPEC §9.8). */
export const kitchenStatusSchema = z.object({
  agoSeconds,
  status: z.enum([OrderStatus.PREPARING, OrderStatus.READY]),
});
export type KitchenStatusInput = z.infer<typeof kitchenStatusSchema>;

/** Estado por ítem en cocina (RF-KIT-04, E2). `PENDING` deshace un toque equivocado. */
export const itemStatusInputSchema = z.object({
  agoSeconds,
  status: z.enum([ItemStatus.PENDING, ItemStatus.PREPARING, ItemStatus.READY]),
});
export type ItemStatusInput = z.infer<typeof itemStatusInputSchema>;

/** Registro de cobro manual, sin pasarela (RF-ORD-10). */
export const paymentInputSchema = z.object({ agoSeconds, method: paymentMethodSchema });
export type PaymentInput = z.infer<typeof paymentInputSchema>;

const PICKUP_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/;

/** Entrega en mostrador: el cliente dicta número y código (RF-TRK-03). */
export const pickupInputSchema = z.object({
  orderNumber: z.coerce
    .number({ error: 'Escribí el número del pedido.' })
    .int('Escribí el número del pedido.')
    .min(1, 'Escribí el número del pedido.')
    .max(100_000, 'Escribí el número del pedido.'),
  pickupCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(PICKUP_CODE_RE, 'El código tiene 4 letras o números.')),
});
export type PickupInput = z.input<typeof pickupInputSchema>;
export type PickupInputParsed = z.output<typeof pickupInputSchema>;

// ── Respuestas ───────────────────────────────────────────────────────────

export interface OrderItemModifierView {
  id: string;
  modifierOptionId: string;
  name: string;
  priceDelta: string;
}

export interface OrderItemView {
  id: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  unitPrice: string;
  quantity: number;
  subtotal: string;
  notes: string | null;
  status: ItemStatus;
  modifiers: OrderItemModifierView[];
}

export interface OrderSummary {
  id: string;
  orderNumber: number;
  businessDate: string;
  pickupCode: string;
  type: OrderType;
  source: OrderSource;
  status: OrderStatus;
  table: { id: string; label: string } | null;
  customerName: string | null;
  waiter: { id: string; fullName: string } | null;
  total: string;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  paidAt: string | null;
  itemCount: number;
  createdAt: string;
}

export interface OrderHistoryEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  changedBy: { id: string; fullName: string } | null;
  createdAt: string;
}

export interface OrderTimestamps {
  createdAt: string;
  confirmedAt: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
}

export interface OrderDetail extends OrderSummary, OrderTimestamps {
  branchId: string;
  trackingToken: string;
  customerPhone: string | null;
  notes: string | null;
  subtotal: string;
  cancelReason: string | null;
  items: OrderItemView[];
  history: OrderHistoryEntry[];
}

/** Lo que ve el cliente en el seguimiento: sin teléfono ni datos del personal. */
export interface PublicOrder extends OrderTimestamps {
  orderNumber: number;
  pickupCode: string;
  type: OrderType;
  status: OrderStatus;
  table: { label: string } | null;
  customerName: string | null;
  notes: string | null;
  total: string;
  cancelReason: string | null;
  estimatedMinutes: number;
  items: Omit<OrderItemView, 'id' | 'productId' | 'variantId' | 'status'>[];
  restaurant: { name: string; slug: string };
  branch: { name: string; slug: string };
}

/** Tarjeta de la pantalla de cocina (RF-KIT-01..05). */
export interface KitchenOrder {
  id: string;
  orderNumber: number;
  type: OrderType;
  source: OrderSource;
  status: typeof OrderStatus.CONFIRMED | typeof OrderStatus.PREPARING;
  table: { label: string } | null;
  customerName: string | null;
  waiter: { fullName: string } | null;
  notes: string | null;
  confirmedAt: string;
  preparingAt: string | null;
  /** Segundos desde la confirmación, calculados en el servidor al responder. */
  elapsedSeconds: number;
  /** Máximo `prepTimeMinutes` de los productos del pedido. */
  estimatedMinutes: number;
  /** Se modificaron los ítems después de confirmarlo y la cocina todavía no empezó. */
  modified: boolean;
  items: {
    id: string;
    productName: string;
    variantName: string | null;
    quantity: number;
    notes: string | null;
    status: ItemStatus;
    modifiers: string[];
  }[];
}

export interface CreatedPublicOrder {
  orderNumber: number;
  pickupCode: string;
  trackingToken: string;
  status: OrderStatus;
  total: string;
}

/** `details` de un 409 al crear/modificar: qué líneas no se pudieron cotizar. */
export interface OrderItemIssue {
  index: number;
  productId: string;
  code: string;
}

// ── Etiquetas ────────────────────────────────────────────────────────────

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmado',
  PREPARING: 'En preparación',
  READY: 'Listo',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

export const ORDER_SOURCE_LABEL: Record<OrderSource, string> = {
  QR: 'QR de mesa',
  ONLINE: 'Online',
  STAFF: 'Personal',
};

export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  DINE_IN: 'En el salón',
  TAKEAWAY: 'Para retirar',
};

// ── Helpers ──────────────────────────────────────────────────────────────

/** Alfabeto sin caracteres ambiguos (sin I, L, O, 0, 1) para el código de retiro. */
export const PICKUP_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Código de retiro de 4 caracteres. `rand` devuelve enteros en [0, n). */
export function generatePickupCode(rand: (n: number) => number): string {
  let code = '';
  for (let i = 0; i < 4; i++) code += PICKUP_CODE_ALPHABET[rand(PICKUP_CODE_ALPHABET.length)];
  return code;
}

/** Fecha de negocio (`YYYY-MM-DD`) en la zona horaria del restaurante. */
export function businessDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Columna de timestamp que se setea al entrar a cada estado. */
export function statusTimestampField(
  status: OrderStatus,
): Exclude<keyof OrderTimestamps, 'createdAt'> | null {
  switch (status) {
    case 'CONFIRMED':
      return 'confirmedAt';
    case 'PREPARING':
      return 'preparingAt';
    case 'READY':
      return 'readyAt';
    case 'DELIVERED':
      return 'deliveredAt';
    case 'CANCELLED':
      return 'cancelledAt';
    default:
      return null;
  }
}

/** Estados "abiertos" que ve la caja. */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'PREPARING',
  'READY',
];

/** Tiempo estimado del pedido = el producto más lento (SPEC §6.1). */
export function estimatedPrepMinutes(prepTimes: readonly number[]): number {
  return Math.max(0, ...prepTimes);
}

/** Estados que se ven en la pantalla de retiro como "en preparación". */
export const PICKUP_PREPARING_STATUSES: readonly OrderStatus[] = ['CONFIRMED', 'PREPARING'];
