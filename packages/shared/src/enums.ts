import { z } from 'zod';

/** Enums del dominio. Espejan los enums de PostgreSQL (SPEC §7.1). */

export const Role = {
  ADMIN: 'ADMIN',
  WAITER: 'WAITER',
  CASHIER: 'CASHIER',
  COOK: 'COOK',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const ROLES = Object.values(Role) as [Role, ...Role[]];
export const roleSchema = z.enum(ROLES);

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Administración',
  WAITER: 'Mozo',
  CASHIER: 'Caja',
  COOK: 'Cocina',
};

export const TableStatus = {
  AVAILABLE: 'AVAILABLE',
  OCCUPIED: 'OCCUPIED',
  RESERVED: 'RESERVED',
} as const;
export type TableStatus = (typeof TableStatus)[keyof typeof TableStatus];
export const TABLE_STATUSES = Object.values(TableStatus) as [TableStatus, ...TableStatus[]];
export const tableStatusSchema = z.enum(TABLE_STATUSES);

export const TableShape = {
  SQUARE: 'SQUARE',
  ROUND: 'ROUND',
  RECTANGLE: 'RECTANGLE',
} as const;
export type TableShape = (typeof TableShape)[keyof typeof TableShape];
export const TABLE_SHAPES = Object.values(TableShape) as [TableShape, ...TableShape[]];
export const tableShapeSchema = z.enum(TABLE_SHAPES);

export const OrderType = {
  DINE_IN: 'DINE_IN',
  TAKEAWAY: 'TAKEAWAY',
} as const;
export type OrderType = (typeof OrderType)[keyof typeof OrderType];

export const OrderSource = {
  QR: 'QR',
  ONLINE: 'ONLINE',
  STAFF: 'STAFF',
} as const;
export type OrderSource = (typeof OrderSource)[keyof typeof OrderSource];

export const OrderStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  PREPARING: 'PREPARING',
  READY: 'READY',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const ItemStatus = {
  PENDING: 'PENDING',
  PREPARING: 'PREPARING',
  READY: 'READY',
} as const;
export type ItemStatus = (typeof ItemStatus)[keyof typeof ItemStatus];

export const PaymentStatus = {
  UNPAID: 'UNPAID',
  PAID: 'PAID',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const PaymentMethod = {
  CASH: 'CASH',
  CARD: 'CARD',
  TRANSFER: 'TRANSFER',
  OTHER: 'OTHER',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const ITEM_STATUSES = Object.values(ItemStatus) as [ItemStatus, ...ItemStatus[]];
export const itemStatusSchema = z.enum(ITEM_STATUSES);
export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  PENDING: 'Pendiente',
  PREPARING: 'En preparación',
  READY: 'Listo',
};

export const PAYMENT_STATUSES = Object.values(PaymentStatus) as [PaymentStatus, ...PaymentStatus[]];
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  UNPAID: 'Sin cobrar',
  PAID: 'Cobrado',
};

export const PAYMENT_METHODS = Object.values(PaymentMethod) as [PaymentMethod, ...PaymentMethod[]];
export const paymentMethodSchema = z.enum(PAYMENT_METHODS, { error: 'Elegí cómo pagó.' });
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
  OTHER: 'Otro',
};
