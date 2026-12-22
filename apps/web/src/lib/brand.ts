/** Nombre de la marca: se fija al compilar (login, inicio, títulos y apps del personal). */
export const BRAND_NAME = process.env.NEXT_PUBLIC_RESTAURANT_NAME || 'Bodegón Tano';

/**
 * Isotipo: el pingüino de vino del bodegón, en 24x24. Es la única fuente del dibujo: lo usan la
 * interfaz (BrandLogo) y los íconos (BrandIcon). `body` va relleno con evenodd; `handle`, a trazo.
 */
export const BRAND_MARK = {
  body: 'M2.4 4.6 7.4 3.7A4.3 4.3 0 0 1 15 6.4C15 9.4 17.6 11.2 17.6 15.6 17.6 17.9 16.9 19.5 15.9 20.4L17.2 22H4.8L6.1 20.4C5.1 19.5 4.4 17.9 4.4 15.6 4.4 12 6.6 10.6 6.8 8.2L3 7.6 6 6.1ZM10.7 4.6A.95.95 0 1 0 10.7 6.5 .95.95 0 1 0 10.7 4.6ZM9.6 11.2C7.9 11.2 6.7 13.3 6.7 15.7S7.8 19.9 9.6 19.9 12.5 18.1 12.5 15.7 11.3 11.2 9.6 11.2Z',
  handle: 'M14.4 4.9C18.6 4 21 6.8 21 10S19.4 14.8 17 15.6',
};
