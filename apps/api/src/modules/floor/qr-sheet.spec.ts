import { describe, expect, it } from 'vitest';
import { GRID, PAGE, cellBox, compareLabels, renderQrSheet } from './qr-sheet';

describe('cellBox', () => {
  it('reparte 6 mesas por página en 2 columnas y 3 filas', () => {
    const first = cellBox(0);
    expect(first).toMatchObject({ page: 0, x: PAGE.margin, y: PAGE.margin });
    expect(cellBox(1).x).toBeCloseTo(PAGE.margin + first.width);
    expect(cellBox(2).y).toBeCloseTo(PAGE.margin + first.height);
    expect(cellBox(5).page).toBe(0);
    expect(cellBox(6)).toMatchObject({ page: 1, x: PAGE.margin, y: PAGE.margin });
  });

  it('las celdas llenan el área útil sin salirse', () => {
    const last = cellBox(GRID.cols * GRID.rows - 1);
    expect(last.x + last.width).toBeCloseTo(PAGE.width - PAGE.margin);
    expect(last.y + last.height).toBeCloseTo(PAGE.height - PAGE.margin);
  });
});

describe('compareLabels', () => {
  it('ordena numéricamente', () => {
    expect(['10', '2', 'B2', '1', 'B10'].sort(compareLabels)).toEqual([
      '1',
      '2',
      '10',
      'B2',
      'B10',
    ]);
  });
});

describe('renderQrSheet', () => {
  it('genera un PDF con una página cada 6 mesas', async () => {
    const tables = Array.from({ length: 7 }, (_, i) => ({
      label: String(i + 1),
      areaName: 'Salón',
      url: `https://example.test/m/token${i}`,
    }));
    const pdf = await renderQrSheet('Almacén', tables);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(2);
  });

  it('sin mesas igual devuelve un PDF válido', async () => {
    const pdf = await renderQrSheet('Almacén', []);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
