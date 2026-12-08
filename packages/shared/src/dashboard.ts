import { z } from 'zod';
import { type OrderStatus } from './enums';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Día a resumir (`YYYY-MM-DD`, fecha de negocio). Sin fecha: hoy en la zona del restaurante. */
export const dashboardQuerySchema = z.object({
  date: z.string().regex(DATE_RE, 'Fecha inválida.').optional(),
});
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

export interface DashboardTopProduct {
  productName: string;
  quantity: number;
  /** Monto vendido, decimal con 2 cifras. */
  revenue: string;
}

/** Mini dashboard del admin (etapa 6): un día de una sucursal. */
export interface DashboardSummary {
  date: string;
  /** Pedidos del día sin contar los cancelados. */
  ordersCount: number;
  cancelledCount: number;
  byStatus: Record<OrderStatus, number>;
  /** Suma de totales de pedidos no cancelados. */
  revenue: string;
  /** Ticket promedio de pedidos no cancelados; null si no hubo. */
  avgTicket: string | null;
  /** Los 5 más vendidos por cantidad. */
  topProducts: DashboardTopProduct[];
  /** Promedio de minutos entre "preparando" y "listo"; null si ningún pedido llegó a listo. */
  avgPrepMinutes: number | null;
  /** Pedidos no cancelados por hora local (0-23). */
  byHour: number[];
}
