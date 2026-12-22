import { type Browser, type Page, expect, request, test } from '@playwright/test';
import { E2E } from '../playwright.config';

/**
 * Flujo principal del MVP con varias pantallas abiertas a la vez, como en el local: el cliente
 * desde el celular, la caja, la cocina y la TV de retiro. Nada se recarga: todo llega por socket.
 */

const MENU = '/r/bodegon-tano/palermo';
const SCREEN = '/pantalla/bodegon-tano/palermo';
const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'demo-almacen-2026';
const PRODUCT = 'Agua con gas 500 ml';

async function staff(browser: Browser, email: string, home: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/login?next=${encodeURIComponent(home)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL(`**${home}`);
  return page;
}

/** Arma el carrito con un producto y envía el pedido. Devuelve número y código. */
async function placeOrder(page: Page, submit: string, takeaway = true) {
  await page.getByRole('button', { name: new RegExp(PRODUCT) }).click();
  await page.getByRole('button', { name: /^Agregar/ }).click();
  await page.getByRole('button', { name: /Ver pedido/ }).click();
  await page.getByRole('link', { name: 'Continuar' }).click();
  if (takeaway) {
    await page.getByLabel('Nombre').fill('Lucía');
    await page.getByLabel('Teléfono').fill('11 5555 0000');
  }
  await page.getByRole('button', { name: submit }).click();
  await page.waitForURL('**/pedido/**');
  const heading = await page.getByRole('heading', { level: 1 }).textContent();
  const number = Number(heading?.replace('#', ''));
  expect(number).toBeGreaterThan(0);
  return number;
}

const ticket = (page: Page, n: number) => page.getByRole('article', { name: `Pedido ${n}` });

test('pedido online: caja confirma, cocina prepara y se retira con número y código', async ({
  browser,
}) => {
  const customer = await (await browser.newContext()).newPage();
  const cashier = await staff(browser, 'caja@bodegontano.demo', '/caja');
  const cook = await staff(browser, 'cocina@bodegontano.demo', '/cocina');
  const tv = await (await browser.newContext()).newPage();
  await tv.goto(SCREEN);
  await expect(cook.getByText('En vivo')).toBeVisible();
  await expect(cashier.getByText('En vivo')).toBeVisible();

  // Cliente: carta, carrito y pedido para retirar.
  await customer.goto(MENU);
  const n = await placeOrder(customer, 'Hacer el pedido');
  const code = (await customer.getByText(/^[A-HJKMNP-Z2-9]{4}$/).textContent())!.trim();

  // Caja: el pedido aparece solo y se confirma.
  const row = cashier.getByRole('button', { name: new RegExp(`#${n}\\b`) });
  await row.click();
  await cashier.getByRole('button', { name: 'Confirmar', exact: true }).click();

  // Cocina: el ticket llega sin recargar; empieza y termina.
  await expect(ticket(cook, n)).toBeVisible();
  await expect(tv.getByRole('region', { name: 'En preparación' })).toContainText(String(n));
  await ticket(cook, n)
    .getByRole('button', { name: /Empezar/ })
    .click();
  await expect(ticket(cook, n).getByRole('button', { name: /Listo/ })).toBeVisible();
  await expect(customer.getByText('(estado actual)').locator('..')).toContainText('En preparación');
  await ticket(cook, n).getByRole('button', { name: /Listo/ }).click();
  await expect(ticket(cook, n)).toHaveCount(0);

  // TV y cliente se enteran en vivo.
  await expect(tv.getByRole('region', { name: 'Listos para retirar' })).toContainText(String(n));
  await expect(customer.getByText('¡Tu pedido está listo para retirar!')).toBeVisible();

  // Mostrador: entrega con número y código; primero un código equivocado.
  await cashier.getByRole('button', { name: 'Entregar por código' }).click();
  await cashier.getByRole('textbox', { name: 'Número' }).fill(String(n));
  await cashier.getByRole('textbox', { name: 'Código' }).fill(code === 'ZZZZ' ? 'YYYY' : 'ZZZZ');
  await cashier.getByRole('button', { name: 'Buscar pedido' }).click();
  await expect(cashier.getByRole('alert')).toContainText('no coincide');
  await cashier.getByRole('textbox', { name: 'Código' }).fill(code);
  await cashier.getByRole('button', { name: 'Buscar pedido' }).click();
  await cashier.getByRole('button', { name: 'Entregar', exact: true }).click();
  await expect(cashier.getByText(`Pedido #${n} entregado`)).toBeVisible();

  await expect(customer.getByText('(estado actual)').locator('..')).toContainText('Entregado');
  await expect(tv.getByRole('region', { name: 'Listos para retirar' })).not.toContainText(
    String(n),
  );
});

test('pedido desde el QR de la mesa llega a la cocina', async ({ browser }) => {
  // El QR de una mesa sembrada, como lo vería el admin.
  const api = await request.newContext({ baseURL: E2E.API_URL });
  const login = await api.post('/api/v1/auth/login', {
    data: { email: 'admin@bodegontano.demo', password: PASSWORD },
  });
  const { accessToken, user } = (await login.json()) as {
    accessToken: string;
    user: { branches: { id: string; slug: string }[] };
  };
  const headers = { Authorization: `Bearer ${accessToken}` };
  const branchId = user.branches.find((b) => b.slug === 'palermo')!.id;
  const areas = (await (
    await api.get(`/api/v1/branches/${branchId}/areas`, { headers })
  ).json()) as { tables: { label: string; qrToken: string }[] }[];
  const table = areas[0]!.tables[0]!;

  const cook = await staff(browser, 'cocina@bodegontano.demo', '/cocina');
  const customer = await (await browser.newContext()).newPage();
  await customer.goto(`/m/${table.qrToken}`);
  const n = await placeOrder(customer, 'Enviar pedido a la cocina', false);
  await expect(customer.getByText(`Mesa ${table.label}`)).toBeVisible();

  // Lo confirma la caja (por API, para no repetir el paso de arriba).
  const orders = (await (
    await api.get(`/api/v1/branches/${branchId}/orders?status=PENDING`, { headers })
  ).json()) as { data: { id: string; orderNumber: number }[] };
  const order = orders.data.find((o) => o.orderNumber === n)!;
  await api.patch(`/api/v1/orders/${order.id}/status`, {
    headers,
    data: { status: 'CONFIRMED' },
  });

  await expect(ticket(cook, n)).toContainText(`Mesa ${table.label}`);
  await ticket(cook, n)
    .getByRole('button', { name: /Empezar/ })
    .click();
  await ticket(cook, n).getByRole('button', { name: /Listo/ }).click();
  await expect(customer.getByText('¡Tu pedido está listo!')).toBeVisible();
  await api.dispose();
});
