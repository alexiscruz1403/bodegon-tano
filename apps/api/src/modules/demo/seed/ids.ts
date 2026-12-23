import { createHash } from 'node:crypto';

/**
 * Ids fijos de los datos demo: salen del nombre, así sobreviven a cada reinicio y los QR impresos,
 * las cartas abiertas y las fotos siguen apuntando a lo mismo.
 */
export function uuidFrom(input: string | Buffer): string {
  const bytes = createHash('sha256').update(input).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

export const demoId = (...parts: string[]): string =>
  uuidFrom(['bodegon-tano', ...parts].join('/'));

/** 16 caracteres base64url, el mismo formato que los que genera el panel. */
export const demoQrToken = (branch: string, label: string): string =>
  createHash('sha256')
    .update(`bodegon-tano/qr/${branch}/${label}`)
    .digest('base64url')
    .slice(0, 16);

export const RESTAURANT_ID = demoId('restaurant');
