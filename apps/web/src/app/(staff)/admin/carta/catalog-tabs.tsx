'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useActiveBox } from '@/components/ui/segmented-control';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/admin/carta/productos', label: 'Productos' },
  { href: '/admin/carta/categorias', label: 'Categorías' },
  { href: '/admin/carta/adicionales', label: 'Adicionales' },
];

/** Pestañas de la carta. Los editores (una sola entidad) no las muestran. */
export function CatalogTabs() {
  const pathname = usePathname();
  const { ref, box } = useActiveBox(pathname);
  if (!TABS.some((t) => t.href === pathname)) return null;
  return (
    <header className="mb-5">
      <h1 className="mb-3 text-3xl tracking-tight">Carta</h1>
      <nav ref={ref} aria-label="Secciones de la carta" className="relative flex gap-1 border-b">
        {TABS.map((t) => {
          const active = t.href === pathname;
          return (
            <Link
              key={t.href}
              href={t.href}
              data-active={active}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px px-2.5 py-2.5 text-sm font-medium text-mute transition-colors hover:text-ink',
                active && 'text-ink',
              )}
            >
              {t.label}
            </Link>
          );
        })}
        {box && (
          <span
            aria-hidden
            className="absolute bottom-[-1px] left-0 h-0.5 bg-ink transition-[transform,width] duration-200 ease-out"
            style={{ width: box.width, transform: `translateX(${box.x}px)` }}
          />
        )}
      </nav>
    </header>
  );
}
