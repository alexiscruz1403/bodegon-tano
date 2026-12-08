import { z } from 'zod';
import { TableShape, type TableStatus, paymentMethodSchema, tableShapeSchema } from './enums';
import { type OrderSummary } from './orders';

/** Salones, mesas, plano y sesiones de mesa (SPEC §2.5, §6.4, §9.4). */

const labelSchema = z
  .string()
  .trim()
  .min(1, 'Escribí un número o nombre.')
  .max(20, 'Como máximo 20 caracteres.');

const capacitySchema = z
  .number({ error: 'Escribí la capacidad.' })
  .int('Tiene que ser un número entero.')
  .min(1, 'Al menos 1.')
  .max(40, 'Como máximo 40.');

export const tableInputSchema = z.object({ label: labelSchema, capacity: capacitySchema });
export type TableInput = z.infer<typeof tableInputSchema>;
export const tableUpdateSchema = tableInputSchema.partial();
export type TableUpdate = z.infer<typeof tableUpdateSchema>;

export const qrFormatSchema = z.object({ format: z.enum(['svg', 'png']).default('svg') });

/* ---------- Plano ---------- */

/** Grilla del editor: las mesas se ubican en múltiplos de 10 px. */
export const FLOOR_GRID = 10;
/** Puntos del fondo del plano. */
export const FLOOR_DOT_GRID = 20;
export const TABLE_MIN_SIZE = 50;
export const TABLE_MAX_SIZE = 400;
export const TABLE_ROTATIONS = [0, 45, 90] as const;
export type TableRotation = (typeof TABLE_ROTATIONS)[number];

/** Tamaño y capacidad con los que nace una mesa nueva según su forma. */
export const TABLE_DEFAULTS: Record<
  TableShape,
  { width: number; height: number; capacity: number }
> = {
  ROUND: { width: 70, height: 70, capacity: 2 },
  SQUARE: { width: 80, height: 80, capacity: 4 },
  RECTANGLE: { width: 140, height: 80, capacity: 6 },
};

/** Redonda y cuadrada mantienen proporción 1:1. */
export function keepsAspect(shape: TableShape): boolean {
  return shape !== TableShape.RECTANGLE;
}

export const AREA_DEFAULT_SIZE = { width: 1200, height: 800 };

export const areaInputSchema = z.object({
  name: z.string().trim().min(1, 'Escribí un nombre.').max(80, 'Como máximo 80 caracteres.'),
  isActive: z.boolean().optional(),
});
export type AreaInput = z.infer<typeof areaInputSchema>;
export const areaUpdateSchema = areaInputSchema.partial();
export type AreaUpdate = z.infer<typeof areaUpdateSchema>;

const sizeSchema = z.number().int().min(TABLE_MIN_SIZE).max(TABLE_MAX_SIZE);
const coordSchema = z.number().int().min(0).max(4000);

export const layoutTableSchema = z.object({
  /** Sin id = mesa nueva. */
  id: z.uuid().optional(),
  label: labelSchema,
  capacity: capacitySchema,
  shape: tableShapeSchema,
  posX: coordSchema,
  posY: coordSchema,
  width: sizeSchema,
  height: sizeSchema,
  rotation: z.union([z.literal(0), z.literal(45), z.literal(90)]),
  /** Para mover la mesa a otro salón desde el editor. */
  areaId: z.uuid().optional(),
});
export type LayoutTable = z.infer<typeof layoutTableSchema>;

/** Guarda el plano entero: las mesas del salón que no vienen se desactivan. */
export const layoutInputSchema = z
  .object({ tables: z.array(layoutTableSchema).max(200) })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.tables.forEach((t, i) => {
      const key = t.label.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['tables', i, 'label'],
          message: `La mesa ${t.label} está repetida.`,
        });
      }
      seen.add(key);
    });
  });
export type LayoutInput = z.infer<typeof layoutInputSchema>;

/* ---------- Operación del salón ---------- */

export const tableStatusInputSchema = z.object({
  status: z.enum(['AVAILABLE', 'RESERVED']),
});
export type TableStatusInput = z.infer<typeof tableStatusInputSchema>;

export const tableWaiterInputSchema = z.object({ waiterId: z.uuid().nullable() });
export type TableWaiterInput = z.infer<typeof tableWaiterInputSchema>;

export const openSessionSchema = z.object({
  guests: z
    .number({ error: 'Indicá cuántas personas.' })
    .int()
    .min(1, 'Al menos 1 persona.')
    .max(40, 'Como máximo 40.'),
  waiterId: z.uuid().nullish(),
});
export type OpenSessionInput = z.infer<typeof openSessionSchema>;

export const transferInputSchema = z.object({
  targetTableId: z.uuid(),
  /** Sin pedidos = se mueve la mesa entera. */
  orderIds: z.array(z.uuid()).min(1).max(50).optional(),
});
export type TransferInput = z.infer<typeof transferInputSchema>;

/** Cerrar mesa; con `paymentMethod` cobra en el acto lo que falte (solo caja/admin). */
// Sin body (cierre simple) llega `undefined`: se trata como objeto vacío.
export const closeSessionSchema = z.preprocess(
  (v) => v ?? {},
  z.object({ paymentMethod: paymentMethodSchema.optional() }),
);
export type CloseSessionInput = z.infer<typeof closeSessionSchema>;

/* ---------- Vistas ---------- */

export interface StaffRef {
  id: string;
  fullName: string;
}

export interface TableSessionSummary {
  id: string;
  guests: number | null;
  openedAt: string;
  waiter: StaffRef | null;
  /** Pedidos por confirmar (punto ámbar). */
  pendingCount: number;
  /** Pedidos listos para llevar a la mesa (punto verde). */
  readyCount: number;
}

export interface DiningTable {
  id: string;
  areaId: string;
  label: string;
  capacity: number;
  shape: TableShape;
  status: TableStatus;
  qrToken: string;
  posX: number;
  posY: number;
  width: number;
  height: number;
  rotation: number;
  assignedWaiter: StaffRef | null;
  session: TableSessionSummary | null;
}

export interface DiningArea {
  id: string;
  name: string;
  sortOrder: number;
  width: number;
  height: number;
  isActive: boolean;
  tables: DiningTable[];
}

export interface TableSessionDetail {
  id: string;
  table: { id: string; label: string; areaId: string };
  guests: number | null;
  waiter: StaffRef | null;
  openedAt: string;
  orders: OrderSummary[];
  /** Suma de los pedidos no cancelados. */
  total: string;
  /** Parte del total que falta cobrar. */
  unpaidTotal: string;
}

/** Ruta pública que abre la carta asociada a una mesa. */
export function tableMenuPath(qrToken: string): string {
  return `/m/${qrToken}`;
}

/** Ubica un valor en la grilla del editor. */
export function snapToGrid(value: number, grid = FLOOR_GRID): number {
  return Math.round(value / grid) * grid;
}
