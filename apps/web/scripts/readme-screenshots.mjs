// README images: the gallery in light and dark, and the demo GIF.
//   SEED_ALWAYS_OPEN=true pnpm db:seed && pnpm dev
//   node apps/web/scripts/readme-screenshots.mjs [gallery|gif] [baseUrl]
// Writes to .github/readme and .github/media. Uses the installed Chrome, like the e2e tests. It adds
// orders to the database it runs against: only for local development.
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// Next already installs sharp: no need for a dependency of its own.
const sharp = createRequire(createRequire(import.meta.url).resolve('next'))('sharp');

const only = process.argv[2] ?? 'all';
const BASE = process.argv[3] ?? 'http://localhost:3000';
const GITHUB = join(dirname(fileURLToPath(import.meta.url)), '../../../.github');
const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'demo-almacen-2026';
const MENU = '/r/bodegon-tano/palermo';
const SCREEN = '/pantalla/bodegon-tano/palermo';
const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };

if (!['localhost', '127.0.0.1'].includes(new URL(BASE).hostname)) {
  throw new Error('This script creates orders: run it only against a local server.');
}

// ── Pages ────────────────────────────────────────────────────────────────

async function open(browser, path, { viewport = DESKTOP, email, scale } = {}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale ?? (viewport === PHONE ? 2 : 1),
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    colorScheme: 'light',
  });
  // The Next dev badge is not part of the app.
  await context.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal { display: none !important; }';
      document.head.append(style);
    });
  });
  // The theme switch keeps its choice here (see lib/theme.ts).
  await context.addInitScript(() => localStorage.setItem('gastro-theme', 'light'));
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  if (email) {
    await page.goto(`${BASE}/login?next=${encodeURIComponent(path)}`);
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.waitForURL(`**${path}`);
  } else {
    await page.goto(`${BASE}${path}`);
  }
  return page;
}

async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
    const visible = [...document.images].filter((i) => i.getBoundingClientRect().top < innerHeight);
    await Promise.all(visible.map((i) => i.decode().catch(() => {})));
  });
  await page.waitForTimeout(500);
}

/** Saves the viewport in both themes. Switching in place avoids another login per theme. */
async function shoot(page, name) {
  for (const theme of ['light', 'dark']) {
    // Settled first: hydration would undo an earlier change.
    await settle(page);
    await page.evaluate((t) => {
      localStorage.setItem('gastro-theme', t);
      document.documentElement.setAttribute('data-theme', t);
      // Updates the switch in the sidebar.
      dispatchEvent(new StorageEvent('storage', { key: 'gastro-theme' }));
    }, theme);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(GITHUB, 'readme', `${name}-${theme}.png`) });
    console.log(`${name}-${theme}.png`);
  }
}

// ── Data: a busy service, made through the API like the screens do ───────

