const ars = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

/** "$ 14.200" o "$ 1.500,50". Acepta el string decimal de la API, un número o centavos. */
export function formatMoney(amount: string | number): string {
  return ars.format(Number(amount));
}

export function formatCents(cents: number): string {
  return ars.format(cents / 100);
}

/** "1 producto" / "3 productos". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

const amount = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

/** Monto para un campo editable, sin "$": 14200 -> "14.200", 1500.5 -> "1.500,5". */
export function formatAmountInput(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? '' : amount.format(value);
}

/**
 * Normaliza lo que se escribe en un campo de monto: punto de miles y coma decimal (es-AR),
 * hasta 2 decimales. El punto se toma como separador de miles y se descarta.
 */
export function parseAmountInput(raw: string): { text: string; value: number | undefined } {
  const clean = raw.replace(/[^\d,]/g, '');
  const comma = clean.indexOf(',');
  const intDigits = (comma === -1 ? clean : clean.slice(0, comma)).replace(/^0+(?=\d)/, '');
  const decimals =
    comma === -1
      ? null
      : clean
          .slice(comma + 1)
          .replace(/,/g, '')
          .slice(0, 2);
  if (!intDigits && decimals === null) return { text: '', value: undefined };
  const int = intDigits || '0';
  const text =
    int.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (decimals === null ? '' : `,${decimals}`);
  return { text, value: Number(`${int}.${decimals || 0}`) };
}

const TZ = 'America/Argentina/Buenos_Aires';
const time = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TZ,
});
// en-GB: es-AR no respeta '2-digit' en el día en todos los motores. Solo son números.
const dayMonth = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  timeZone: TZ,
});

/** "21:40" en hora de Buenos Aires. */
export function formatTime(iso: string | number): string {
  return time.format(new Date(iso));
}

/** "04/12 21:40": fecha absoluta para el historial. */
export function formatDateTime(iso: string | number): string {
  const d = new Date(iso);
  return `${dayMonth.format(d)} ${time.format(d)}`;
}

/** "recién", "hace 5 min", "hace 2 h": tiempo relativo para la operación. */
export function formatAgo(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h`;
}

/** Reloj de cocina: 75 -> "1:15", 3725 -> "62:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
