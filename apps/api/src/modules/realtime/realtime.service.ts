import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  type OrderEventPayload,
  OrderStatus,
  PICKUP_PREPARING_STATUSES,
  RealtimeEvent,
  rooms,
  type TrackingEventPayload,
} from '@gastro/shared';
import { FLOOR_DOMAIN_EVENT, type FloorDomainEvent } from '../floor/floor-events';
import { ORDER_DOMAIN_EVENT, type OrderDomainEvent } from '../orders/order-events';
import { PickupBoardService } from '../orders/pickup-board.service';
import { RealtimeGateway } from './realtime.gateway';

const KITCHEN_STATUSES: readonly OrderStatus[] = [OrderStatus.CONFIRMED, OrderStatus.PREPARING];
const BOARD_STATUSES: readonly OrderStatus[] = [...PICKUP_PREPARING_STATUSES, OrderStatus.READY];

const touches = (e: OrderDomainEvent, set: readonly OrderStatus[]) =>
  set.includes(e.to) || (e.from !== null && set.includes(e.from));

/** Reenvía los eventos de dominio de pedidos y del salón a las rooms que corresponden (SPEC §10). */
@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);

  constructor(
    private readonly gateway: RealtimeGateway,
    private readonly board: PickupBoardService,
  ) {}

  @OnEvent(ORDER_DOMAIN_EVENT)
  async onOrderEvent(e: OrderDomainEvent): Promise<void> {
    const server = this.gateway.server;
    if (!server) return;
    try {
      const { trackingToken, ...rest } = e;
      const staffPayload: OrderEventPayload = rest;
      server.to(rooms.staff(e.branchId)).emit(e.event, staffPayload);
      if (touches(e, KITCHEN_STATUSES)) {
        server.to(rooms.kitchen(e.branchId)).emit(e.event, staffPayload);
      }
      if (e.from !== e.to && e.from !== null) {
        const tracking: TrackingEventPayload = {
          event: RealtimeEvent.ORDER_STATUS_CHANGED,
          orderNumber: e.orderNumber,
          from: e.from,
          to: e.to,
          at: e.at,
        };
        server.to(rooms.order(trackingToken)).emit(RealtimeEvent.ORDER_STATUS_CHANGED, tracking);
      }
      const pickupRoom = rooms.pickup(e.branchId);
      if (e.from !== e.to && touches(e, BOARD_STATUSES) && this.hasListeners(pickupRoom)) {
        const board = await this.board.byBranchId(e.branchId);
        server.to(pickupRoom).emit(RealtimeEvent.PICKUP_BOARD_UPDATED, board);
      }
    } catch (err) {
      this.logger.error({ err, orderId: e.orderId }, 'No se pudo emitir el evento en tiempo real');
    }
  }

  /** Los cambios del salón solo le interesan al personal del salón y la caja. */
  @OnEvent(FLOOR_DOMAIN_EVENT)
  onFloorEvent(e: FloorDomainEvent): void {
    this.gateway.server?.to(rooms.staff(e.branchId)).emit(e.event, e);
  }

  private hasListeners(room: string): boolean {
    return (this.gateway.server.adapter.rooms.get(room)?.size ?? 0) > 0;
  }
}
