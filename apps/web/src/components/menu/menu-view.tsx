'use client';

import {
  type MenuProduct,
  type PublicMenu,
  fromPriceCents,
  nextOpeningLabel,
} from '@gastro/shared';
import { Clock, MapPin, UtensilsCrossed, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CartSheet, priceLines } from '@/components/cart/cart-sheet';
import { AppHead } from '@/components/install/app-head';
import { InstallBanner } from '@/components/install/install-banner';
import { ThemeCycleButton } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { RefreshButton } from '@/components/ui/refresh-button';
import { APP_LAUNCH_PARAM, branchApp } from '@/lib/app-manifest';
import { saveForOffline } from '@/lib/install';
import { formatCents } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  type CartTable,
  cartTotals,
  selectCart,
  useCart,
  useCartHydrated,
} from '@/stores/cart-store';
import { ProductSheet } from './product-sheet';
import { Thumb } from './thumb';

export function MenuView({ menu, table }: { menu: PublicMenu; table?: CartTable }) {
  const branchId = menu.branch.id;
  const router = useRouter();
  const hydrated = useCartHydrated();
  const cart = useCart(selectCart(branchId));
  const add = useCart((s) => s.add);
  const setTable = useCart((s) => s.setTable);
  const [open, setOpen] = useState<MenuProduct | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  // Abrir la carta desde el QR de una mesa asocia el carrito a esa mesa (RF-MNU-05).
  useEffect(() => {
    if (hydrated && table && cart.table?.qrToken !== table.qrToken) setTable(branchId, table);
  }, [hydrated, table, cart.table?.qrToken, setTable, branchId]);

  // Abierta desde el ícono de la app: la mesa de una visita anterior ya no vale.
  useEffect(() => {
    if (!hydrated || table) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has(APP_LAUNCH_PARAM)) return;
    setTable(branchId, null);
    url.searchParams.delete(APP_LAUNCH_PARAM);
    window.history.replaceState(null, '', url);
  }, [hydrated, table, setTable, branchId]);

  const products = useMemo(
    () => new Map(menu.categories.flatMap((c) => c.products.map((p) => [p.id, p] as const))),
    [menu],
  );
  const lines = useMemo(() => priceLines(cart.lines, products), [cart.lines, products]);
  const totals = cartTotals(lines.filter((l) => l.ok));
  const currentTable = hydrated ? cart.table : (table ?? null);
  // Fuera de horario se mira pero no se pide (RF-SCH-03); sin mesa, solo si toma pedidos para retirar.
  const closed = !menu.branch.isOpen;
  const noTakeaway = !currentTable && !menu.branch.acceptsTakeaway;
  const app = branchApp(menu);
  const checkout = `/r/${menu.restaurant.slug}/${menu.branch.slug}/checkout`;
  useEffect(() => saveForOffline([checkout]), [checkout]);
  const blocked = closed || noTakeaway;

  return (
    <div className="mx-auto min-h-dvh max-w-[560px] bg-panel pb-28 sm:my-6 sm:min-h-0 sm:rounded-3xl sm:shadow-mise">
      <AppHead app={app} />
      {blocked && (
        <p
          role="status"
          className="flex items-center gap-2 bg-bad/10 px-[18px] py-3 text-sm font-medium text-bad sm:rounded-t-3xl"
        >
          <Clock className="size-4 shrink-0" aria-hidden />
          {closed
            ? menu.branch.nextOpening
              ? `Cerrado ahora. Abre ${nextOpeningLabel(menu.branch.nextOpening)}.`
              : 'Cerrado ahora. Volvé más tarde.'
            : 'Este local no toma pedidos para retirar. Pedí desde el QR de tu mesa.'}
        </p>
      )}
      <header className="px-[18px] pt-5 pb-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-acc text-on-acc">
            <UtensilsCrossed className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-xl leading-tight">{menu.restaurant.name}</h1>
            <p className="flex items-center gap-1 text-[13px] text-mute">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {menu.branch.name}
                {menu.branch.address && `, ${menu.branch.address}`}
              </span>
            </p>
          </div>
          <span className="-mr-2 ml-auto flex shrink-0">
            <RefreshButton onRefresh={() => router.refresh()} />
            <ThemeCycleButton />
          </span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
          {closed ? (
            <span className="rounded-full bg-bad/10 px-2.5 py-1 font-semibold text-bad">
              Cerrado
            </span>
          ) : (
            <span className="rounded-full bg-ok/12 px-2.5 py-1 font-semibold text-ok">Abierto</span>
          )}
          {currentTable ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sunk py-1 pr-1 pl-2.5 font-semibold">
              Mesa {currentTable.label}
              {!table && (
                <button
                  type="button"
                  className="grid size-5 place-items-center rounded-full text-mute hover:bg-panel hover:text-ink"
                  aria-label="Pedir para retirar en vez de a la mesa"
                  onClick={() => setTable(branchId, null)}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
            </span>
          ) : (
            <span className="rounded-full bg-sunk px-2.5 py-1 font-semibold text-mute">
              Para retirar
            </span>
          )}
        </div>
        <InstallBanner app={app} className="mt-3" />
      </header>

      {menu.categories.length === 0 ? (
        <p className="px-[18px] py-16 text-center text-mute">
          La carta todavía no tiene productos.
        </p>
      ) : (
        <CategoryNav menu={menu} onPick={setOpen} disabled={blocked} />
      )}

      {hydrated && totals.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[560px] px-3 pb-[max(14px,env(safe-area-inset-bottom))]">
          <Button
            size="lg"
            className="w-full justify-between shadow-[0_8px_24px_color-mix(in_srgb,var(--acc)_35%,transparent)]"
            disabled={blocked}
            onClick={() => setCartOpen(true)}
          >
            <span className="flex items-center gap-2">
              <span className="grid h-6 min-w-6 place-items-center rounded-full bg-white/22 px-1.5 text-[13px]">
                {totals.count}
              </span>
              Ver pedido
            </span>
            <span>{formatCents(totals.subtotalCents)}</span>
          </Button>
        </div>
      )}

      <ProductSheet
        product={open}
        onClose={() => setOpen(null)}
        onAdd={(line) => {
          add(branchId, line);
          // Arriba: abajo taparía el botón "Ver pedido".
          toast.success(`${line.quantity > 1 ? `${line.quantity}× ` : ''}${line.name} al pedido`, {
            position: 'top-center',
          });
        }}
      />
      <CartSheet
        open={cartOpen}
        onOpenChange={setCartOpen}
        branchId={branchId}
        lines={lines}
        tableLabel={currentTable?.label ?? null}
        checkoutHref={`/r/${menu.restaurant.slug}/${menu.branch.slug}/checkout`}
      />
    </div>
  );
}

