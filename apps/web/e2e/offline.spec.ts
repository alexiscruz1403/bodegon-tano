import { type APIRequestContext, type Page, expect, request, test } from '@playwright/test';
import { E2E } from '../playwright.config';
import { PASSWORD, staff } from './staff';

/**
 * Uso sin conexión: las pantallas se abren igual, lo que se puede diferir queda en cola y se envía
 * solo al volver, y lo que no, se bloquea sin perder lo cargado.
 */

const MENU = '/r/bodegon-tano/palermo';
const PRODUCT = 'Agua con gas 500 ml';
const PHONE = { viewport: { width: 390, height: 844 } };

let api: APIRequestContext;
let headers: Record<string, string>;
let branchId: string;

test.beforeAll(async () => {
  api = await request.newContext({ baseURL: E2E.API_URL });
  const login = await api.post('/api/v1/auth/login', {
    data: { email: 'admin@bodegontano.demo', password: PASSWORD },
  });
  const { accessToken, user } = (await login.json()) as {
    accessToken: string;
    user: { branches: { id: string; slug: string }[] };
  };
  headers = { Authorization: `Bearer ${accessToken}` };
  branchId = user.branches.find((b) => b.slug === 'palermo')!.id;
});
test.afterAll(() => api.dispose());

const get = async <T>(path: string) =>
  (await (await api.get(`/api/v1${path}`, { headers })).json()) as T;

/** Pedido para llevar, cargado por el personal: nace confirmado. */
async function createOrder() {
  const menu = await get<{ categories: { products: { id: string; name: string }[] }[] }>(
    `/branches/${branchId}/menu`,
  );
  const product = menu.categories.flatMap((c) => c.products).find((p) => p.name === PRODUCT)!;
  const res = await api.post(`/api/v1/branches/${branchId}/orders`, {
    headers,
    data: { type: 'TAKEAWAY', items: [{ productId: product.id, quantity: 1 }] },
  });
  expect(res.status()).toBe(201);
  return (await res.json()) as { id: string; orderNumber: number };
}

