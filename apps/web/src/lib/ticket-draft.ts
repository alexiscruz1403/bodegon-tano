import { type OrderType } from '@gastro/shared';
import { type DraftLine } from '@/components/orders/draft-lines';

/**
 * Pedido del personal a medio cargar. Se guarda en el dispositivo para que un corte de conexión o
 * una recarga no lo pierdan.
 */
export interface TicketDraft {
  type: OrderType;
  tableId: string;
  customerName: string;
  notes: string;
  lines: DraftLine[];
}

const PREFIX = 'gastro-ticket:';
/** De un turno a otro ya no sirve. */
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export const ticketKey = (userId: string, branchId: string, tableId?: string) =>
  `${PREFIX}${userId}:${branchId}:${tableId ?? 'mostrador'}`;

export function loadTicket(key: string): TicketDraft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as
      (TicketDraft & { savedAt: number }) | null;
    if (saved && Date.now() - saved.savedAt < MAX_AGE_MS && Array.isArray(saved.lines)) {
      return saved;
    }
    localStorage.removeItem(key);
  } catch {
    // Sin almacenamiento o ilegible: ticket vacío.
  }
  return null;
}

/** null lo borra. */
export function saveTicket(key: string, draft: TicketDraft | null): void {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify({ ...draft, savedAt: Date.now() }));
    else localStorage.removeItem(key);
  } catch {
    // El ticket sigue en pantalla aunque no se pueda guardar.
  }
}
