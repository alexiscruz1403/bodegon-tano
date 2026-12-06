import { describe, expect, it } from 'vitest';
import {
  formatAgo,
  formatClock,
  formatAmountInput,
  formatDateTime,
  formatTime,
  parseAmountInput,
} from './format';

describe('montos editables', () => {
  it('agrega el separador de miles', () => {
    expect(parseAmountInput('1000')).toEqual({ text: '1.000', value: 1000 });
    expect(parseAmountInput('1234567')).toEqual({ text: '1.234.567', value: 1_234_567 });
  });

  it('reformatea lo que ya tenía puntos y respeta la coma decimal', () => {
    expect(parseAmountInput('1.0000')).toEqual({ text: '10.000', value: 10_000 });
    expect(parseAmountInput('1.500,5')).toEqual({ text: '1.500,5', value: 1500.5 });
    expect(parseAmountInput('1500,')).toEqual({ text: '1.500,', value: 1500 });
  });

  it('corta en 2 decimales, ignora letras y ceros a la izquierda', () => {
    expect(parseAmountInput('12,345')).toEqual({ text: '12,34', value: 12.34 });
    expect(parseAmountInput('$ 0042a')).toEqual({ text: '42', value: 42 });
    expect(parseAmountInput(',5')).toEqual({ text: '0,5', value: 0.5 });
  });

  it('vacío no es cero', () => {
    expect(parseAmountInput('')).toEqual({ text: '', value: undefined });
    expect(parseAmountInput('abc')).toEqual({ text: '', value: undefined });
  });

  it('muestra un número guardado', () => {
    expect(formatAmountInput(14200)).toBe('14.200');
    expect(formatAmountInput(1500.5)).toBe('1.500,5');
    expect(formatAmountInput(undefined)).toBe('');
    expect(formatAmountInput(Number.NaN)).toBe('');
  });
});

describe('fechas', () => {
  it('formatea hora y fecha en Buenos Aires', () => {
    expect(formatTime('2026-12-05T00:40:00Z')).toBe('21:40');
    expect(formatDateTime('2026-12-05T00:40:00Z')).toBe('04/12 21:40');
  });

  it('expresa el tiempo transcurrido', () => {
    const now = Date.parse('2026-12-05T12:00:00Z');
    expect(formatAgo('2026-12-05T11:59:40Z', now)).toBe('recién');
    expect(formatAgo('2026-12-05T11:55:00Z', now)).toBe('hace 5 min');
    expect(formatAgo('2026-12-05T09:30:00Z', now)).toBe('hace 2 h');
  });
});

describe('formatClock', () => {
  it('muestra minutos y segundos sin tope de una hora', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(3725)).toBe('62:05');
    expect(formatClock(-3)).toBe('0:00');
  });
});
