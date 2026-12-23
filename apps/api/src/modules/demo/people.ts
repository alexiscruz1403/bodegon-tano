import { type Rng, pick } from './random';

const FIRST = [
  'Agustina',
  'Bautista',
  'Camila',
  'Dante',
  'Elena',
  'Facundo',
  'Guadalupe',
  'Hugo',
  'Ignacio',
  'Julieta',
  'Lautaro',
  'Malena',
  'Nahuel',
  'Olivia',
  'Pedro',
  'Renata',
  'Santiago',
  'Tamara',
  'Ulises',
  'Victoria',
];
const LAST = [
  'Aguirre',
  'Bianchi',
  'Castro',
  'Domínguez',
  'Escobar',
  'Funes',
  'Giménez',
  'Herrera',
  'Ledesma',
  'Maidana',
  'Núñez',
  'Ojeda',
  'Peralta',
  'Quiroga',
  'Rossi',
  'Suárez',
  'Tévez',
  'Villalba',
];

export const customerName = (rng: Rng): string => `${pick(rng, FIRST)} ${pick(rng, LAST)}`;

/** Con este prefijo se reconoce a los clientes simulados: a un visitante nunca se lo rechaza solo. */
const PHONE_PREFIX = '+54 11 5550-';

export const customerPhone = (rng: Rng): string =>
  PHONE_PREFIX + String(Math.floor(rng() * 10_000)).padStart(4, '0');

export const isSimulatedPhone = (phone: string | null): boolean =>
  phone?.startsWith(PHONE_PREFIX) ?? false;

export const REJECT_REASONS = [
  'No llegamos con la demora de la cocina.',
  'Nos quedamos sin un producto del pedido.',
  'No pudimos comunicarnos con el cliente.',
  'El cliente avisó que no puede pasar a retirar.',
] as const;
