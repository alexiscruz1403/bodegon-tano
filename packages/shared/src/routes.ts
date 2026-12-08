import { Role } from './enums';

/** Pantalla en la que aterriza cada rol después del login. */
export const ROLE_HOME: Record<Role, string> = {
  ADMIN: '/admin',
  CASHIER: '/caja',
  WAITER: '/salon',
  COOK: '/cocina',
};

export interface StaffRoute {
  href: string;
  label: string;
  roles: readonly Role[];
}

/** Secciones del panel del personal y quién puede verlas (SPEC §5.2). */
export const STAFF_ROUTES: readonly StaffRoute[] = [
  { href: '/admin', label: 'Resumen', roles: [Role.ADMIN] },
  { href: '/admin/carta', label: 'Carta', roles: [Role.ADMIN] },
  { href: '/admin/salones', label: 'Salones y mesas', roles: [Role.ADMIN] },
  { href: '/admin/sucursales', label: 'Sucursales', roles: [Role.ADMIN] },
  { href: '/admin/usuarios', label: 'Usuarios', roles: [Role.ADMIN] },
  { href: '/caja', label: 'Caja', roles: [Role.ADMIN, Role.CASHIER] },
  { href: '/salon', label: 'Salón', roles: [Role.ADMIN, Role.WAITER, Role.CASHIER] },
  { href: '/cocina', label: 'Cocina', roles: [Role.ADMIN, Role.COOK] },
  {
    href: '/pedidos',
    label: 'Pedidos',
    roles: [Role.ADMIN, Role.WAITER, Role.CASHIER, Role.COOK],
  },
  {
    href: '/disponibilidad',
    label: 'Disponibilidad',
    roles: [Role.ADMIN, Role.CASHIER, Role.COOK],
  },
];

/** Rutas del panel accesibles por cualquier usuario logueado. */
const ANY_STAFF_PREFIXES = ['/cuenta'];

function matches(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isStaffPath(pathname: string): boolean {
  return (
    STAFF_ROUTES.some((r) => matches(pathname, r.href)) ||
    ANY_STAFF_PREFIXES.some((p) => matches(pathname, p))
  );
}

export function canAccessRoute(role: Role, pathname: string): boolean {
  if (ANY_STAFF_PREFIXES.some((p) => matches(pathname, p))) return true;
  const route = activeRoute(pathname);
  return route ? route.roles.includes(role) : false;
}

/** La sección más específica que contiene la ruta (/admin/carta gana sobre /admin). */
export function activeRoute(pathname: string): StaffRoute | undefined {
  return STAFF_ROUTES.filter((r) => matches(pathname, r.href)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0];
}

export function navForRole(role: Role): StaffRoute[] {
  return STAFF_ROUTES.filter((r) => r.roles.includes(role));
}