async function api(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

const STEPS = ['CONFIRMED', 'PREPARING', 'READY', 'DELIVERED'];

async function stageService() {
  const { accessToken: token, user } = await api('/auth/login', {
    method: 'POST',
    body: { email: 'admin@bodegontano.demo', password: PASSWORD },
  });
  const branchId = user.branches.find((b) => b.slug === 'palermo').id;
  const menu = await api(`/branches/${branchId}/menu`, { token });
  const products = menu.categories.flatMap((c) => c.products);
  const item = (name, quantity = 1, notes) => {
    const p = products.find((x) => x.name === name);
    if (!p) throw new Error(`"${name}" is not in the menu`);
    return {
      productId: p.id,
      variantId: (p.variants.find((v) => v.isDefault) ?? p.variants[0])?.id,
      modifierOptionIds: p.modifierGroups.flatMap((g) =>
        g.options
          .filter((o) => o.isAvailable)
          .slice(0, g.minSelect)
          .map((o) => o.id),
      ),
      quantity,
      notes,
    };
  };
  const advance = async (order, from, to) => {
    for (const status of STEPS.slice(STEPS.indexOf(from) + 1, STEPS.indexOf(to) + 1)) {
      await api(`/orders/${order.id}/status`, { token, method: 'PATCH', body: { status } });
    }
  };

  const areas = await api(`/branches/${branchId}/areas`, { token });
  const tables = areas[0].tables.filter((t) => t.status === 'AVAILABLE');
  const dineIn = [
    [[item('Bife de chorizo', 2), item('Vino de la casa'), item('Provoleta')], 'PREPARING'],
    [[item('Milanesa napolitana', 2, 'Una sin jamón'), item('Agua con gas 500 ml', 2)], 'READY'],
    [[item('Muzzarella'), item('Cerveza rubia tirada', 3)], 'CONFIRMED'],
    [[item('Omelette de jamón y queso'), item('Ñoquis de papa'), item('Vino blanco')], 'DELIVERED'],
    [[item('Asado de tira', 2), item('Chorizo criollo', 2)], 'PREPARING'],
  ];
  for (const [i, [items, status]] of dineIn.entries()) {
    // Every other table, so the floor plan mixes free and taken ones.
    const table = tables[i * 2];
    if (!table) break;
    await api(`/tables/${table.id}/sessions`, { token, method: 'POST', body: { guests: 2 + i } });
    const order = await api(`/branches/${branchId}/orders`, {
      token,
      method: 'POST',
      body: { type: 'DINE_IN', tableId: table.id, items },
    });
    await advance(order, 'CONFIRMED', status);
  }

  const takeaway = [
    ['Martín', [item('Lomito completo', 2), item('Papas fritas')], 'READY'],
    ['Carla', [item('Napolitana')], 'READY'],
    ['Julián', [item('Hamburguesa clásica', 2), item('Gaseosa cola 500 ml', 2)], 'PREPARING'],
    ['Paula', [item('Empanada de carne cortada a cuchillo', 6)], 'CONFIRMED'],
  ];
  for (const [customerName, items, status] of takeaway) {
    const order = await api(`/branches/${branchId}/orders`, {
      token,
      method: 'POST',
      body: { type: 'TAKEAWAY', customerName, items },
    });
    await advance(order, 'CONFIRMED', status);
  }

  // Online orders: two wait for the cashier and one is followed from the phone.
  const online = (customerName, items) =>
    api('/public/orders', {
      method: 'POST',
      body: { branchId, type: 'TAKEAWAY', customerName, customerPhone: '11 5555 0000', items },
    });
  await online('Sofía', [item('Fugazzeta rellena'), item('Limonada con menta y jengibre', 2)]);
  await online('Diego', [item('Choripán', 2), item('Cerveza rubia tirada')]);
  const followed = await online('Lucía', [item('Doble cheddar'), item('Gaseosa naranja 500 ml')]);
  const { data } = await api(`/branches/${branchId}/orders?status=PENDING`, { token });
  const row = data.find((o) => o.orderNumber === followed.orderNumber);
  await advance(row, undefined, 'PREPARING');
  return { areaId: areas[0].id, trackingToken: followed.trackingToken };
}

async function gallery(browser) {
  const { areaId, trackingToken } = await stageService();
  const jobs = [
    async () => shoot(await open(browser, MENU, { viewport: PHONE }), 'menu'),
    async () =>
      shoot(await open(browser, `/pedido/${trackingToken}`, { viewport: PHONE }), 'tracking'),
    async () => shoot(await open(browser, SCREEN), 'pickup'),
    async () => {
      const page = await open(browser, '/caja', { email: 'caja@bodegontano.demo' });
      await page.getByRole('button', { name: /Sofía/ }).first().click();
      await shoot(page, 'cashier');
    },
    async () =>
      shoot(await open(browser, '/cocina', { email: 'cocina@bodegontano.demo' }), 'kitchen'),
    async () => {
      const page = await open(browser, '/salon', { email: 'mozo@bodegontano.demo' });
      await page.getByText('Todas', { exact: true }).click();
      await page.getByRole('button', { name: /^Mesa 3, / }).click();
      await shoot(page, 'floor');
    },
    async () => {
      const page = await open(browser, '/admin', { email: 'admin@bodegontano.demo' });
      // Yesterday is a whole day of orders from the seed.
      await page.getByText('Ayer', { exact: true }).click();
      await shoot(page, 'dashboard');
      await page.goto(`${BASE}/admin/salones/${areaId}/editor`);
      await page
        .getByRole('button', { name: /^Mesa 1, / })
        .first()
        .click();
      await shoot(page, 'floor-editor');
    },
  ];
  // Two at a time: more would only slow down the dev server.
  const next = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  };
  await Promise.all([next(), next()]);
}

// ── GIF: one online order across the four screens ────────────────────────

const GIF = { width: 900, height: 600, caption: 44 };