/** Pestañas de categorías que siguen el scroll, y la lista de platos. */
function CategoryNav({
  menu,
  onPick,
  disabled,
}: {
  menu: PublicMenu;
  onPick: (p: MenuProduct) => void;
  disabled: boolean;
}) {
  const [active, setActive] = useState(menu.categories[0]?.id);
  const nav = useRef<HTMLElement>(null);
  const sections = useRef(new Map<string, HTMLElement>());
  const tabs = useRef(new Map<string, HTMLButtonElement>());
  /** Mientras dura el scroll que disparó un toque en una pestaña, la pestaña elegida manda. */
  const locked = useRef(false);

  useEffect(() => {
    let frame = 0;
    // La categoría activa es la última cuyo título ya pasó por debajo de la barra de pestañas.
    // Al llegar al final de la página, la última (puede ser corta y no llegar arriba).
    const update = () => {
      frame = 0;
      if (locked.current) return;
      const line = (nav.current?.getBoundingClientRect().bottom ?? 0) + 12;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let current = menu.categories[0]?.id;
      for (const c of menu.categories) {
        const el = sections.current.get(c.id);
        if (el && el.getBoundingClientRect().top <= line) current = c.id;
      }
      if (atBottom && window.scrollY > 0) current = menu.categories.at(-1)?.id ?? current;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [menu]);

  // Lleva la pestaña activa a la vista moviendo solo la barra. scrollIntoView movería también
  // la página y cortaría el scroll suave hacia la categoría elegida.
  useEffect(() => {
    const bar = nav.current;
    const tab = active ? tabs.current.get(active) : undefined;
    if (!bar || !tab) return;
    const left = tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;
    bar.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [active]);

  const pick = (id: string) => {
    const section = sections.current.get(id);
    if (!section) return;
    setActive(id);
    locked.current = true;
    const unlock = () => {
      locked.current = false;
      window.removeEventListener('scrollend', unlock);
      window.removeEventListener('wheel', unlock);
      window.removeEventListener('touchstart', unlock);
      clearTimeout(timer);
    };
    // scrollend no existe en todos los navegadores: el tope de tiempo cubre ese caso.
    const timer = setTimeout(unlock, 1200);
    window.addEventListener('scrollend', unlock);
    // Si la persona vuelve a scrollear a mano, el seguimiento retoma enseguida.
    window.addEventListener('wheel', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <>
      <nav
        ref={nav}
        aria-label="Categorías"
        className="sticky top-[var(--banner-h)] z-20 flex gap-1 overflow-x-auto bg-panel/95 px-3.5 py-2 backdrop-blur [scrollbar-width:none]"
      >
        {menu.categories.map((c) => (
          <button
            key={c.id}
            ref={(el) => {
              if (el) tabs.current.set(c.id, el);
            }}
            type="button"
            aria-current={active === c.id ? 'true' : undefined}
            onClick={() => pick(c.id)}
            className={cn(
              'flex-none rounded-full px-3 py-[7px] text-[13.5px] font-medium text-mute transition-colors duration-200',
              active === c.id && 'bg-ink text-panel',
            )}
          >
            {c.name}
          </button>
        ))}
      </nav>
      <div className="px-2">
        {menu.categories.map((c) => (
          <section
            key={c.id}
            id={`cat-${c.id}`}
            ref={(el) => {
              if (el) sections.current.set(c.id, el);
            }}
            className="scroll-mt-14"
            aria-labelledby={`cat-h-${c.id}`}
          >
            <h2
              id={`cat-h-${c.id}`}
              className="px-2.5 pt-4 pb-1 text-[13px] font-semibold text-mute"
            >
              {c.name}
            </h2>
            {c.products.map((p) => (
              <Dish key={p.id} product={p} disabled={disabled} onPick={() => onPick(p)} />
            ))}
          </section>
        ))}
      </div>
    </>
  );
}

function Dish({
  product: p,
  disabled,
  onPick,
}: {
  product: MenuProduct;
  disabled: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled || !p.isAvailable}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2.5 py-3 text-left transition-[transform,background-color] duration-150 ease-out active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 [@media(hover:hover)]:hover:bg-sunk"
    >
      <span className="min-w-0">
        <span className="block leading-tight font-semibold">{p.name}</span>
        {p.description && (
          <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-mute">
            {p.description}
          </span>
        )}
        <span className="mt-1.5 block font-semibold whitespace-nowrap">
          {p.isAvailable ? (
            <>
              {p.variants.length > 1 && <span className="font-normal text-mute">desde </span>}
              {formatCents(fromPriceCents(p))}
            </>
          ) : (
            <span className="text-mute">No disponible</span>
          )}
        </span>
      </span>
      <Thumb name={p.name} imageUrl={p.imageUrl} size={84} className="rounded-xl" />
    </button>
  );
}
