import type request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Seeded,
  type TestContext,
  createTestApp,
  seedRestaurant,
  wipeRestaurant,
} from './fixtures';

const SLUG = 'e2e-floor';

describe('mesas, QR y subidas (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;

  beforeAll(async () => {
    ctx = await createTestApp();
    s = await seedRestaurant(ctx, SLUG);
  });

  afterAll(async () => {
    await wipeRestaurant(ctx.prisma, SLUG);
    await ctx.app.close();
  });

  it('alta, edición, baja y reactivación de mesas', async () => {
    const { http } = ctx;
    const t10 = await http
      .post(`/api/v1/areas/${s.areaId}/tables`)
      .set(s.as.ADMIN)
      .send({ label: '10', capacity: 4 })
      .expect(201);
    expect(t10.body.qrToken).toMatch(/^[\w-]{16}$/);
    await http
      .post(`/api/v1/areas/${s.areaId}/tables`)
      .set(s.as.ADMIN)
      .send({ label: '2', capacity: 2 })
      .expect(201);
    await http
      .post(`/api/v1/areas/${s.areaId}/tables`)
      .set(s.as.ADMIN)
      .send({ label: '10', capacity: 6 })
      .expect(409);
    await http
      .post(`/api/v1/areas/${s.areaId}/tables`)
      .set(s.as.WAITER)
      .send({ label: '11', capacity: 2 })
      .expect(403);

    const areas = await http
      .get(`/api/v1/branches/${s.branchId}/areas`)
      .set(s.as.WAITER)
      .expect(200);
    expect(areas.body[0].tables.map((t: { label: string }) => t.label)).toEqual(['2', '10']);
    await http.get(`/api/v1/branches/${s.branchId}/areas`).set(s.as.COOK).expect(403);

    await http
      .patch(`/api/v1/tables/${t10.body.id}`)
      .set(s.as.ADMIN)
      .send({ label: '2' })
      .expect(409);

    await http.delete(`/api/v1/tables/${t10.body.id}`).set(s.as.ADMIN).expect(204);
    const back = await http
      .post(`/api/v1/areas/${s.areaId}/tables`)
      .set(s.as.ADMIN)
      .send({ label: '10', capacity: 8 })
      .expect(201);
    expect(back.body).toMatchObject({ id: t10.body.id, capacity: 8, qrToken: t10.body.qrToken });
  });

  it('QR en SVG y PNG, y regeneración', async () => {
    const { http, prisma } = ctx;
    const table = await prisma.table.findFirstOrThrow({
      where: { branchId: s.branchId, label: '2' },
    });

    const svg = await http.get(`/api/v1/tables/${table.id}/qr`).set(s.as.ADMIN).expect(200);
    expect(svg.headers['content-type']).toMatch(/image\/svg\+xml/);
    expect(svg.text ?? svg.body.toString()).toContain('<svg');

    const png = await http
      .get(`/api/v1/tables/${table.id}/qr?format=png`)
      .set(s.as.ADMIN)
      .expect(200);
    expect(png.headers['content-type']).toBe('image/png');
    expect(png.headers['content-disposition']).toContain('mesa-2.png');

    const regenerated = await http
      .post(`/api/v1/tables/${table.id}/qr/regenerate`)
      .set(s.as.ADMIN)
      .expect(200);
    expect(regenerated.body.qrToken).not.toBe(table.qrToken);
    await http.get(`/api/v1/public/qr/${table.qrToken}`).expect(404);
    await http.get(`/api/v1/public/qr/${regenerated.body.qrToken}`).expect(200);
  });

  it('PDF con los QR de la sucursal o de un salón', async () => {
    const { http } = ctx;
    const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    };

    const all = await http
      .get(`/api/v1/branches/${s.branchId}/tables/qr.pdf`)
      .set(s.as.ADMIN)
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(all.headers['content-type']).toBe('application/pdf');
    expect(all.headers['content-disposition']).toContain(
      'attachment; filename="qr-mesas-centro.pdf"',
    );
    expect((all.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    const one = await http
      .get(`/api/v1/branches/${s.branchId}/tables/qr.pdf?areaId=${s.areaId}`)
      .set(s.as.ADMIN)
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(one.headers['content-disposition']).toContain('qr-mesas-centro-salon.pdf');

    await http
      .get(`/api/v1/branches/${s.branchId}/tables/qr.pdf?areaId=${crypto.randomUUID()}`)
      .set(s.as.ADMIN)
      .expect(404);
    await http.get(`/api/v1/branches/${s.branchId}/tables/qr.pdf`).set(s.as.WAITER).expect(403);
  });

  it('URL prefirmada para la imagen de un producto propio', async () => {
    const { http, prisma } = ctx;
    const category = await prisma.category.create({
      data: { restaurantId: s.restaurantId, name: 'Fotos' },
    });
    const product = await prisma.product.create({
      data: { restaurantId: s.restaurantId, categoryId: category.id, name: 'Flan', basePrice: 1 },
    });
    const body = {
      contentType: 'image/webp',
      size: 200_000,
      kind: 'product',
      entityId: product.id,
    };

    const res = await http.post('/api/v1/uploads/presign').set(s.as.ADMIN).send(body).expect(201);
    expect(res.body.key).toMatch(new RegExp(`^gastronomico-dev/products/${product.id}/.+[.]webp$`));
    expect(res.body.publicUrl).toBe(`https://assets.example.test/${res.body.key}`);
    expect(res.body.uploadUrl).toContain('X-Amz-Signature=');

    await http.post('/api/v1/uploads/presign').set(s.as.CASHIER).send(body).expect(403);
    await http
      .post('/api/v1/uploads/presign')
      .set(s.as.ADMIN)
      .send({ ...body, size: 6 * 1024 * 1024 })
      .expect(400);
    await http
      .post('/api/v1/uploads/presign')
      .set(s.as.ADMIN)
      .send({ ...body, entityId: '0f8fad5b-d9cb-469f-a165-70867728950e' })
      .expect(404);
    await http
      .delete('/api/v1/uploads')
      .set(s.as.ADMIN)
      .send({ key: 'boleteria/products/x.png' })
      .expect(400);
  });
  it('salones: alta, edición, baja y vista con inactivos solo para administración', async () => {
    const { http } = ctx;
    const terraza = await http
      .post(`/api/v1/branches/${s.branchId}/areas`)
      .set(s.as.ADMIN)
      .send({ name: 'Terraza' })
      .expect(201);
    expect(terraza.body).toMatchObject({ name: 'Terraza', isActive: true, tables: [] });
    await http
      .post(`/api/v1/branches/${s.branchId}/areas`)
      .set(s.as.CASHIER)
      .send({ name: 'Patio' })
      .expect(403);

    await http
      .patch(`/api/v1/areas/${terraza.body.id}`)
      .set(s.as.ADMIN)
      .send({ name: 'Terraza cubierta' })
      .expect(200);
    await http.delete(`/api/v1/areas/${terraza.body.id}`).set(s.as.ADMIN).expect(204);

    const visible = await http
      .get(`/api/v1/branches/${s.branchId}/areas`)
      .set(s.as.ADMIN)
      .expect(200);
    expect(visible.body.map((a: { id: string }) => a.id)).not.toContain(terraza.body.id);
    const all = await http
      .get(`/api/v1/branches/${s.branchId}/areas?includeInactive=true`)
      .set(s.as.ADMIN)
      .expect(200);
    expect(all.body.find((a: { id: string }) => a.id === terraza.body.id)).toMatchObject({
      name: 'Terraza cubierta',
      isActive: false,
    });
  });

  it('guarda el plano: mueve, intercambia números, agrega y quita mesas', async () => {
    const { http, prisma } = ctx;
    const before = await prisma.table.findMany({
      where: { areaId: s.areaId, isActive: true },
      orderBy: { label: 'asc' },
    });
    const [ten, two] = [
      before.find((t) => t.label === '10')!,
      before.find((t) => t.label === '2')!,
    ];
    const base = { shape: 'SQUARE', width: 80, height: 80, rotation: 0 };

    const res = await http
      .put(`/api/v1/areas/${s.areaId}/layout`)
      .set(s.as.ADMIN)
      .send({
        tables: [
          { ...base, id: ten.id, label: '2', capacity: 4, posX: 100, posY: 40 },
          { ...base, id: two.id, label: '10', capacity: 2, posX: 200, posY: 40, rotation: 45 },
          { ...base, label: '30', capacity: 6, shape: 'RECTANGLE', width: 140, posX: 0, posY: 200 },
        ],
      })
      .expect(200);
    const byLabel = Object.fromEntries(res.body.tables.map((t: { label: string }) => [t.label, t]));
    expect(byLabel['2']).toMatchObject({ id: ten.id, posX: 100 });
    expect(byLabel['10']).toMatchObject({ id: two.id, rotation: 45 });
    expect(byLabel['30']).toMatchObject({ shape: 'RECTANGLE', width: 140 });

    // Quitar la 30 y ocupar la 2: no se puede sacar una mesa ocupada del plano.
    await prisma.table.update({ where: { id: ten.id }, data: { status: 'OCCUPIED' } });
    await http
      .put(`/api/v1/areas/${s.areaId}/layout`)
      .set(s.as.ADMIN)
      .send({ tables: [{ ...base, id: two.id, label: '10', capacity: 2, posX: 0, posY: 0 }] })
      .expect(409);
    await prisma.table.update({ where: { id: ten.id }, data: { status: 'AVAILABLE' } });

    await http
      .put(`/api/v1/areas/${s.areaId}/layout`)
      .set(s.as.ADMIN)
      .send({
        tables: [
          { ...base, id: ten.id, label: '5', capacity: 4, posX: 0, posY: 0 },
          { ...base, id: two.id, label: '5', capacity: 2, posX: 0, posY: 0 },
        ],
      })
      .expect(400);
    await http
      .put(`/api/v1/areas/${s.areaId}/layout`)
      .set(s.as.WAITER)
      .send({ tables: [] })
      .expect(403);

    const after = await http
      .put(`/api/v1/areas/${s.areaId}/layout`)
      .set(s.as.ADMIN)
      .send({
        tables: [
          { ...base, id: ten.id, label: '2', capacity: 4, posX: 100, posY: 40 },
          { ...base, id: two.id, label: '10', capacity: 2, posX: 200, posY: 40 },
        ],
      })
      .expect(200);
    expect(after.body.tables.map((t: { label: string }) => t.label)).toEqual(['2', '10']);
  });
});
