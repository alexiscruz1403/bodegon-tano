import {
  itemStatusInputSchema,
  paymentInputSchema,
  cancelOrderSchema,
  kitchenStatusSchema,
  orderItemsUpdateSchema,
  orderListQuerySchema,
  orderStatusChangeSchema,
  pickupInputSchema,
  publicOrderInputSchema,
  staffOrderInputSchema,
} from '@gastro/shared';
import { createZodDto } from 'nestjs-zod';

export class PublicOrderDto extends createZodDto(publicOrderInputSchema) {}
export class StaffOrderDto extends createZodDto(staffOrderInputSchema) {}
export class OrderItemsDto extends createZodDto(orderItemsUpdateSchema) {}
export class OrderStatusDto extends createZodDto(orderStatusChangeSchema) {}
export class CancelOrderDto extends createZodDto(cancelOrderSchema) {}
export class OrderListQueryDto extends createZodDto(orderListQuerySchema) {}
export class PickupDto extends createZodDto(pickupInputSchema) {}
export class KitchenStatusDto extends createZodDto(kitchenStatusSchema) {}
export class ItemStatusDto extends createZodDto(itemStatusInputSchema) {}
export class PaymentDto extends createZodDto(paymentInputSchema) {}
