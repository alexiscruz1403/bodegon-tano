import { type OpeningHourView, crossesMidnight, timeToMinutes } from '@gastro/shared';
import { roll } from './random';

/**
 * Cuánto tarda cada paso de la simulación. Todo sale del id del pedido o de la sesión, así que se
 * vuelve a calcular en cada ciclo sin guardar nada. Los tiempos están en milisegundos.
 */

export const MINUTE = 60_000;

/** Ningún pedido sale antes ni después de esto, contado desde que se confirma. */
export const MIN_KITCHEN_MINUTES = 3;
export const MAX_KITCHEN_MINUTES = 38;
/** Desde que faltan estos minutos para cerrar no se sientan mesas ni entran pedidos simulados. */
export const LAST_TABLE_MINUTES = 60;
export const LAST_ORDER_MINUTES = 45;
export const LAST_ADD_ON_MINUTES = 30;
/** Pasado este margen desde el cierre se termina, cobra, entrega y libera todo lo que quede. */
export const WRAP_UP_MINUTES = 20;
export const MAX_ADD_ONS = 2;

const LATE_SHARE = 0.3;
const REJECT_SHARE = 0.08;
/** Tope de cancelados sobre los pedidos del día. */
export const MAX_REJECTED_SHARE = 0.2;

const span = (id: string, step: string, min: number, max: number): number =>
  (min + roll(id, step) * (max - min)) * MINUTE;

export const confirmDelay = (orderId: string) => span(orderId, 'confirm', 0.5, 3);
export const wantsReject = (orderId: string) => roll(orderId, 'reject') < REJECT_SHARE;
export const cookStartDelay = (orderId: string) => span(orderId, 'start', 0.5, 4);
export const deliverDelay = (orderId: string) => span(orderId, 'deliver', 0.5, 3);
export const pickupDelay = (orderId: string) => span(orderId, 'pickup', 2, 12);
export const firstOrderDelay = (sessionId: string) => span(sessionId, 'first-order', 2, 6);
export const eatingTime = (sessionId: string) => span(sessionId, 'eat', 20, 45);
export const leaveDelay = (sessionId: string) => span(sessionId, 'leave', 1, 4);

/** Si la mesa pide algo más después de su entrega número `delivered`, y cuánto tarda en pedirlo. */
export function addOnDelay(sessionId: string, delivered: number): number | null {
  if (delivered < 1 || delivered > MAX_ADD_ONS) return null;
  if (roll(sessionId, `add-on-${delivered}`) >= 0.35) return null;
  return span(sessionId, `add-on-delay-${delivered}`, 8, 18);
}

/** Total en cocina desde la confirmación: la mayoría a tiempo y una parte demorada. */
export function kitchenTime(orderId: string, estimatedMinutes: number): number {
  const late = roll(orderId, 'late') < LATE_SHARE;
  const pace = roll(orderId, 'pace');
  const factor = late ? 1.1 + pace * 0.5 : 0.65 + pace * 0.33;
  const minutes = estimatedMinutes * factor;
  return Math.min(MAX_KITCHEN_MINUTES, Math.max(MIN_KITCHEN_MINUTES, minutes)) * MINUTE;
}

/**
 * Qué parte de la cocción lleva cada ítem (0 a 1): el más lento termina con el pedido y los demás,
 * según su tiempo de preparación, un poco antes.
 */
export function itemProgress(prepMinutes: number, slowestMinutes: number): number {
  return slowestMinutes <= 0 ? 1 : Math.min(1, 0.4 + 0.6 * (prepMinutes / slowestMinutes));
}

/** Cuánta gente hay a esa hora, de 0 a 1: picos al almuerzo y a la cena. */
export function demand(minutes: number): number {
  const peak = (at: number, width: number) => Math.exp(-(((minutes - at) / width) ** 2));
  return Math.min(1, 0.3 + 0.65 * peak(13 * 60 + 15, 75) + 0.7 * peak(21 * 60 + 15, 85));
}

/** A esta hora se come liviano: antes del almuerzo y a la merienda. */
export const isLightHour = (minutes: number): boolean =>
  minutes < 11 * 60 + 30 || (minutes >= 15 * 60 + 30 && minutes < 19 * 60);

export interface ShiftClock {
  /** Minutos que faltan para cerrar, o null si está cerrada. */
  toClose: number | null;
  /** Minutos desde el último cierre de hoy, o null si todavía no cerró o ya volvió a abrir. */
  sinceClose: number | null;
}

/** Dónde está `minutes` (desde la medianoche local) respecto de las franjas de hoy. */
export function shiftClock(
  hours: readonly OpeningHourView[],
  dayOfWeek: number,
  minutes: number,
): ShiftClock {
  let toClose: number | null = null;
  let sinceClose: number | null = null;
  // Sin horarios, o en una franja que sigue mañana, el límite es la medianoche: ahí se reinicia.
  const slots =
    hours.length === 0
      ? [{ opens: 0, closes: 24 * 60 - 30 }]
      : hours
          .filter((h) => h.dayOfWeek === dayOfWeek)
          .map((h) => ({
            opens: timeToMinutes(h.opensAt),
            closes: crossesMidnight(h) ? 24 * 60 - 30 : timeToMinutes(h.closesAt),
          }));
  for (const { opens, closes } of slots) {
    if (minutes >= opens && minutes < closes) toClose = Math.max(toClose ?? 0, closes - minutes);
    if (minutes >= closes) sinceClose = Math.min(sinceClose ?? Infinity, minutes - closes);
  }
  return toClose === null ? { toClose, sinceClose } : { toClose, sinceClose: null };
}
