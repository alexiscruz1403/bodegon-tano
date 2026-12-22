import { type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

export const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'demo-almacen-2026';

/** Inicia sesión en un contexto propio y espera en la pantalla `home`. */
export async function staff(
  browser: Browser,
  email: string,
  home: string,
  options?: BrowserContextOptions,
): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage();
  await page.goto(`/login?next=${encodeURIComponent(home)}`);
  // Con varias pantallas abiertas la hidratación tarda: un clic antes no envía el formulario.
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL(`**${home}`);
  return page;
}
