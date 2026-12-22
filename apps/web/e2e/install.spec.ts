import { type Page, expect, request, test } from '@playwright/test';
import { E2E } from '../playwright.config';
import { PASSWORD, staff } from './staff';

/** Apps instalables: cada rol y cada sucursal enlaza su manifest, y el banner la ofrece. */

const MENU = '/r/bodegon-tano/palermo';
const PHONE = { viewport: { width: 390, height: 844 } };

/** Chrome valida el manifest y sus íconos; devuelve el manifest que leyó. */
async function readApp(page: Page, manifest: string) {
  await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute('href', manifest);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  const cdp = await page.context().newCDPSession(page);
  const { errors, data } = await cdp.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Los contextos de Playwright son de incógnito: es lo único que Chrome puede objetar.
  expect(installabilityErrors.map((e) => e.errorId).filter((e) => e !== 'in-incognito')).toEqual(
    [],
  );
  const parsed = JSON.parse(data!) as { name: string; start_url: string; icons: { src: string }[] };
  for (const icon of parsed.icons) {
    const res = await page.request.get(icon.src);
    expect(res.headers()['content-type']).toBe('image/png');
  }
  return parsed;
}

/** En incógnito Chrome no ofrece instalar: se simula su evento. */
async function offerInstall(page: Page) {
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.dispatchEvent(Object.assign(event, { prompt: () => Promise.resolve() }));
  });
  const banner = page.getByRole('region', { name: 'Instalar la app' });
  await expect(banner).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  return banner;
}

for (const { email, home, icon, name } of [
  { email: 'admin', home: '/admin', icon: 'admin', name: 'Bodegón Tano Administración' },
  { email: 'caja', home: '/caja', icon: 'caja', name: 'Bodegón Tano Caja' },
  { email: 'mozo', home: '/salon', icon: 'salon', name: 'Bodegón Tano Salón' },
  { email: 'cocina', home: '/cocina', icon: 'cocina', name: 'Bodegón Tano Cocina' },
]) {
  test(`${name} se puede instalar`, async ({ browser }, info) => {
    const page = await staff(browser, `${email}@bodegontano.demo`, home, PHONE);
    const app = await readApp(page, `/apps/${icon}/app.webmanifest`);
    expect(app).toMatchObject({ name, start_url: home });

    const banner = await offerInstall(page);
    await expect(banner).toContainText(`Instalá ${name}`);
    await page.screenshot({ path: info.outputPath('claro.png') });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: info.outputPath('oscuro.png') });

    // Cerrado no vuelve al recargar, pero el menú lo sigue ofreciendo.
    await banner.getByRole('button', { name: 'Cerrar el aviso de instalación' }).click();
    await expect(banner).toHaveCount(0);
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await expect(page.getByRole('button', { name: 'Instalar app' })).toBeVisible();
  });
}

test('la carta se instala por sucursal, también desde la mesa y el seguimiento', async ({
  browser,
}, info) => {
  const api = await request.newContext({ baseURL: E2E.API_URL });
  const login = await api.post('/api/v1/auth/login', {
    data: { email: 'admin@bodegontano.demo', password: PASSWORD },
  });
  const { accessToken, user } = (await login.json()) as {
    accessToken: string;
    user: { branches: { id: string; slug: string }[] };
  };
  const branchId = user.branches.find((b) => b.slug === 'palermo')!.id;
  const areas = (await (
    await api.get(`/api/v1/branches/${branchId}/areas`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  ).json()) as { tables: { label: string; qrToken: string }[] }[];
  const table = areas[0]!.tables[0]!;
  const manifest = `${MENU}/app.webmanifest`;

  const page = await (await browser.newContext(PHONE)).newPage();
  await page.goto(`/m/${table.qrToken}`);
  const app = await readApp(page, manifest);
  expect(app).toMatchObject({ name: 'Bodegón Tano Palermo', start_url: `${MENU}?app=1` });
  await expect(page.getByText(`Mesa ${table.label}`, { exact: true })).toBeVisible();
  await offerInstall(page);
  await page.screenshot({ path: info.outputPath('mesa.png') });

  // Desde el ícono abre la carta sin la mesa.
  await page.goto(app.start_url);
  await expect(page.getByText('Para retirar', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${MENU}$`));

  await page.getByRole('button', { name: /Agua con gas 500 ml/ }).click();
  await page.getByRole('button', { name: /^Agregar/ }).click();
  await page.getByRole('button', { name: /Ver pedido/ }).click();
  await page.getByRole('link', { name: 'Continuar' }).click();
  await page.getByLabel('Nombre').fill('Lucía');
  await readApp(page, manifest);
  await page.getByLabel('Teléfono').fill('11 5555 0000');
  await page.getByRole('button', { name: 'Hacer el pedido' }).click();
  await page.waitForURL('**/pedido/**');
  await readApp(page, manifest);
  await offerInstall(page);
  await page.screenshot({ path: info.outputPath('seguimiento.png'), fullPage: true });
  await page.getByRole('link', { name: 'Volver a la carta' }).click();
  await expect(page).toHaveURL(new RegExp(`${MENU}$`));
});
