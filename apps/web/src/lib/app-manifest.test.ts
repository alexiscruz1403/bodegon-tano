import { ROLE_HOME, Role } from '@gastro/shared';
import { describe, expect, it } from 'vitest';
import {
  STAFF_APP_ICONS,
  appForRole,
  branchApp,
  branchManifest,
  manifestResponse,
  staffManifest,
} from './app-manifest';

const REF = {
  restaurant: { name: 'Almacén Tano', slug: 'almacen-tano' },
  branch: { name: 'Palermo', slug: 'palermo' },
};

describe('apps del personal', () => {
  it.each(Object.values(Role))('la de %s abre en la pantalla de su rol', (role) => {
    const app = appForRole(role);
    const manifest = staffManifest(app.icon);
    expect(app.manifest).toBe(`/apps/${app.icon}/app.webmanifest`);
    expect(manifest).toMatchObject({
      id: ROLE_HOME[role],
      start_url: ROLE_HOME[role],
      scope: '/',
      name: app.name,
    });
  });

  it('cada una tiene su id y sus íconos', () => {
    const manifests = STAFF_APP_ICONS.map((icon) => staffManifest(icon)!);
    expect(new Set(manifests.map((m) => m.id)).size).toBe(4);
    expect(new Set(manifests.map((m) => m.icons?.[0]?.src)).size).toBe(4);
  });

  it('solo la cocina abre a pantalla completa', () => {
    expect(staffManifest('cocina')).toMatchObject({
      display: 'fullscreen',
      orientation: 'landscape',
    });
    expect(staffManifest('caja')?.display).toBe('standalone');
  });

  it('una app desconocida responde 404', () => {
    expect(manifestResponse(staffManifest('otra')).status).toBe(404);
  });
});

describe('app de la carta', () => {
  it('abre la carta de la sucursal, con un id sin parámetros', () => {
    expect(branchManifest(REF)).toMatchObject({
      id: '/r/almacen-tano/palermo',
      start_url: '/r/almacen-tano/palermo?app=1',
      name: 'Almacén Tano Palermo',
      short_name: 'Almacén Tano',
    });
    expect(branchApp(REF).manifest).toBe('/r/almacen-tano/palermo/app.webmanifest');
  });

  it('declara íconos normales y maskable de cada tamaño', () => {
    const icons = branchManifest(REF).icons ?? [];
    expect(icons.map((i) => [i.sizes, i.purpose, i.src])).toEqual([
      ['192x192', 'any', '/app-icon/carta/192'],
      ['192x192', 'maskable', '/app-icon/carta/192-maskable'],
      ['512x512', 'any', '/app-icon/carta/512'],
      ['512x512', 'maskable', '/app-icon/carta/512-maskable'],
    ]);
  });
});
