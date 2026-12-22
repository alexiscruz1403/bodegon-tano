'use client';

import { ROLE_HOME, ROLE_LABEL, activeRoute, canAccessRoute, navForRole } from '@gastro/shared';
import {
  BookOpen,
  Building2,
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  type LucideIcon,
  Receipt,
  ShieldX,
  ToggleRight,
  UserRound,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import { AppHead } from '@/components/install/app-head';
import { InstallBanner } from '@/components/install/install-banner';
import { InstallMenuButton } from '@/components/install/install-menu-button';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Dialog as ConfirmDialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { ShellSkeleton } from '@/components/ui/skeleton';
import { appForRole } from '@/lib/app-manifest';
import { BRAND_NAME } from '@/lib/brand';
import { useCurrentBranch, useSelectBranch } from '@/lib/branch';
import { plural } from '@/lib/format';
import { useOfflinePages } from '@/lib/offline-pages';
import { useOutbox } from '@/lib/outbox/store';
import { useStaffRealtime } from '@/lib/realtime';
import { useLogout, useSession } from '@/lib/session';
import { requestLeave } from '@/lib/unsaved';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  '/admin': LayoutDashboard,
  '/caja': Receipt,
  '/salon': UtensilsCrossed,
  '/cocina': ChefHat,
  '/pedidos': ClipboardList,
  '/admin/carta': BookOpen,
  '/admin/salones': LayoutGrid,
  '/admin/sucursales': Building2,
  '/admin/usuarios': Users,
  '/disponibilidad': ToggleRight,
};

/** Pantallas sin márgenes: la cocina (tablet) y el editor del plano (lienzo + panel). */
const FULL_BLEED = [/^\/cocina(\/|$)/, /^\/admin\/salones\/[^/]+\/editor$/];

/**
 * Fundido corto al cambiar de pantalla. Solo opacidad y sin remontar: un `transform` rompería las
 * barras fijas. Una sección con pestañas puede marcar con `data-page` la parte que cambia. La
 * cocina no se anima.
 */
function usePageFade(pathname: string) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector('[data-page]') ?? ref.current;
    if (!el || typeof el.animate !== 'function' || pathname.startsWith('/cocina')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const fade = el.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 180,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    });
    return () => fade.cancel();
  }, [pathname]);
  return ref;
}

