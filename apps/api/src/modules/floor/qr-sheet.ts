import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';

/** A4 en puntos PDF. */
export const PAGE = { width: 595.28, height: 841.89, margin: 36 } as const;
export const GRID = { cols: 2, rows: 3 } as const;
const PER_PAGE = GRID.cols * GRID.rows;

export interface QrSheetTable {
  label: string;
  areaName: string;
  url: string;
}

export interface CellBox {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Ubica la mesa `index` en la grilla 2x3 de su página. */
export function cellBox(index: number): CellBox {
  const width = (PAGE.width - PAGE.margin * 2) / GRID.cols;
  const height = (PAGE.height - PAGE.margin * 2) / GRID.rows;
  const slot = index % PER_PAGE;
  return {
    page: Math.floor(index / PER_PAGE),
    x: PAGE.margin + (slot % GRID.cols) * width,
    y: PAGE.margin + Math.floor(slot / GRID.cols) * height,
    width,
    height,
  };
}

/** Orden natural de etiquetas: "2" antes que "10", "B1" antes que "B2". */
export function compareLabels(a: string, b: string): number {
  return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
}

/** PDF para imprimir y recortar: un QR por celda con la mesa, el salón y la URL. */
export async function renderQrSheet(restaurantName: string, tables: readonly QrSheetTable[]) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    autoFirstPage: false,
    info: { Title: `QR de mesas, ${restaurantName}`, Author: restaurantName },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const qrSize = 168;
  for (const [i, table] of tables.entries()) {
    const box = cellBox(i);
    if (i % PER_PAGE === 0) doc.addPage();

    // Línea de corte punteada.
    doc
      .save()
      .lineWidth(0.5)
      .dash(3, { space: 3 })
      .strokeColor('#c8c7c2')
      .rect(box.x, box.y, box.width, box.height)
      .stroke()
      .restore();

    const centerX = box.x + box.width / 2;
    let y = box.y + 18;
    doc.font('Helvetica').fontSize(9).fillColor('#63635e');
    doc.text(restaurantName, box.x, y, { width: box.width, align: 'center' });
    y += 16;

    const png = await QRCode.toBuffer(table.url, {
      errorCorrectionLevel: 'M',
      margin: 1,
      type: 'png',
      width: 600,
    });
    doc.image(png, centerX - qrSize / 2, y, { width: qrSize, height: qrSize });
    y += qrSize + 6;

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#111110');
    doc.text(`Mesa ${table.label}`, box.x, y, { width: box.width, align: 'center' });
    y += 22;
    doc.font('Helvetica').fontSize(10).fillColor('#63635e');
    doc.text(table.areaName, box.x, y, { width: box.width, align: 'center' });
    y += 13;
    doc.fontSize(7).fillColor('#8d8d86');
    doc.text(table.url, box.x + 8, y, { width: box.width - 16, align: 'center', lineBreak: false });
  }

  if (tables.length === 0) {
    doc.addPage();
    doc.font('Helvetica').fontSize(12).fillColor('#63635e');
    doc.text('No hay mesas activas para imprimir.', PAGE.margin, PAGE.margin);
  }

  doc.end();
  return done;
}
