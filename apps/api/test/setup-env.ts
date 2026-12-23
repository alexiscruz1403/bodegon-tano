import 'dotenv/config';

// Los e2e corren contra la base de test, nunca contra la de desarrollo.
process.env.NODE_ENV = 'test';
if (process.env.DATABASE_URL_TEST) {
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
}
process.env.JWT_ACCESS_SECRET ??= 'secreto-de-test-con-al-menos-32-caracteres!!';
// R2 ficticio: firmar una URL no hace llamadas de red, así que la subida se puede probar sin bucket.
process.env.R2_ACCOUNT_ID = 'cuenta-de-test';
process.env.R2_ACCESS_KEY_ID = 'clave-de-test';
process.env.R2_SECRET_ACCESS_KEY = 'secreto-de-test';
process.env.R2_BUCKET = 'bucket-de-test';
process.env.R2_PUBLIC_URL = 'https://assets.example.test';
process.env.R2_PREFIX = 'gastronomico-dev/';
// Sin caché: los tests escriben con Prisma directo. cache.e2e-spec la activa con REDIS_URL_TEST.
process.env.REDIS_URL = '';
process.env.PUBLIC_WEB_URL = 'https://gastronomico.example.test';