export function StaffShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: user, isPending } = useSession();
  const logout = useLogout();
  const [menuOpen, setMenuOpen] = useState(false);
  const branch = useCurrentBranch();
  const selectBranch = useSelectBranch();
  const main = usePageFade(pathname);
  useStaffRealtime(Boolean(user));
  useOfflinePages(user ?? undefined, branch?.id, pathname);
  const { pending, review } = useOutbox(user?.id);
  const unsent = pending.length + review.length;
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (!isPending && !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [isPending, user, pathname, router]);

  if (!user) {
    return <ShellSkeleton />;
  }

  const app = appForRole(user.role);
  const allowed = canAccessRoute(user.role, pathname);
  const active = activeRoute(pathname);
  const fullBleed = allowed && FULL_BLEED.some((p) => p.test(pathname));
  const onLogout = () => logout.mutate(undefined, { onSettled: () => router.replace('/login') });

  const nav = (onNavigate?: () => void) => (
    <>
      <div className="mb-3 flex items-center gap-2 px-2 pt-1 pr-10 md:pr-2">
        <BrandLogo className="size-7" />
        <span className="truncate text-[15px] font-semibold">{BRAND_NAME}</span>
      </div>
      <div className="mb-3 px-2">
        {user.branches.length > 1 && branch ? (
          <label className="block">
            <span className="sr-only">Sucursal</span>
            <select
              value={branch.id}
              onChange={(e) => {
                const id = e.target.value;
                requestLeave(() => {
                  selectBranch(id);
                  onNavigate?.();
                });
              }}
              className="-ml-1 w-full cursor-pointer rounded-md border-0 bg-transparent py-1 pr-6 pl-1 text-sm font-semibold hover:bg-sunk focus-visible:ring-2 focus-visible:ring-acc focus-visible:outline-none"
            >
              {user.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  Sucursal {b.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-sm font-semibold">
            {branch ? `Sucursal ${branch.name}` : 'Sin sucursal'}
          </p>
        )}
        <p className="text-xs text-mute">{ROLE_LABEL[user.role]}</p>
      </div>
      <ul className="grid gap-0.5">
        {navForRole(user.role).map((item) => {
          const Icon = ICONS[item.href] ?? LayoutDashboard;
          const isActive = item.href === active?.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-[15px] font-medium text-mute transition-colors hover:bg-sunk hover:text-ink md:min-h-0 md:gap-2.5 md:px-2.5 md:text-sm',
                  isActive && 'bg-sunk text-ink',
                )}
              >
                <Icon className="size-[18px] shrink-0" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto border-t pt-3">
        <ThemeToggle className="mb-2" />
        <Link
          href="/cuenta"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm hover:bg-sunk"
        >
          <UserRound className="size-[18px] shrink-0 text-mute" aria-hidden />
          <span className="grid min-w-0">
            <span className="truncate font-medium">{user.fullName}</span>
            <span className="truncate text-xs text-mute">{user.email}</span>
          </span>
        </Link>
        <InstallMenuButton app={app} />
        <Button
          variant="ghost"
          size="sm"
          className="mt-1 w-full justify-start"
          disabled={logout.isPending}
          onClick={() => requestLeave(() => (unsent > 0 ? setConfirmLogout(true) : onLogout()))}
        >
          <LogOut aria-hidden />
          Salir
        </Button>
      </div>
    </>
  );

  return (
    <div className="grid min-h-[calc(100dvh-var(--banner-h))] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[232px_minmax(0,1fr)] md:grid-rows-1">
      <AppHead app={app} />
      <ConfirmDialog open={confirmLogout} onOpenChange={setConfirmLogout}>
        <DialogContent
          role="alertdialog"
          title={`Tenés ${plural(unsent, 'cambio')} sin enviar`}
          description="Si salís, se envían cuando vuelvas a entrar con tu usuario en este dispositivo."
          hideClose
        >
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmLogout(false)}>
              Cancelar
            </Button>
            <Button variant="danger" disabled={logout.isPending} onClick={onLogout}>
              Salir igual
            </Button>
          </DialogFooter>
        </DialogContent>
      </ConfirmDialog>
      {/* Mobile: barra superior con el nombre de la sección y el menú en un panel lateral. */}
      <header className="sticky top-[var(--banner-h)] z-30 flex h-14 items-center gap-2 border-b bg-panel/95 px-2 backdrop-blur md:hidden">
        <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Dialog.Trigger asChild>
            <Button variant="ghost" size="icon" aria-label="Abrir menú">
              <Menu className="size-5" aria-hidden />
            </Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 data-[state=closed]:animate-[fade-out_140ms_ease-in] data-[state=open]:animate-[fade-in_180ms_ease-out]" />
            <Dialog.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 left-0 z-50 flex w-[min(300px,85vw)] flex-col overflow-y-auto bg-panel p-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-mise-lg focus:outline-none data-[state=closed]:animate-[drawer-left_200ms_ease-in] data-[state=open]:animate-[drawer-right_280ms_var(--ease-drawer)]"
            >
              <Dialog.Title className="sr-only">Secciones</Dialog.Title>
              <Dialog.Close
                className="absolute top-3 right-3 grid size-9 place-items-center rounded-sm text-mute hover:bg-sunk hover:text-ink"
                aria-label="Cerrar menú"
              >
                <X className="size-[18px]" aria-hidden />
              </Dialog.Close>
              <nav aria-label="Secciones" className="flex grow flex-col">
                {nav(() => setMenuOpen(false))}
              </nav>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div className="min-w-0">
          <p className="truncate text-[15px] leading-tight font-semibold">
            {active?.label ?? 'Panel'}
          </p>
          <p className="truncate text-xs text-mute">
            {branch ? `Sucursal ${branch.name}` : ROLE_LABEL[user.role]}
          </p>
        </div>
      </header>

      <nav
        aria-label="Secciones"
        className="sticky top-[var(--banner-h)] hidden h-[calc(100dvh-var(--banner-h))] flex-col gap-1 overflow-y-auto border-r bg-panel p-3 md:flex"
      >
        {nav()}
      </nav>

      {/* Cocina y editor del plano ocupan todo el alto y el ancho, sin márgenes. */}
      <main
        ref={main}
        className={cn('min-w-0', fullBleed ? 'flex flex-col' : 'px-4 pt-5 pb-10 sm:p-8')}
      >
        {pathname === ROLE_HOME[user.role] && (
          <InstallBanner
            app={app}
            tone={fullBleed ? 'kitchen' : 'default'}
            className={fullBleed ? undefined : 'mb-5'}
          />
        )}
        {allowed ? (
          children
        ) : (
          <div className="grid min-h-[60vh] place-items-center text-center">
            <div>
              <ShieldX className="mx-auto mb-3 size-8 text-faint" aria-hidden />
              <h1 className="mb-1.5 text-xl">No tenés acceso a esta sección</h1>
              <p className="mb-5 text-sm text-mute">
                Tu rol es {ROLE_LABEL[user.role]}. Si necesitás entrar, hablá con el administrador.
              </p>
              <Button asChild variant="secondary">
                <Link href={ROLE_HOME[user.role]}>Ir a mi pantalla</Link>
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
