import { type OrderItemInputParsed } from '@gastro/shared';
import { type CatalogProduct } from '../orders/order-pricing';
import { type Rng, chance, intBetween, pick, pickWeighted } from './random';
import { type ProductRole } from './seed/catalog.data';

/** Arma pedidos creíbles con la carta de la sucursal. Funciones puras. */

export interface MenuItem extends CatalogProduct {
  role: ProductRole;
  /** Para cuántos alcanza una unidad (una pizza, para dos). */
  serves: number;
}

/** Unidades por pedido, contando bebidas y postres. */
export const MAX_UNITS = 8;

const NOTES: Partial<Record<ProductRole, readonly string[]>> = {
  main: [
    'Sin sal, por favor.',
    'Sin cebolla.',
    'Para compartir.',
    'Bien caliente.',
    'Sin picante.',
  ],
  drink: ['Sin hielo.', 'Bien fría.'],
  dessert: ['Con dos cucharas.', 'Es un cumpleaños.'],
};

export interface ComposeOptions {
  /** Cuántas personas comen. */
  guests: number;
  /** A la mañana y a la tarde se pide algo más liviano. */
  light?: boolean;
}

/** Lo que se puede pedir: disponible y con opciones para sus adicionales obligatorios. */
const orderable = (menu: readonly MenuItem[], role: ProductRole): MenuItem[] =>
  menu.filter(
    (p) =>
      p.role === role &&
      p.isAvailable &&
      p.modifierGroups.every((g) => g.options.filter((o) => o.isAvailable).length >= g.minSelect),
  );

/** Primer pedido: siempre lleva comida; la bebida y el postre acompañan. [] si no hay qué pedir. */
export function composeOrder(
  menu: readonly MenuItem[],
  { guests, light = false }: ComposeOptions,
  rng: Rng,
): OrderItemInputParsed[] {
  const by = (role: ProductRole) => orderable(menu, role);
  const cart = new Cart(rng);
  const people = Math.min(Math.max(guests, 1), 4);
  const shares = by('share');
  const quick = by('main').filter((p) => p.prepTimeMinutes <= 16);
  const mains = light && quick.length > 0 ? quick : by('main');

  let hungry = people;
  if (shares.length > 0 && (mains.length === 0 || chance(rng, 0.22))) {
    // Empanadas para todos: dos por persona, de uno o dos gustos.
    const units = Math.min(people * 2, 5);
    const first = intBetween(rng, 1, units);
    cart.add(pick(rng, shares), first);
    if (first < units) cart.add(pick(rng, shares), units - first);
    hungry = 0;
  }
  while (hungry > 0 && mains.length > 0) {
    const main = pick(rng, mains)!;
    cart.add(main, 1);
    hungry -= main.serves;
  }
  if (cart.units === 0) return [];
  if (people > 1 && chance(rng, 0.25)) cart.add(pick(rng, by('side')), 1);

  const drinks = by('drink');
  if (chance(rng, 0.88)) {
    for (let i = 0; i < people; i++) if (chance(rng, 0.85)) cart.add(pick(rng, drinks), 1);
  }
  if (chance(rng, 0.2)) cart.add(pick(rng, by('dessert')), intBetween(rng, 1, Math.min(2, people)));
  return cart.items;
}

/** Lo que suma una mesa que ya está comiendo: postre, otra bebida o algo para picar. */
export function composeAddOn(
  menu: readonly MenuItem[],
  guests: number,
  rng: Rng,
): OrderItemInputParsed[] {
  const role = pickWeighted<ProductRole>(rng, [
    ['dessert', 5],
    ['drink', 4],
    ['side', 1],
  ]);
  const options = orderable(menu, role);
  const cart = new Cart(rng);
  const lines = role === 'side' ? 1 : intBetween(rng, 1, Math.min(Math.max(guests, 1), 3));
  for (let i = 0; i < lines; i++) cart.add(pick(rng, options), 1);
  return cart.items;
}

class Cart {
  private readonly lines = new Map<string, OrderItemInputParsed>();
  units = 0;

  constructor(private readonly rng: Rng) {}

  get items(): OrderItemInputParsed[] {
    return [...this.lines.values()];
  }

  add(product: MenuItem | undefined, quantity: number): void {
    const units = Math.min(quantity, MAX_UNITS - this.units);
    if (!product || units <= 0) return;
    const selection = this.select(product);
    this.units += units;
    const key = JSON.stringify([product.id, selection]);
    const line = this.lines.get(key);
    if (line) {
      line.quantity += units;
      return;
    }
    const notes = chance(this.rng, 0.06)
      ? (pick(this.rng, NOTES[product.role] ?? []) ?? null)
      : null;
    this.lines.set(key, { productId: product.id, ...selection, quantity: units, notes });
  }

  /** Variante y adicionales al azar, dentro de los límites de cada grupo. */
  private select(p: MenuItem): Pick<OrderItemInputParsed, 'variantId' | 'modifierOptionIds'> {
    const { rng } = this;
    const variant =
      p.variants.length === 0
        ? null
        : chance(rng, 0.7)
          ? (p.variants.find((v) => v.isDefault) ?? p.variants[0]!)
          : pick(rng, p.variants)!;
    const modifierOptionIds: string[] = [];
    for (const g of p.modifierGroups) {
      const left = g.options.filter((o) => o.isAvailable);
      let count = g.minSelect;
      if (g.maxSelect > count && chance(rng, 0.3)) count++;
      for (; count > 0 && left.length > 0; count--) {
        modifierOptionIds.push(left.splice(Math.floor(rng() * left.length), 1)[0]!.id);
      }
    }
    return { variantId: variant?.id ?? null, modifierOptionIds };
  }
}
