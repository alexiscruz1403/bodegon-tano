'use client';

import { useEffect } from 'react';
import { type InstallableApp, appIconPath } from '@/lib/app-manifest';
import { useServiceWorker } from '@/lib/install';

type Tag = ['link' | 'meta', Record<string, string>];

/**
 * Hace instalable la pantalla actual como `app`. Las etiquetas se agregan a mano al <head>: en
 * las páginas con streaming (loading.tsx) React las deja en el <body>, y ahí Chrome ignora el
 * manifest.
 */
export function AppHead({ app }: { app: InstallableApp }) {
  const { manifest, icon, shortName } = app;
  useServiceWorker();
  useEffect(() => {
    const tags: Tag[] = [
      ['link', { rel: 'manifest', href: manifest }],
      // iOS recorta sus propias esquinas: va a sangre, como el maskable.
      ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: appIconPath(icon, 180, true) }],
      ['meta', { name: 'mobile-web-app-capable', content: 'yes' }],
      ['meta', { name: 'apple-mobile-web-app-title', content: shortName }],
      [
        'meta',
        {
          name: 'apple-mobile-web-app-status-bar-style',
          content: icon === 'cocina' ? 'black-translucent' : 'default',
        },
      ],
    ];
    const elements = tags.map(([tag, attributes]) => {
      const el = document.createElement(tag);
      for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
      return el;
    });
    document.head.append(...elements);
    return () => elements.forEach((el) => el.remove());
  }, [manifest, icon, shortName]);
  return null;
}
