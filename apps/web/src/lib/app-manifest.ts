import { ROLE_HOME, Role } from '@gastro/shared';
import type { MetadataRoute } from 'next';
import { BRAND_NAME } from './brand';

/**
 * Apps instalables (PWA): una por rol del personal y una por sucursal para el cliente. Todas usan
 * scope "/" porque sus pantallas no comparten prefijo (/caja y /pedidos, /r y /pedido): con un
 * scope menor, el sistema mostraría la barra del navegador al cambiar de sección.
 */

export const APP_ICON_IDS = ['admin', 'caja', 'salon', 'cocina', 'carta'] as const;
export type AppIconId = (typeof APP_ICON_IDS)[number];

/** 180 es el apple-touch-icon; 192 y 512 van en el manifest. */
export const APP_ICON_SIZES = [180, 192, 512] as const;
const MANIFEST_ICON_SIZES = [192, 512] as const;

/** Lo que necesitan el <head> y el banner para ofrecer una app. */
export interface InstallableApp {
  /** Estable: también es la clave con la que se recuerda que se cerró el banner. */
  id: string;
  name: string;
  shortName: string;
  manifest: string;
  icon: AppIconId;
}

interface StaffApp extends InstallableApp {
  description: string;
}

function staffApp(icon: AppIconId, role: Role, label: string, description: string): StaffApp {
  return {
    id: ROLE_HOME[role],
    name: `${BRAND_NAME} ${label}`,
    shortName: label,
    manifest: `/apps/${icon}/app.webmanifest`,
    icon,
    description,
  };
}

const STAFF_APPS: Record<Role, StaffApp> = {
  ADMIN: staffApp('admin', Role.ADMIN, 'Administración', 'Panel de administración del local.'),
  CASHIER: staffApp('caja', Role.CASHIER, 'Caja', 'Pedidos, cobros y retiros.'),
  WAITER: staffApp('salon', Role.WAITER, 'Salón', 'Mesas y pedidos del salón.'),
  COOK: staffApp('cocina', Role.COOK, 'Cocina', 'Pantalla de cocina: pedidos en tiempo real.'),
};

export const STAFF_APP_ICONS = Object.values(STAFF_APPS).map((a) => a.icon);

export function appForRole(role: Role): InstallableApp {
  return STAFF_APPS[role];
}

export interface BranchRef {
  restaurant: { name: string; slug: string };
  branch: { name: string; slug: string };
}

/** App del cliente: la carta de una sucursal, también si se instala desde el QR de una mesa. */
export function branchApp({ restaurant, branch }: BranchRef): InstallableApp {
  const home = `/r/${restaurant.slug}/${branch.slug}`;
  return {
    id: home,
    name: `${restaurant.name} ${branch.name}`,
    shortName: restaurant.name,
    manifest: `${home}/app.webmanifest`,
    icon: 'carta',
  };
}

/** Marca que la carta se abrió desde el ícono de la app (ver MenuView). */
export const APP_LAUNCH_PARAM = 'app';

export function appIconPath(icon: AppIconId, size: number, maskable = false) {
  return `/app-icon/${icon}/${size}${maskable ? '-maskable' : ''}`;
}

function base(app: InstallableApp): MetadataRoute.Manifest {
  return {
    id: app.id,
    name: app.name,
    short_name: app.shortName,
    start_url: app.id,
    scope: '/',
    display: 'standalone',
    background_color: '#f7f6f4',
    theme_color: '#f7f6f4',
    lang: 'es-AR',
    icons: MANIFEST_ICON_SIZES.flatMap((s) =>
      (['any', 'maskable'] as const).map((purpose) => ({
        src: appIconPath(app.icon, s, purpose === 'maskable'),
        sizes: `${s}x${s}`,
        type: 'image/png',
        purpose,
      })),
    ),
  };
}

export function staffManifest(icon: string): MetadataRoute.Manifest | null {
  const app = Object.values(STAFF_APPS).find((a) => a.icon === icon);
  if (!app) return null;
  const manifest = { ...base(app), description: app.description };
  if (app.icon !== 'cocina') return manifest;
  // La cocina es una pantalla fija: apaisada, oscura y sin barras.
  return {
    ...manifest,
    display: 'fullscreen',
    display_override: ['fullscreen', 'standalone'],
    orientation: 'landscape',
    background_color: '#0f0f0f',
    theme_color: '#0f0f0f',
  };
}

export function branchManifest(ref: BranchRef): MetadataRoute.Manifest {
  const app = branchApp(ref);
  return {
    ...base(app),
    description: `Carta y pedidos de ${ref.restaurant.name}.`,
    start_url: `${app.id}?${APP_LAUNCH_PARAM}=1`,
  };
}

export function manifestResponse(manifest: MetadataRoute.Manifest | null) {
  if (!manifest) return new Response('Not found', { status: 404 });
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
}
