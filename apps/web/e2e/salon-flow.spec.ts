import {
  type APIRequestContext,
  type Browser,
  type Page,
  expect,
  request,
  test,
} from '@playwright/test';
import { E2E } from '../playwright.config';

/**
 * Salón en vivo: el mozo abre una mesa suya, carga un pedido, la cocina lo termina ítem por ítem y
 * el mozo lo ve listo sin recargar, lo entrega y cierra la mesa (sin cobrar: cobra la caja). La
 * caja cierra otra mesa registrando el cobro. Y el editor del plano guarda.
 */

const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'demo-almacen-2026';
const PRODUCT = 'Agua con gas 500 ml';
// La mesa 2 es del mozo demo en el seed (la 1 la usa el pedido por QR de order-flow).
const TABLE = '2';

async function staff(browser: Browser, email: string, home: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/login?next=${encodeURIComponent(home)}`);
  // Con varias pantallas abiertas la hidratación tarda: un clic antes no envía el formulario.
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(`**${home}`);
  return page;
}

async function adminApi() {
  const api = await request.newContext({ baseURL: E2E.API_URL });
  const login = await api.post('/api/v1/auth/login', {
    data: { email: 'admin@almacentano.demo', password: PASSWORD },
  });
  const { accessToken, user } = (await login.json()) as {
    accessToken: string;
    user: { branches: { id: string; slug: string }[] };
  };
  return {
    api,
    headers: { Authorization: `Bearer ${accessToken}` },
    branchId: user.branches.find((b) => b.slug === 'palermo')!.id,
  };
}

type Area = { id: string; tables: { id: string; label: string; posX: number; posY: number }[] };

async function areas(api: APIRequestContext, branchId: string, headers: Record<string, string>) {
  return (await (
    await api.get(`/api/v1/branches/${branchId}/areas`, { headers })
  ).json()) as Area[];
}

const tile = (page: Page, label: string) =>
  page.getByRole('button', { name: new RegExp(`^Mesa ${label}, `) });

test('mozo: abre su mesa, pide, ve el pedido listo en vivo, entrega y cierra', async ({
  browser,
}) => {
  const waiter = await staff(browser, 'mozo@almacentano.demo', '/salon');
  const cook = await staff(browser, 'cocina@almacentano.demo', '/cocina');
  await expect(waiter.getByText('En vivo')).toBeVisible();
  await expect(cook.getByText('En vivo')).toBeVisible();

  // Abrir la mesa desde el plano.
  await tile(waiter, TABLE).click();
  await waiter.getByRole('button', { name: 'Abrir mesa', exact: true }).click();
  await waiter.getByRole('dialog').getByRole('button', { name: 'Abrir mesa' }).click();
  await expect(tile(waiter, TABLE)).toHaveAccessibleName(/ocupada, tuya/);

  // Pedido para la mesa: nace confirmado y vuelve a la mesa.
  await waiter.getByRole('link', { name: 'Agregar pedido' }).click();
  await expect(waiter.getByRole('heading', { name: `Pedido para la mesa ${TABLE}` })).toBeVisible();
  await waiter.getByRole('button', { name: new RegExp(PRODUCT) }).click();
  await waiter.getByRole('button', { name: 'Enviar a cocina' }).click();
  const sent = await waiter.getByText(/Pedido #\d+ enviado a cocina/).textContent();
  const n = Number(sent!.match(/#(\d+)/)![1]);
  await waiter.waitForURL(/\/salon\/mesa\/[^/]+$/);
  await expect(waiter.getByRole('list', { name: 'Pedidos de la mesa' })).toContainText(`#${n}`);

  // Cocina: el ticket llega con la mesa y se termina tocando el ítem (pendiente, preparando, listo).
  const ticket = cook.getByRole('article', { name: `Pedido ${n}` });
  await expect(ticket).toContainText(`Mesa ${TABLE}`);
  await ticket.getByRole('button', { name: `1 ${PRODUCT}: Pendiente` }).click();
  await expect(ticket).toContainText('en preparación');
  await ticket.getByRole('button', { name: `1 ${PRODUCT}: En preparación` }).click();
  await expect(ticket).toBeHidden();

  // Mozo: en el plano aparece "listo para llevar" sin recargar.
  await waiter.getByRole('link', { name: 'Volver al salón' }).click();
  await expect(tile(waiter, TABLE)).toHaveAccessibleName(/1 listo para llevar/);

  // Cerrar está bloqueado hasta entregar.
  await tile(waiter, TABLE).click();
  await waiter.getByRole('button', { name: 'Cerrar mesa' }).click();
  await expect(waiter.getByRole('alertdialog')).toContainText(`Falta entregar el pedido #${n}`);
  await waiter.getByRole('button', { name: 'Entendido' }).click();

  await waiter.getByRole('button', { name: 'Marcar entregado' }).click();
  await expect(waiter.getByText(`Pedido #${n} entregado`)).toBeVisible();
  await waiter.getByRole('button', { name: 'Cerrar mesa' }).click();
  const close = waiter.getByRole('alertdialog');
  // El mozo no registra cobros: ve lo pendiente, pero cierra sin cobrar.
  await expect(close).toContainText('Sin cobrar');
  await expect(close.getByLabel('Registrar cobro ahora')).toHaveCount(0);
  await close.getByRole('button', { name: 'Cerrar mesa' }).click();
  await expect(tile(waiter, TABLE)).toHaveAccessibleName(/libre/);
});

