import { describe, expect, it } from 'vitest';
import { KDS_ICON_SIZES, kdsManifest } from './kds-manifest';

describe('kdsManifest', () => {
  it('abre la cocina a pantalla completa', () => {
    const m = kdsManifest();
    expect(m).toMatchObject({ start_url: '/cocina', display: 'fullscreen', scope: '/' });
  });

  it('declara íconos normales y maskable de cada tamaño', () => {
    const icons = kdsManifest().icons ?? [];
    for (const size of KDS_ICON_SIZES) {
      expect(icons).toContainEqual(
        expect.objectContaining({ sizes: `${size}x${size}`, purpose: 'any' }),
      );
      expect(icons).toContainEqual(
        expect.objectContaining({ src: `/kds-icon/${size}-maskable`, purpose: 'maskable' }),
      );
    }
  });
});
