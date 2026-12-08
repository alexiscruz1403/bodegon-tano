import { describe, expect, it } from 'vitest';
import {
  isBranchOpen,
  localParts,
  nextOpening,
  nextOpeningLabel,
  type ScheduleSlot,
} from './schedule';

const TZ = 'America/Argentina/Buenos_Aires';
/** Hora local de Buenos Aires (UTC-3). 2026-12-07 es lunes. */
const at = (local: string) => new Date(`${local}:00-03:00`);

const LUNCH_DINNER: ScheduleSlot[] = [
  { dayOfWeek: 1, opensAt: '12:00', closesAt: '15:30' },
  { dayOfWeek: 1, opensAt: '20:00', closesAt: '23:30' },
];

describe('horarios de atención', () => {
  it('calcula fecha, día y minutos locales', () => {
    expect(localParts(at('2026-12-07T21:15'), TZ)).toEqual({
      date: '2026-12-07',
      dayOfWeek: 1,
      minutes: 21 * 60 + 15,
    });
    // 01:00 UTC del martes sigue siendo lunes en Buenos Aires.
    expect(localParts(new Date('2026-12-08T01:00:00Z'), TZ).dayOfWeek).toBe(1);
  });

  it('abre dentro de las franjas y cierra entre ellas', () => {
    const open = (local: string) =>
      isBranchOpen({ hours: LUNCH_DINNER, closures: [], now: at(local), timeZone: TZ });
    expect(open('2026-12-07T12:00')).toBe(true);
    expect(open('2026-12-07T15:29')).toBe(true);
    expect(open('2026-12-07T15:30')).toBe(false);
    expect(open('2026-12-07T17:00')).toBe(false);
    expect(open('2026-12-07T22:00')).toBe(true);
    expect(open('2026-12-08T13:00')).toBe(false); // martes sin franjas
  });

  it('una franja que cruza la medianoche sigue abierta al día siguiente', () => {
    const hours = [{ dayOfWeek: 5, opensAt: '20:00', closesAt: '02:00' }];
    const open = (local: string, closures: string[] = []) =>
      isBranchOpen({ hours, closures, now: at(local), timeZone: TZ });
    expect(open('2026-12-11T23:59')).toBe(true); // viernes
    expect(open('2026-12-12T01:30')).toBe(true); // sábado de madrugada
    expect(open('2026-12-12T02:00')).toBe(false);
    expect(open('2026-12-12T21:00')).toBe(false);
    // El cierre del viernes cierra también la madrugada del sábado.
    expect(open('2026-12-12T01:30', ['2026-12-11'])).toBe(false);
  });

  it('un cierre excepcional cierra el día entero', () => {
    expect(
      isBranchOpen({
        hours: LUNCH_DINNER,
        closures: ['2026-12-07'],
        now: at('2026-12-07T13:00'),
        timeZone: TZ,
      }),
    ).toBe(false);
  });

  it('sin horarios cargados está abierta, salvo cierre', () => {
    const now = at('2026-12-07T04:00');
    expect(isBranchOpen({ hours: [], closures: [], now, timeZone: TZ })).toBe(true);
    expect(isBranchOpen({ hours: [], closures: ['2026-12-07'], now, timeZone: TZ })).toBe(false);
  });

  it('indica la próxima apertura', () => {
    const next = nextOpening({
      hours: LUNCH_DINNER,
      closures: [],
      now: at('2026-12-07T16:00'),
      timeZone: TZ,
    });
    expect(next).toMatchObject({ opensAt: '20:00', inDays: 0 });
    expect(nextOpeningLabel(next!)).toBe('hoy a las 20:00');

    const later = nextOpening({
      hours: LUNCH_DINNER,
      closures: ['2026-12-14'],
      now: at('2026-12-07T23:45'),
      timeZone: TZ,
    });
    // El lunes siguiente está cerrado: no hay otra franja en la semana.
    expect(later).toBeNull();
    expect(
      nextOpening({ hours: [], closures: [], now: at('2026-12-07T10:00'), timeZone: TZ }),
    ).toBeNull();
  });

  it('nombra el día cuando falta más de uno', () => {
    expect(
      nextOpeningLabel({ date: '2026-12-10', dayOfWeek: 4, opensAt: '12:00', inDays: 3 }),
    ).toBe('el jueves a las 12:00');
  });
});