test('caja: cierra una mesa registrando el cobro', async ({ browser }) => {
  const CASH_TABLE = '5';
  const { api, headers, branchId } = await adminApi();
  const table = (await areas(api, branchId, headers))
    .flatMap((a) => a.tables)
    .find((t) => t.label === CASH_TABLE)!;
  const menu = (await (await api.get(`/api/v1/branches/${branchId}/menu`, { headers })).json()) as {
    categories: { products: { id: string; name: string }[] }[];
  };
  const product = menu.categories.flatMap((c) => c.products).find((p) => p.name === PRODUCT)!;

  // Mesa abierta con un pedido entregado y sin cobrar.
  expect(
    (await api.post(`/api/v1/tables/${table.id}/sessions`, { headers, data: { guests: 2 } })).ok(),
  ).toBe(true);
  const order = (await (
    await api.post(`/api/v1/branches/${branchId}/orders`, {
      headers,
      data: {
        type: 'DINE_IN',
        tableId: table.id,
        items: [{ productId: product.id, quantity: 2, modifierOptionIds: [] }],
      },
    })
  ).json()) as { id: string; orderNumber: number };
  for (const status of ['PREPARING', 'READY', 'DELIVERED']) {
    const res = await api.patch(`/api/v1/orders/${order.id}/status`, { headers, data: { status } });
    expect(res.ok()).toBe(true);
  }

  // Entregado y sin cobrar: sigue en caja, en "Por cobrar".
  const cashier = await staff(browser, 'caja@almacentano.demo', '/caja');
  await cashier.getByRole('button', { name: /^Por cobrar/ }).click();
  const row = cashier.getByRole('button', { name: new RegExp(`^#${order.orderNumber} `) });
  await expect(row).toContainText('Sin cobrar');

  await cashier.goto('/salon');
  await tile(cashier, CASH_TABLE).click();
  await cashier.getByRole('button', { name: 'Cerrar mesa' }).click();
  const close = cashier.getByRole('alertdialog');
  await expect(close).toContainText('Sin cobrar');
  await expect(close.getByLabel('Registrar cobro ahora')).toBeChecked();
  await close.getByText('Tarjeta').click();
  await close.getByRole('button', { name: 'Cobrar y cerrar' }).click();
  await expect(tile(cashier, CASH_TABLE)).toHaveAccessibleName(/libre/);

  const paid = (await (await api.get(`/api/v1/orders/${order.id}`, { headers })).json()) as {
    paymentStatus: string;
    paymentMethod: string;
  };
  expect(paid).toMatchObject({ paymentStatus: 'PAID', paymentMethod: 'CARD' });

  // Cobrado y entregado: ya no está en caja.
  await cashier.goto('/caja');
  await cashier.getByRole('button', { name: /^Por cobrar/ }).click();
  await expect(row).toHaveCount(0);
  await api.dispose();
});

test('editor del plano: mover una mesa con el teclado y guardar', async ({ browser }) => {
  const { api, headers, branchId } = await adminApi();
  const [area] = await areas(api, branchId, headers);
  const before = area!.tables.find((t) => t.label === '4')!;

  const admin = await staff(browser, 'admin@almacentano.demo', '/admin/salones');
  await admin.goto(`/admin/salones/${area!.id}/editor`);
  const table = admin.getByRole('button', { name: /^Mesa 4, / });
  await table.focus();
  await admin.keyboard.press('ArrowDown');
  await admin.keyboard.press('ArrowDown');
  await expect(admin.getByText('Cambios sin guardar')).toBeVisible();
  await admin.getByRole('button', { name: 'Guardar plano' }).click();
  await expect(admin.getByText('Guardado', { exact: true })).toBeVisible();

  const after = (await areas(api, branchId, headers))[0]!.tables.find((t) => t.label === '4')!;
  expect(after.posY).toBe(before.posY + 20);
  expect(after.posX).toBe(before.posX);
  await api.dispose();
});
