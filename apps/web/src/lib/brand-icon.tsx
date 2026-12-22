import type { AppIconId } from './app-manifest';
import { BRAND_MARK } from './brand';

const CHEF_HAT = [
  'M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z',
  'M6 17h12',
];

/** Trazos de Lucide, en 24x24. ImageResponse no puede usar los componentes de lucide-react. */
const GLYPHS: Record<Exclude<AppIconId, 'carta'>, string[]> = {
  cocina: CHEF_HAT,
  admin: ['M3 3h7v9H3z', 'M14 3h7v5h-7z', 'M14 12h7v9h-7z', 'M3 16h7v5H3z'],
  caja: [
    'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z',
    'M8 8h8',
    'M8 12h8',
    'M8 16h5',
  ],
  salon: [
    'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2',
    'M7 2v20',
    'M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7',
  ],
};

/**
 * Ícono de la app sobre el acento tomate para ImageResponse. El favicon y la carta llevan el
 * isotipo; las apps del personal, un dibujo por rol. `maskable` deja margen para el recorte.
 */
export function BrandIcon({
  size,
  maskable = false,
  icon = 'carta',
}: {
  size: number;
  maskable?: boolean;
  icon?: AppIconId;
}) {
  const glyph = Math.round(size * (maskable ? 0.46 : icon === 'carta' ? 0.76 : 0.62));
  return (
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#d13415',
        borderRadius: maskable ? 0 : Math.round(size * 0.22),
      }}
    >
      <svg
        width={glyph}
        height={glyph}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#ffffff"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {icon === 'carta' ? (
          <>
            <path d={BRAND_MARK.body} fill="#ffffff" fillRule="evenodd" stroke="none" />
            <path d={BRAND_MARK.handle} />
          </>
        ) : (
          GLYPHS[icon].map((d) => <path key={d} d={d} />)
        )}
      </svg>
    </div>
  );
}
