import { BRAND_MARK } from '@/lib/brand';
import { cn } from '@/lib/utils';

/** Isotipo sobre el acento. Decorativo: el nombre siempre va escrito al lado o cerca. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-md bg-[#d13415] text-white',
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-[74%]">
        <path d={BRAND_MARK.body} fill="currentColor" fillRule="evenodd" />
        <path
          d={BRAND_MARK.handle}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
