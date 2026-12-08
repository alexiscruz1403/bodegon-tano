import {
  areaInputSchema,
  closeSessionSchema,
  areaUpdateSchema,
  layoutInputSchema,
  openSessionSchema,
  qrFormatSchema,
  tableInputSchema,
  tableStatusInputSchema,
  tableUpdateSchema,
  tableWaiterInputSchema,
  transferInputSchema,
} from '@gastro/shared';
import { createZodDto } from 'nestjs-zod';

export class AreaDto extends createZodDto(areaInputSchema) {}
export class AreaUpdateDto extends createZodDto(areaUpdateSchema) {}
export class LayoutDto extends createZodDto(layoutInputSchema) {}
export class TableDto extends createZodDto(tableInputSchema) {}
export class TableUpdateDto extends createZodDto(tableUpdateSchema) {}
export class TableStatusDto extends createZodDto(tableStatusInputSchema) {}
export class TableWaiterDto extends createZodDto(tableWaiterInputSchema) {}
export class OpenSessionDto extends createZodDto(openSessionSchema) {}
export class TransferDto extends createZodDto(transferInputSchema) {}
export class QrFormatDto extends createZodDto(qrFormatSchema) {}
export class CloseSessionDto extends createZodDto(closeSessionSchema) {}
