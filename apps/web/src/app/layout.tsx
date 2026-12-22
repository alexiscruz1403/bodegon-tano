import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import type { Metadata, Viewport } from 'next';
import { type ReactNode } from 'react';
import { InstallScript } from '@/components/install/install-script';
import { ThemeScript } from '@/components/theme-script';
import { BRAND_NAME } from '@/lib/brand';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: BRAND_NAME, template: `%s | ${BRAND_NAME}` },
  description: 'Pedidos en el local, para retirar y online, con cocina en tiempo real.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f6f4' },
    { media: '(prefers-color-scheme: dark)', color: '#0f0f0f' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: el script de tema pone data-theme antes de hidratar.
    <html
      lang="es-AR"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
        <InstallScript />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