/** El service worker ya guardó la pantalla, y los datos se escribieron en el dispositivo. */
async function saved(page: Page, path: string) {
  await expect
    .poll(
      () =>
        page.evaluate(
          async (p) => Boolean(await (await caches.open('gastro-pages-v1')).match(p)),
          path,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.waitForTimeout(3_000);
}

const cut = async (page: Page) => {
  await page.context().setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
};
const restore = async (page: Page) => {
  await page.context().setOffline(false);
  await expect(page.getByText('Sin conexión', { exact: true })).toHaveCount(0);
};

test('cocina: recarga sin conexión, prepara un pedido y se sincroniza al volver', async ({
  browser,
}, info) => {
  const order = await createOrder();
  const cook = await staff(browser, 'cocina@bodegontano.demo', '/cocina');
  const ticket = cook.getByRole('article', { name: `Pedido ${order.orderNumber}` });
  await expect(ticket).toBeVisible();
  await saved(cook, '/cocina');

  await cut(cook);
  await cook.reload();
  await expect(cook.getByText('Sin conexión', { exact: true })).toBeVisible();
  await expect(cook.getByText(/^Mostrando datos de las/)).toBeVisible();
  await ticket.getByRole('button', { name: /Empezar/ }).click();
  await expect(ticket).toContainText('Sin enviar');
  await cook.screenshot({ path: info.outputPath('cocina.png') });
  await cook.waitForTimeout(2_000);
  await ticket.getByRole('button', { name: /Listo/ }).click();
  await expect(ticket).toHaveCount(0);
  await expect(cook.getByText('2 cambios sin enviar')).toBeVisible();

  await restore(cook);
  await expect(cook.getByText('Conexión recuperada, 2 cambios enviados')).toBeVisible();
  const synced = await get<{ status: string; preparingAt: string; readyAt: string }>(
    `/orders/${order.id}`,
  );
  expect(synced.status).toBe('READY');
  // Conserva lo que tardó de verdad, no el instante en que se envió.
  expect(Date.parse(synced.readyAt) - Date.parse(synced.preparingAt)).toBeGreaterThan(900);
});

test('caja: un cobro sin conexión que otro ya registró queda para revisar', async ({
  browser,
}, info) => {
  const order = await createOrder();
  const cashier = await staff(browser, 'caja@bodegontano.demo', '/caja');
  const row = cashier.getByRole('button', { name: new RegExp(`#${order.orderNumber}\\b`) });
  await row.click();
  await expect(cashier.getByRole('button', { name: 'Registrar cobro' })).toBeVisible();

  await cut(cashier);
  await expect(cashier.getByRole('button', { name: 'Modificar ítems' })).toBeDisabled();
  await cashier.getByRole('button', { name: 'Registrar cobro' }).click();
  await cashier.getByRole('dialog').getByRole('button', { name: 'Registrar cobro' }).click();
  await expect(cashier.getByText(/guardado, se envía al volver la conexión/)).toBeVisible();
  await expect(cashier.getByText(/^Cobrado, efectivo/)).toBeVisible();
  await cashier.screenshot({ path: info.outputPath('caja.png') });

  const paid = await api.post(`/api/v1/orders/${order.id}/payment`, {
    headers,
    data: { method: 'TRANSFER' },
  });
  expect(paid.ok()).toBe(true);

  await restore(cashier);
  await expect(cashier.getByText('1 cambio para revisar')).toBeVisible();
  await expect(cashier.getByText(/^Cobrado, transferencia/)).toBeVisible();
  await cashier.getByRole('button', { name: 'Revisar' }).click();
  await expect(cashier.getByText('Ya se cobró con otro medio de pago.')).toBeVisible();
  await cashier.screenshot({ path: info.outputPath('revisar.png') });
  await cashier.getByRole('button', { name: 'Descartar' }).click();
  await expect(cashier.getByText('1 cambio para revisar')).toHaveCount(0);
});

test('mostrador: el ticket sobrevive a una recarga y se envía al volver', async ({ browser }) => {
  const page = await staff(browser, 'caja@bodegontano.demo', '/caja');
  await saved(page, '/caja/nuevo');
  page.on('dialog', (d) => void d.accept());

  // También navega sin conexión: la abre el service worker.
  await cut(page);
  await page.getByRole('link', { name: 'Nuevo pedido' }).click();
  await page.waitForURL('**/caja/nuevo');
  await page.getByRole('button', { name: new RegExp(PRODUCT) }).click();
  await page.getByLabel(/^Nombre/).fill('Ramiro');
  await expect(page.getByRole('button', { name: 'Esperando conexión' })).toBeDisabled();
  await page.reload();
  await expect(page.getByLabel(/^Nombre/)).toHaveValue('Ramiro');

  await restore(page);
  await page.getByRole('button', { name: 'Enviar a cocina' }).click();
  await expect(page.getByText(/Pedido #\d+ enviado a cocina/)).toBeVisible();
  await page.goto('/caja/nuevo');
  await expect(page.getByLabel(/^Nombre/)).toHaveValue('');
});

test('una pantalla sin guardar avisa y se abre sola al volver', async ({ browser }) => {
  const page = await staff(browser, 'caja@bodegontano.demo', '/caja');
  await saved(page, '/caja');
  await cut(page);
  await page.goto('/pedidos/6f9619ff-8b86-4d01-b42d-00cf4fc964ff');
  await expect(page.getByText('Esta pantalla no está guardada')).toBeVisible();
  await restore(page);
  await expect(page.getByRole('link', { name: 'Pedidos' }).first()).toBeVisible();
});

test('salir sin conexión cierra la sesión también en el servidor', async ({ browser }) => {
  const page = await staff(browser, 'caja@bodegontano.demo', '/caja');
  await saved(page, '/login');
  await cut(page);
  await page.getByRole('button', { name: 'Salir' }).click();
  await page.waitForURL('**/login**');
  await restore(page);
  await expect
    .poll(async () => (await page.context().cookies()).some((c) => c.name.includes('refresh')))
    .toBe(false);
  await page.goto('/caja');
  await expect(page).toHaveURL(/\/login/);
});

test('cliente: la carta abre sin conexión y el pedido espera sin enviarse solo', async ({
  browser,
}, info) => {
  const page = await (await browser.newContext(PHONE)).newPage();
  page.on('dialog', (d) => void d.accept());
  await page.goto(MENU);
  await saved(page, MENU);
  await saved(page, `${MENU}/checkout`);
  const total = async () =>
    (await get<{ meta: { total: number } }>(`/branches/${branchId}/orders`)).meta.total;
  const before = await total();

  await cut(page);
  await page.reload();
  await page.getByRole('button', { name: new RegExp(PRODUCT) }).click();
  await page.getByRole('button', { name: /^Agregar/ }).click();
  await page.screenshot({ path: info.outputPath('carta.png') });
  await page.getByRole('button', { name: /Ver pedido/ }).click();
  await page.getByRole('link', { name: 'Continuar' }).click();
  await page.getByLabel('Nombre').fill('Lucía');
  await page.getByLabel('Teléfono').fill('11 5555 0000');
  await expect(page.getByRole('button', { name: 'Esperando conexión' })).toBeDisabled();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: info.outputPath('checkout-oscuro.png') });

  await restore(page);
  await page.waitForTimeout(1_500);
  expect(await total()).toBe(before);
  await expect(page.getByLabel('Nombre')).toHaveValue('Lucía');
  await page.getByRole('button', { name: 'Hacer el pedido' }).click();
  await page.waitForURL('**/pedido/**');
  expect(await total()).toBe(before + 1);
});
