import { type Page, expect, test } from '@playwright/test';
import { staff } from './staff';

/**
 * Celular (375 px, táctil): administración sin desborde y editor del plano que se puede desplazar.
 * Y el aviso de cambios sin guardar con el navegador real (links, atrás y recargar).
 */

const PHONE = { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true };
const ADMIN = 'admin@almacentano.demo';
const TITLE = 'Tenés cambios sin guardar';

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('usuarios y salones: tarjetas sin desborde en el celular', async ({ browser }) => {
  const page = await staff(browser, ADMIN, '/admin/usuarios', PHONE);
  await expect(page.getByRole('button', { name: 'Editar a Diego Paz' })).toBeVisible();
  await expect(page.getByRole('table')).toBeHidden();
  expect(await overflow(page)).toBe(0);

  await page.goto('/admin/salones');
  await expect(page.getByRole('link', { name: 'Editar plano' }).first()).toBeVisible();
  await expect(page.getByRole('table')).toBeHidden();
  expect(await overflow(page)).toBe(0);
});

test('editor del plano: el dedo desplaza, un toque elige y recién ahí se arrastra', async ({
  browser,
}) => {
  const page = await staff(browser, ADMIN, '/admin/salones', PHONE);
  await page.getByRole('link', { name: 'Editar plano' }).first().click();
  const tile = page.getByRole('button', { name: /^Mesa 1, / });
  await expect(tile).toBeVisible();
  await tile.scrollIntoViewIfNeeded();
  const cdp = await page.context().newCDPSession(page);
  const center = async () => {
    const box = (await tile.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  // Deslizar arrancando sobre una mesa sin elegir mueve el lienzo, no la mesa.
  const swipe = async (dx: number, dy: number) => {
    const from = await center();
    const touch = (type: 'touchStart' | 'touchMove', step: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: [{ x: from.x + dx * step, y: from.y + dy * step }],
      });
    await touch('touchStart', 0);
    for (const step of [0.15, 0.3, 0.45, 0.6, 0.8, 1]) await touch('touchMove', step);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const before = await center();
  await swipe(-80, 0);
  await expect.poll(async () => Math.round((await center()).x)).toBeLessThan(before.x - 30);
  await expect(page.getByText('Guardado', { exact: true })).toBeVisible();

  // Un toque la elige; arrastrarla la mueve.
  await tile.tap();
  await expect(page.getByRole('button', { name: 'Editar mesa' })).toBeVisible();
  await swipe(0, 40);
  await expect(page.getByText('Cambios sin guardar')).toBeVisible();

  // Las propiedades se abren en un panel.
  // Chrome descarta un toque pegado al fin de un arrastre: se reintenta, como haría una persona.
  await expect(async () => {
    await page.getByRole('button', { name: 'Editar mesa' }).tap({ timeout: 1000 });
    await expect(page.getByRole('dialog').getByLabel('Capacidad')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Salones' }).tap();
  const warning = page.getByRole('alertdialog', { name: TITLE });
  await expect(warning).toContainText('Moviste 1 mesa');
  await warning.getByRole('button', { name: 'Salir sin guardar' }).tap();
  await page.waitForURL('**/admin/salones');
});

test('horarios: avisa al ir a otra sección, volver atrás y recargar', async ({ browser }) => {
  const page = await staff(browser, ADMIN, '/admin/sucursales');
  await page.getByRole('link', { name: 'Horarios' }).first().click();
  await expect(page.getByRole('heading', { name: /^Horarios de/ })).toBeVisible();
  await page.getByRole('switch', { name: 'Abre el lunes' }).click();
  const warning = page.getByRole('alertdialog', { name: TITLE });
  const cancel = async () => {
    await expect(warning).toBeVisible();
    await warning.getByRole('button', { name: 'Cancelar' }).click();
    await expect(warning).toBeHidden();
    await expect(page.getByRole('button', { name: 'Descartar cambios' })).toBeVisible();
  };

  await page.getByRole('link', { name: 'Usuarios' }).click();
  await cancel();
  await page.keyboard.press('F5');
  await cancel();
  await page.evaluate(() => history.back());
  await cancel();

  await page.getByRole('link', { name: 'Usuarios' }).click();
  await warning.getByRole('button', { name: 'Salir sin guardar' }).click();
  await page.waitForURL('**/admin/usuarios');
});

test('el mozo de Belgrano entra a su salón', async ({ browser }) => {
  const page = await staff(browser, 'mozo.belgrano@almacentano.demo', '/salon');
  await expect(page.getByText('Sucursal Belgrano').filter({ visible: true })).toBeVisible();
});
