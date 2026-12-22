-- Rebranding del restaurante demo: solo datos. No toca pedidos, contraseñas ni tokens de QR;
-- en una base sin ese restaurante no hace nada.
UPDATE "users" u
SET "email" = replace(u."email", '@almacentano.demo', '@bodegontano.demo'),
    "updated_at" = now()
FROM "restaurants" r
WHERE r."id" = u."restaurant_id"
  AND r."slug" = 'almacen-tano'
  AND u."email" LIKE '%@almacentano.demo';

UPDATE "restaurants"
SET "name" = 'Bodegón Tano',
    "slug" = 'bodegon-tano',
    "email" = replace("email", '@almacentano.demo', '@bodegontano.demo'),
    "updated_at" = now()
WHERE "slug" = 'almacen-tano';
