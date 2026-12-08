/**
 * Horarios de atención (SPEC §2.4). Lógica pura: la usa la API para decidir si acepta pedidos y la
 * web para mostrar "Abre a las 20:00".
 *
 * Una franja con `closesAt <= opensAt` cruza la medianoche: arranca el día indicado y termina el
 * siguiente. Esa cola pertenece a la jornada en que empezó, así que un cierre excepcional del día
 * anterior también la cierra.
 */

export interface ScheduleSlot {
  /** 0 = domingo. */
  dayOfWeek: number;
  /** `HH:mm`, hora local de la sucursal. */
  opensAt: string;
  closesAt: string;
}

export interface ScheduleInput {
  hours: readonly ScheduleSlot[];
  /** Fechas locales (`YYYY-MM-DD`) con cierre excepcional. */
  closures: readonly string[];
  now: Date;
  timeZone: string;
}

export interface LocalParts {
  /** `YYYY-MM-DD`. */
  date: string;
  dayOfWeek: number;
  /** Minutos desde la medianoche local. */
  minutes: number;
}

export interface NextOpening {
  date: string;
  dayOfWeek: number;
  opensAt: string;
  /** 0 = hoy, 1 = mañana… */
  inDays: number;
}

export const DAY_LABEL = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

/** Orden de la semana laboral para mostrar (lunes primero). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function crossesMidnight(slot: Pick<ScheduleSlot, 'opensAt' | 'closesAt'>): boolean {
  return timeToMinutes(slot.closesAt) <= timeToMinutes(slot.opensAt);
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function localParts(now: Date, timeZone: string): LocalParts {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    dayOfWeek: WEEKDAYS.indexOf(parts.weekday ?? 'Sun'),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** Suma días a una fecha `YYYY-MM-DD` (calendario puro, sin zona horaria). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Sin franjas cargadas la sucursal se considera abierta (no rompe a quien no configuró horarios). */
export function isBranchOpen({ hours, closures, now, timeZone }: ScheduleInput): boolean {
  const { date, dayOfWeek, minutes } = localParts(now, timeZone);
  const closed = new Set(closures);
  if (hours.length === 0) return !closed.has(date);

  const yesterday = (dayOfWeek + 6) % 7;
  const openToday =
    !closed.has(date) &&
    hours.some((s) => {
      if (s.dayOfWeek !== dayOfWeek) return false;
      const opens = timeToMinutes(s.opensAt);
      return crossesMidnight(s)
        ? minutes >= opens
        : minutes >= opens && minutes < timeToMinutes(s.closesAt);
    });
  if (openToday) return true;

  return (
    !closed.has(addDays(date, -1)) &&
    hours.some(
      (s) => s.dayOfWeek === yesterday && crossesMidnight(s) && minutes < timeToMinutes(s.closesAt),
    )
  );
}

/** Próxima apertura dentro de la semana, o `null` si no hay franjas. */
export function nextOpening({ hours, closures, now, timeZone }: ScheduleInput): NextOpening | null {
  const { date, dayOfWeek, minutes } = localParts(now, timeZone);
  const closed = new Set(closures);
  for (let inDays = 0; inDays <= 7; inDays++) {
    const day = addDays(date, inDays);
    if (closed.has(day)) continue;
    const dow = (dayOfWeek + inDays) % 7;
    const slot = hours
      .filter((s) => s.dayOfWeek === dow && (inDays > 0 || timeToMinutes(s.opensAt) > minutes))
      .sort((a, b) => timeToMinutes(a.opensAt) - timeToMinutes(b.opensAt))[0];
    if (slot) return { date: day, dayOfWeek: dow, opensAt: slot.opensAt, inDays };
  }
  return null;
}

/** "hoy a las 20:00", "mañana a las 12:00", "el martes a las 12:00". */
export function nextOpeningLabel(next: NextOpening): string {
  const when =
    next.inDays === 0
      ? 'hoy'
      : next.inDays === 1
        ? 'mañana'
        : `el ${DAY_LABEL[next.dayOfWeek]!.toLowerCase()}`;
  return `${when} a las ${next.opensAt}`;
}