async function gif(browser) {
  // From 1280 px the cashier shows the order beside the list instead of in a modal sheet.
  const viewport = { width: 1280, height: 791 };
  const customer = await open(browser, MENU, { viewport: { width: 400, height: 667 }, scale: 2 });
  const [cashier, cook, tv] = await Promise.all([
    open(browser, '/caja', { viewport, email: 'caja@bodegontano.demo' }),
    open(browser, '/cocina', { viewport, email: 'cocina@bodegontano.demo' }),
    open(browser, SCREEN, { viewport }),
  ]);
  const frames = [];
  const frame = async (page, caption, delay = 2200) => {
    await settle(page);
    const shot = await sharp(await page.screenshot())
      .resize({
        width: GIF.width,
        height: GIF.height - GIF.caption,
        fit: 'contain',
        background: '#e4e2dd',
      })
      .toBuffer();
    const text = Buffer.from(
      `<svg width="${GIF.width}" height="${GIF.caption}"><rect width="100%" height="100%" fill="#141414"/><text x="50%" y="28" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="600" fill="#fff">${caption}</text></svg>`,
    );
    const image = await sharp({
      create: { width: GIF.width, height: GIF.height, channels: 3, background: '#141414' },
    })
      .composite([
        { input: text, top: 0, left: 0 },
        { input: shot, top: GIF.caption, left: 0 },
      ])
      .png()
      .toBuffer();
    frames.push({ image, delay });
  };

  await frame(customer, 'Customer: opens the menu');
  await customer.getByRole('button', { name: /Fugazzeta rellena/ }).click();
  await frame(customer, 'Customer: picks a dish');
  await customer.getByRole('button', { name: /^Agregar/ }).click();
  await customer.getByRole('button', { name: /Ver pedido/ }).click();
  await customer.getByRole('link', { name: 'Continuar' }).click();
  await customer.getByLabel('Nombre').fill('Lucía');
  await customer.getByLabel('Teléfono').fill('11 5555 0000');
  await customer.getByRole('button', { name: 'Hacer el pedido' }).click();
  await customer.waitForURL('**/pedido/**');
  const heading = await customer.getByRole('heading', { level: 1 }).textContent();
  const n = Number(heading.replace('#', ''));
  const code = (await customer.getByText(/^[A-HJKMNP-Z2-9]{4}$/).textContent()).trim();
  // The "added to the order" toast has nothing to do with the tracking page.
  await customer.waitForTimeout(4000);
  await frame(customer, 'Customer: gets a number and a pickup code');

  await cashier.getByRole('button', { name: new RegExp(`#${n}\\b`) }).click();
  await frame(cashier, 'Cashier: the order shows up on its own');
  await cashier.getByRole('button', { name: 'Confirmar', exact: true }).click();

  const ticket = cook.getByRole('article', { name: `Pedido ${n}` });
  await ticket.getByRole('button', { name: /Empezar/ }).click();
  await ticket.getByRole('button', { name: /Listo/ }).waitFor();
  await frame(cook, 'Kitchen: starts preparing it');
  await frame(customer, 'Customer: follows it live');
  await ticket.getByRole('button', { name: /Listo/ }).click();
  await ticket.waitFor({ state: 'detached' });

  await tv
    .getByRole('region', { name: 'Listos para retirar' })
    .getByText(String(n), { exact: true })
    .waitFor();
  await frame(tv, 'Pickup screen: the number is called');
  await customer.getByText('¡Tu pedido está listo para retirar!').waitFor();
  await frame(customer, 'Customer: it is ready');

  await cashier.getByRole('button', { name: 'Entregar por código' }).click();
  await cashier.getByRole('textbox', { name: 'Número' }).fill(String(n));
  await cashier.getByRole('textbox', { name: 'Código' }).fill(code);
  await cashier.getByRole('button', { name: 'Buscar pedido' }).click();
  await cashier.getByRole('button', { name: 'Entregar', exact: true }).waitFor();
  await frame(cashier, 'Cashier: hands it over with the number and the code');
  await cashier.getByRole('button', { name: 'Entregar', exact: true }).click();
  await cashier.getByText(`Pedido #${n} entregado`).waitFor();
  await frame(customer, 'Customer: delivered', 3000);

  const info = await sharp(
    frames.map((f) => f.image),
    { join: { animated: true } },
  )
    .gif({ delay: frames.map((f) => f.delay), loop: 0, effort: 10, dither: 0 })
    .toFile(join(GITHUB, 'media', 'demo.gif'));
  console.log(`demo.gif: ${frames.length} frames, ${Math.round(info.size / 1024)} KB`);
}

async function main() {
  await mkdir(join(GITHUB, 'readme'), { recursive: true });
  await mkdir(join(GITHUB, 'media'), { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    if (only !== 'gif') await gallery(browser);
    if (only !== 'gallery') await gif(browser);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
