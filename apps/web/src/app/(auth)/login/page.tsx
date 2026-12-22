import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import { BRAND_NAME } from '@/lib/brand';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Entrar' };

/** Tickets de muestra: el panel derecho dice qué es el producto sin texto de marketing. */
const TICKETS = [
  {
    n: 46,
    status: 'Listo',
    tone: 'text-ok bg-ok/10',
    detail: 'Retira Lucía, código K7P3',
    offset: false,
  },
  {
    n: 45,
    status: 'En preparación',
    tone: 'text-acc bg-acc-soft',
    detail: 'Mesa 12: 1 bife, 1 copa',
    offset: true,
  },
  {
    n: 47,
    status: 'Pendiente',
    tone: 'text-warn bg-warn/10',
    detail: 'Mesa 7, desde el QR',
    offset: false,
  },
];

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh grid-cols-1 md:grid-cols-2">
      <div className="flex flex-col justify-center px-5 py-10 sm:px-16">
        <div className="mb-7 flex items-center gap-2.5">
          <BrandLogo className="size-9" />
          <b>{BRAND_NAME}</b>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>

      <div aria-hidden className="hidden flex-col justify-end gap-2.5 bg-sunk p-8 md:flex">
        {TICKETS.map((t) => (
          <div
            key={t.n}
            className={`max-w-[300px] rounded-xl bg-panel px-4 py-3.5 shadow-mise ${t.offset ? 'ml-10' : ''}`}
          >
            <div className="flex items-center justify-between">
              <b className="text-[22px] tracking-tight">#{t.n}</b>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${t.tone}`}>
                {t.status}
              </span>
            </div>
            <div className="text-sm text-mute">{t.detail}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
