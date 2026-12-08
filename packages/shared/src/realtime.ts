import { z } from 'zod';
import { type OrderStatus } from './enums';

/**
 * Tiempo real (SPEC §10): namespace, rooms y eventos de Socket.IO compartidos por la API y el front.
 * El socket solo avisa; el estado se vuelve a pedir por REST (TanStack Query).
 */

export const REALTIME_NAMESPACE = '/realtime';
export const REALTIME_PATH = '/socket.io';

export const RealtimeEvent = {
  ORDER_CREATED: 'order.created',
  ORDER_UPDATED: 'order.updated',
  ORDER_STATUS_CHANGED: 'order.status_changed',
  ORDER_CANCELLED: 'order.cancelled',
  PICKUP_BOARD_UPDATED: 'pickup.board_updated',
  TABLE_UPDATED: 'table.updated',
  TABLE_SESSION_OPENED: 'table.session_opened',
  TABLE_SESSION_CLOSED: 'table.session_closed',
  ORDER_TRANSFERRED: 'order.transferred',
} as const;
export type RealtimeEvent = (typeof RealtimeEvent)[keyof typeof RealtimeEvent];

/** Eventos de pedido que viajan a cocina y al personal. */
export const ORDER_EVENTS = [
  RealtimeEvent.ORDER_CREATED,
  RealtimeEvent.ORDER_UPDATED,
  RealtimeEvent.ORDER_STATUS_CHANGED,
  RealtimeEvent.ORDER_CANCELLED,
] as const;
export type OrderEvent = (typeof ORDER_EVENTS)[number];

/** Eventos del salón: solo viajan a la room del personal. */
export const FLOOR_EVENTS = [
  RealtimeEvent.TABLE_UPDATED,
  RealtimeEvent.TABLE_SESSION_OPENED,
  RealtimeEvent.TABLE_SESSION_CLOSED,
  RealtimeEvent.ORDER_TRANSFERRED,
] as const;
export type FloorEvent = (typeof FLOOR_EVENTS)[number];

/** Mensaje del cliente para unirse a una room pública. */
export const JOIN_MESSAGE = 'join';

export const rooms = {
  kitchen: (branchId: string) => `branch:${branchId}:kitchen`,
  staff: (branchId: string) => `branch:${branchId}:staff`,
  pickup: (branchId: string) => `branch:${branchId}:pickup`,
  order: (trackingToken: string) => `order:${trackingToken}`,
};

/** Payload de los eventos de pedido para el personal. `from` es null en el alta. */
export interface OrderEventPayload {
  event: OrderEvent;
  orderId: string;
  branchId: string;
  orderNumber: number;
  from: OrderStatus | null;
  to: OrderStatus;
  at: string;
}

/** Payload de los eventos del salón: qué mesas cambiaron (el plano se vuelve a pedir por REST). */
export interface FloorEventPayload {
  event: FloorEvent;
  branchId: string;
  tableIds: string[];
  sessionId?: string;
  orderIds?: string[];
  at: string;
}

/** Lo que recibe el cliente en `order:{trackingToken}`: sin ids internos. */
export interface TrackingEventPayload {
  event: typeof RealtimeEvent.ORDER_STATUS_CHANGED;
  orderNumber: number;
  from: OrderStatus | null;
  to: OrderStatus;
  at: string;
}

/** Pantalla de retiro: solo números, nunca datos del cliente (RNF-06). */
export interface PickupBoard {
  preparing: number[];
  ready: number[];
}

export interface PickupBoardScreen extends PickupBoard {
  restaurant: { name: string };
  branch: { id: string; name: string };
}

/** Rooms públicas a las que puede unirse cualquiera (las del personal se asignan en el handshake). */
export const joinRoomSchema = z.discriminatedUnion('room', [
  z.object({ room: z.literal('pickup'), branchId: z.uuid() }),
  z.object({ room: z.literal('order'), trackingToken: z.uuid() }),
]);
export type JoinRoom = z.infer<typeof joinRoomSchema>;

export type JoinAck = { ok: true } | { ok: false; error: string };
