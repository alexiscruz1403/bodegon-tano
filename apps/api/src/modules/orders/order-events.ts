import { type OrderEventPayload } from '@gastro/shared';

/**
 * Evento de dominio interno (EventEmitter2): lo emite OrdersService después de confirmar la
 * transacción y lo reenvía RealtimeService por socket. Así el dominio no depende de Socket.IO.
 */
export const ORDER_DOMAIN_EVENT = 'orders.changed';

export interface OrderDomainEvent extends OrderEventPayload {
  /** Para la room del cliente (`order:{trackingToken}`); nunca viaja a las rooms del personal. */
  trackingToken: string;
}
