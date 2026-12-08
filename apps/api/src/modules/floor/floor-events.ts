import { type FloorEventPayload } from '@gastro/shared';

/**
 * Evento de dominio interno del salón (EventEmitter2). Lo emiten FloorService, TableSessionsService
 * y OrdersService después de confirmar la transacción; RealtimeService lo reenvía a la room del
 * personal.
 */
export const FLOOR_DOMAIN_EVENT = 'floor.changed';

export type FloorDomainEvent = FloorEventPayload;
