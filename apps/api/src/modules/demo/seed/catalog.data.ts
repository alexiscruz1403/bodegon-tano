import { demoId } from './ids';

/** Qué lugar ocupa un producto en un pedido (ver `order-composer`). */
export type ProductRole = 'main' | 'share' | 'side' | 'drink' | 'dessert';

export const CATEGORIES = [
  { key: 'empanadas', name: 'Empanadas', role: 'share', description: 'Al horno o fritas.' },
  { key: 'pizzas', name: 'Pizzas', role: 'main', description: 'Masa madre, horno de barro.' },
  { key: 'minutas', name: 'Minutas', role: 'main', description: 'Los clásicos del bodegón.' },
  { key: 'parrilla', name: 'Parrilla', role: 'main', description: 'Cortes a las brasas.' },
  { key: 'sandwiches', name: 'Sándwiches', role: 'main', description: 'En pan del día.' },
  { key: 'hamburguesas', name: 'Hamburguesas', role: 'main', description: 'Con papas fritas.' },
  {
    key: 'alcoholicas',
    name: 'Bebidas alcohólicas',
    role: 'drink',
    description: 'Para mayores de 18.',
  },
  { key: 'gaseosas', name: 'Gaseosas', role: 'drink', description: 'Gaseosas y aguas.' },
  {
    key: 'jugos',
    name: 'Jugos',
    role: 'drink',
    description: 'Exprimidos y licuados en el momento.',
  },
  { key: 'postres', name: 'Postres', role: 'dessert', description: 'Caseros.' },
] as const satisfies readonly {
  key: string;
  name: string;
  role: ProductRole;
  description: string;
}[];
export type CategoryKey = (typeof CATEGORIES)[number]['key'];

interface SeedGroup {
  name: string;
  min: number;
  max: number;
  options: readonly (readonly [name: string, delta: number, unavailable?: boolean])[];
}

export const GROUPS = {
  guarnicion: {
    name: 'Guarnición',
    min: 1,
    max: 1,
    options: [
      ['Papas fritas', 0],
      ['Puré de papas', 0],
      ['Puré de calabaza', 0],
      ['Ensalada mixta', 0],
      ['Papas rústicas', 900],
      ['Vegetales grillados', 1200],
    ],
  },
  coccion: {
    name: 'Cocción',
    min: 1,
    max: 1,
    options: [
      ['Al horno', 0],
      ['Frita', 0],
    ],
  },
  punto: {
    name: 'Punto de la carne',
    min: 1,
    max: 1,
    options: [
      ['Jugoso', 0],
      ['A punto', 0],
      ['Cocido', 0],
    ],
  },
  salsas: {
    name: 'Salsas',
    min: 0,
    max: 2,
    options: [
      ['Chimichurri', 0],
      ['Salsa criolla', 0],
      ['Provenzal', 600],
      ['Mostaza y miel', 700],
      ['Barbacoa', 700],
    ],
  },
  extras: {
    name: 'Extras',
    min: 0,
    max: 3,
    options: [
      ['Huevo frito', 1200],
      ['Extra muzzarella', 1500],
      ['Jamón cocido', 1400],
      ['Papas provenzal', 900],
    ],
  },
  extrasPizza: {
    name: 'Agregados de pizza',
    min: 0,
    max: 3,
    options: [
      ['Extra muzzarella', 1800],
      ['Aceitunas verdes', 700],
      ['Morrones asados', 1100],
      ['Jamón cocido', 1600],
      ['Huevo rallado', 900],
      ['Fainá', 1500],
    ],
  },
  extrasHamburguesa: {
    name: 'Agregados de hamburguesa',
    min: 0,
    max: 4,
    options: [
      ['Medallón extra', 3200],
      ['Cheddar', 1100],
      ['Panceta', 1500],
      ['Huevo frito', 1200],
      ['Cebolla caramelizada', 900],
      ['Palta', 1800, true],
    ],
  },
  extrasSandwich: {
    name: 'Agregados de sándwich',
    min: 0,
    max: 3,
    options: [
      ['Lechuga y tomate', 0],
      ['Queso', 1100],
      ['Jamón cocido', 1400],
      ['Huevo frito', 1200],
      ['Morrones', 900],
    ],
  },
  pan: {
    name: 'Tipo de pan',
    min: 1,
    max: 1,
    options: [
      ['Francés', 0],
      ['Árabe', 0],
      ['Integral', 400],
      ['Sin gluten', 1500],
    ],
  },
  salsaPasta: {
    name: 'Salsa',
    min: 1,
    max: 1,
    options: [
      ['Tuco', 0],
      ['Crema', 600],
      ['Mixta', 600],
      ['Bolognesa', 1800],
      ['Pesto', 1500],
    ],
  },
  servicio: {
    name: 'Cómo la servimos',
    min: 0,
    max: 2,
    options: [
      ['Con hielo', 0],
      ['Con limón', 0],
    ],
  },
  endulzante: {
    name: 'Endulzante',
    min: 1,
    max: 1,
    options: [
      ['Sin azúcar', 0],
      ['Con azúcar', 0],
      ['Con edulcorante', 0],
      ['Con miel', 500],
    ],
  },
  acompanamiento: {
    name: 'Acompañamiento',
    min: 1,
    max: 1,
    options: [
      ['Dulce de leche', 0],
      ['Crema', 0],
      ['Mixto', 600],
      ['Solo', 0],
    ],
  },
  helado: {
    name: 'Bocha de helado',
    min: 0,
    max: 1,
    options: [
      ['Vainilla', 1800],
      ['Dulce de leche', 1800],
      ['Chocolate', 1800],
    ],
  },
} as const satisfies Record<string, SeedGroup>;
export type GroupKey = keyof typeof GROUPS;

export interface SeedProduct {
  /** También es el nombre de la foto: `prisma/seed-assets/{key}.webp`. */
  key: string;
  category: CategoryKey;
  name: string;
  description: string;
  price: number;
  prep: number;
  groups?: GroupKey[];
  variants?: [name: string, price: number, isDefault?: boolean][];
  /** Si no es el de su categoría. */
  role?: ProductRole;
  unavailable?: boolean;
}

const inCategory = (category: CategoryKey, products: Omit<SeedProduct, 'category'>[]) =>
  products.map((p): SeedProduct => ({ ...p, category }));

const PIZZA = (small: number, large: number): SeedProduct['variants'] => [
  ['Chica', small],
  ['Grande', large, true],
];

export const PRODUCTS: SeedProduct[] = [
  ...inCategory('empanadas', [
    {
      key: 'empanada-carne',
      name: 'Empanada de carne cortada a cuchillo',
      description: 'Comino, huevo y verdeo.',
      price: 1900,
      prep: 12,
      groups: ['coccion'],
    },
    {
      key: 'empanada-carne-picante',
      name: 'Empanada de carne picante',
      description: 'Con ají molido y aceitunas.',
      price: 1900,
      prep: 12,
      groups: ['coccion'],
    },
    {
      key: 'empanada-pollo',
      name: 'Empanada de pollo',
      description: 'Pollo desmenuzado, cebolla y morrón.',
      price: 1900,
      prep: 12,
      groups: ['coccion'],
    },
    {
      key: 'empanada-jamon-queso',
      name: 'Empanada de jamón y queso',
      description: 'Jamón natural y mucha muzzarella.',
      price: 1800,
      prep: 12,
      groups: ['coccion'],
    },
    {
      key: 'empanada-humita',
      name: 'Empanada de humita',
      description: 'Choclo cremoso, zapallo y queso.',
      price: 1800,
      prep: 12,
      groups: ['coccion'],
    },
    {
      key: 'empanada-verdura',
      name: 'Empanada de verdura',
      description: 'Acelga, salsa blanca y queso.',
      price: 1800,
      prep: 12,
      groups: ['coccion'],
    },
    {
      key: 'empanada-caprese',
      name: 'Empanada caprese',
      description: 'Tomate, muzzarella y albahaca.',
      price: 1850,
      prep: 12,
      groups: ['coccion'],
    },
  ]),
  ...inCategory('pizzas', [
    {
      key: 'pizza-muzzarella',
      name: 'Muzzarella',
      description: 'Salsa de tomate, muzzarella y aceitunas.',
      price: 7200,
      prep: 18,
      groups: ['extrasPizza'],
      variants: PIZZA(7200, 9800),
    },
    {
      key: 'pizza-napolitana',
      name: 'Napolitana',
      description: 'Rodajas de tomate, ajo y perejil.',
      price: 8400,
      prep: 18,
      groups: ['extrasPizza'],
      variants: PIZZA(8400, 11600),
    },
    {
      key: 'pizza-fugazzeta',
      name: 'Fugazzeta rellena',
      description: 'Doble masa, cebolla y muzzarella.',
      price: 13500,
      prep: 22,
      groups: ['extrasPizza'],
    },
    {
      key: 'pizza-especial',
      name: 'Especial de jamón y morrones',
      description: 'Jamón cocido y morrones asados.',
      price: 9200,
      prep: 20,
      groups: ['extrasPizza'],
      variants: PIZZA(9200, 12800),
    },
    {
      key: 'pizza-calabresa',
      name: 'Calabresa',
      description: 'Longaniza calabresa y ají molido.',
      price: 9400,
      prep: 20,
      groups: ['extrasPizza'],
      variants: PIZZA(9400, 13100),
    },
    {
      key: 'pizza-rucula',
      name: 'Rúcula y jamón crudo',
      description: 'Rúcula fresca, crudo y parmesano.',
      price: 10200,
      prep: 20,
      groups: ['extrasPizza'],
      variants: PIZZA(10200, 14200),
    },
    {
      key: 'pizza-cuatro-quesos',
      name: 'Cuatro quesos',
      description: 'Muzzarella, azul, provolone y parmesano.',
      price: 9900,
      prep: 20,
      groups: ['extrasPizza'],
      variants: PIZZA(9900, 13900),
    },
  ]),
  ...inCategory('minutas', [
    {
      key: 'milanesa-napolitana',
      name: 'Milanesa napolitana',
      description: 'Ternera, jamón, salsa y muzzarella gratinada.',
      price: 14200,
      prep: 20,
      groups: ['guarnicion', 'extras'],
    },
    {
      key: 'milanesa-pollo',
      name: 'Milanesa de pollo',
      description: 'Pechuga rebozada en pan casero.',
      price: 12400,
      prep: 18,
      groups: ['guarnicion', 'extras'],
    },
    {
      key: 'tortilla-papas',
      name: 'Tortilla de papas',
      description: 'Babé o cocida, con cebolla.',
      price: 8900,
      prep: 15,
      unavailable: true,
    },
    {
      key: 'noquis',
      name: 'Ñoquis de papa',
      description: 'Amasados a mano, con queso rallado.',
      price: 10800,
      prep: 15,
      groups: ['salsaPasta'],
    },
    {
      key: 'ravioles',
      name: 'Ravioles de ricota',
      description: 'Rellenos de ricota y nuez.',
      price: 11600,
      prep: 16,
      groups: ['salsaPasta'],
    },
    {
      key: 'omelette',
      name: 'Omelette de jamón y queso',
      description: 'Tres huevos y ensalada verde.',
      price: 8600,
      prep: 12,
      groups: ['extras'],
    },
    {
      key: 'papas-fritas',
      name: 'Papas fritas',
      description: 'Porción para compartir.',
      price: 5200,
      prep: 12,
      role: 'side',
      variants: [
        ['Mediana', 5200, true],
        ['Grande', 7400],
      ],
    },
  ]),
  ...inCategory('parrilla', [
    {
      key: 'bife-chorizo',
      name: 'Bife de chorizo',
      description: '350 g, a la parrilla.',
      price: 18900,
      prep: 25,
      groups: ['punto', 'guarnicion', 'salsas'],
    },
    {
      key: 'asado-tira',
      name: 'Asado de tira',
      description: '400 g, cocción lenta a las brasas.',
      price: 17800,
      prep: 28,
      groups: ['punto', 'guarnicion', 'salsas'],
    },
    {
      key: 'vacio',
      name: 'Vacío',
      description: 'Tierno, con la grasa crocante.',
      price: 18400,
      prep: 28,
      groups: ['punto', 'guarnicion', 'salsas'],
    },
    {
      key: 'entrana',
      name: 'Entraña',
      description: '300 g, el corte más buscado.',
      price: 21500,
      prep: 22,
      groups: ['punto', 'guarnicion', 'salsas'],
    },
    {
      key: 'pollo-parrilla',
      name: 'Pollo a la parrilla',
      description: 'Un cuarto, con limón y provenzal.',
      price: 12900,
      prep: 28,
      groups: ['guarnicion', 'salsas'],
    },
    {
      key: 'provoleta',
      name: 'Provoleta',
      description: 'Provolone fundido, orégano y oliva.',
      price: 7800,
      prep: 12,
      role: 'side',
    },
    {
      key: 'chorizo',
      name: 'Chorizo criollo',
      description: 'De cerdo, con pan.',
      price: 4600,
      prep: 15,
      role: 'side',
      groups: ['salsas'],
    },
  ]),
  ...inCategory('sandwiches', [
    {
      key: 'choripan',
      name: 'Choripán',
      description: 'Chorizo criollo en pan francés.',
      price: 6400,
      prep: 14,
      groups: ['salsas', 'extrasSandwich'],
    },
    {
      key: 'lomito',
      name: 'Lomito completo',
      description: 'Lomo, jamón, queso, huevo, lechuga y tomate.',
      price: 13200,
      prep: 18,
      groups: ['pan', 'punto', 'salsas'],
    },
    {
      key: 'sandwich-milanesa',
      name: 'Sándwich de milanesa',
      description: 'Con lechuga, tomate y mayonesa.',
      price: 10800,
      prep: 16,
      groups: ['pan', 'extrasSandwich'],
    },
    {
      key: 'bondiola',
      name: 'Bondiola braseada',
      description: 'Desmechada, con repollo y barbacoa.',
      price: 11900,
      prep: 14,
      groups: ['pan', 'extrasSandwich'],
    },
    {
      key: 'tostado',
      name: 'Tostado de jamón y queso',
      description: 'En pan de miga, bien crocante.',
      price: 6900,
      prep: 8,
    },
    {
      key: 'sandwich-vegetariano',
      name: 'Sándwich de vegetales grillados',
      description: 'Berenjena, morrón, zucchini y queso.',
      price: 8900,
      prep: 12,
      groups: ['pan', 'extrasSandwich'],
    },
  ]),
  ...inCategory('hamburguesas', [
    {
      key: 'hamburguesa-clasica',
      name: 'Hamburguesa clásica',
      description: 'Carne, lechuga, tomate y cebolla.',
      price: 9800,
      prep: 15,
      groups: ['extrasHamburguesa'],
    },
    {
      key: 'hamburguesa-cheddar',
      name: 'Doble cheddar',
      description: 'Dos medallones y doble cheddar.',
      price: 12900,
      prep: 17,
      groups: ['extrasHamburguesa'],
    },
    {
      key: 'hamburguesa-panceta',
      name: 'Hamburguesa con panceta',
      description: 'Panceta crocante, cheddar y barbacoa.',
      price: 12400,
      prep: 17,
      groups: ['extrasHamburguesa'],
    },
    {
      key: 'hamburguesa-azul',
      name: 'Queso azul y cebolla caramelizada',
      description: 'Con rúcula y mayonesa de ajo.',
      price: 12600,
      prep: 17,
      groups: ['extrasHamburguesa'],
    },
    {
      key: 'hamburguesa-pollo',
      name: 'Hamburguesa de pollo crocante',
      description: 'Pollo rebozado y ensalada de repollo.',
      price: 10900,
      prep: 16,
      groups: ['extrasHamburguesa'],
    },
    {
      key: 'hamburguesa-veggie',
      name: 'Hamburguesa de lentejas',
      description: 'Medallón vegetariano de la casa.',
      price: 9600,
      prep: 15,
      groups: ['extrasHamburguesa'],
    },
  ]),
  ...inCategory('alcoholicas', [
    {
      key: 'vino-tinto',
      name: 'Vino de la casa',
      description: 'Malbec. Copa o botella.',
      price: 3500,
      prep: 1,
      variants: [
        ['Copa', 3500, true],
        ['Botella', 14000],
      ],
    },
    {
      key: 'vino-blanco',
      name: 'Vino blanco',
      description: 'Torrontés bien frío.',
      price: 3600,
      prep: 1,
      variants: [
        ['Copa', 3600, true],
        ['Botella', 14500],
      ],
    },
    {
      key: 'cerveza-rubia',
      name: 'Cerveza rubia tirada',
      description: 'Lager suave.',
      price: 3400,
      prep: 2,
      variants: [
        ['Media pinta', 2400],
        ['Pinta', 3400, true],
      ],
    },
    {
      key: 'cerveza-negra',
      name: 'Cerveza negra',
      description: 'Stout con notas de café.',
      price: 3700,
      prep: 2,
      variants: [
        ['Media pinta', 2600],
        ['Pinta', 3700, true],
      ],
    },
    {
      key: 'fernet',
      name: 'Fernet con cola',
      description: 'Bien cargado, con mucho hielo.',
      price: 4200,
      prep: 3,
    },
    {
      key: 'aperitivo-naranja',
      name: 'Aperitivo spritz',
      description: 'Con espumante y naranja.',
      price: 4800,
      prep: 4,
    },
    {
      key: 'gin-tonic',
      name: 'Gin tonic',
      description: 'Gin, tónica y pepino.',
      price: 5200,
      prep: 4,
    },
    {
      key: 'vermu',
      name: 'Vermú rosso',
      description: 'Con soda y rodaja de naranja.',
      price: 3900,
      prep: 3,
    },
  ]),
  ...inCategory('gaseosas', [
    {
      key: 'cola',
      name: 'Gaseosa cola 500 ml',
      description: 'Bien fría.',
      price: 2500,
      prep: 1,
      groups: ['servicio'],
    },
    {
      key: 'cola-sin-azucar',
      name: 'Gaseosa cola sin azúcar 500 ml',
      description: 'Bien fría.',
      price: 2500,
      prep: 1,
      groups: ['servicio'],
    },
    {
      key: 'lima-limon',
      name: 'Gaseosa lima limón 500 ml',
      description: 'Bien fría.',
      price: 2500,
      prep: 1,
      groups: ['servicio'],
    },
    {
      key: 'gaseosa-naranja',
      name: 'Gaseosa naranja 500 ml',
      description: 'Bien fría.',
      price: 2500,
      prep: 1,
      groups: ['servicio'],
    },
    {
      key: 'tonica',
      name: 'Agua tónica 500 ml',
      description: 'Con un toque amargo.',
      price: 2600,
      prep: 1,
      groups: ['servicio'],
    },
    {
      key: 'agua-con-gas',
      name: 'Agua con gas 500 ml',
      description: 'Mineral.',
      price: 2200,
      prep: 1,
    },
    {
      key: 'agua-sin-gas',
      name: 'Agua sin gas 500 ml',
      description: 'Mineral.',
      price: 2200,
      prep: 1,
    },
  ]),
  ...inCategory('jugos', [
    {
      key: 'jugo-naranja',
      name: 'Exprimido de naranja',
      description: 'Naranjas del día.',
      price: 3600,
      prep: 4,
    },
    {
      key: 'limonada',
      name: 'Limonada con menta y jengibre',
      description: 'Vaso o jarra.',
      price: 3400,
      prep: 4,
      groups: ['endulzante'],
      variants: [
        ['Vaso', 3400, true],
        ['Jarra', 7600],
      ],
    },
    {
      key: 'jugo-pomelo',
      name: 'Exprimido de pomelo',
      description: 'Pomelo rosado.',
      price: 3700,
      prep: 4,
      groups: ['endulzante'],
    },
    {
      key: 'licuado-frutilla',
      name: 'Licuado de frutilla',
      description: 'Con leche o con agua.',
      price: 4100,
      prep: 5,
      groups: ['endulzante'],
    },
    {
      key: 'licuado-banana',
      name: 'Licuado de banana',
      description: 'Con leche y canela.',
      price: 3900,
      prep: 5,
      groups: ['endulzante'],
    },
    {
      key: 'jugo-verde',
      name: 'Jugo verde',
      description: 'Manzana, espinaca, pepino y limón.',
      price: 4300,
      prep: 5,
    },
  ]),
  ...inCategory('postres', [
    {
      key: 'flan',
      name: 'Flan casero',
      description: 'Con dulce de leche o crema.',
      price: 4800,
      prep: 3,
      groups: ['acompanamiento'],
    },
    {
      key: 'panqueque',
      name: 'Panqueque con dulce de leche',
      description: 'Quemado con azúcar.',
      price: 5200,
      prep: 6,
      groups: ['helado'],
    },
    {
      key: 'tiramisu',
      name: 'Tiramisú',
      description: 'Café, mascarpone y cacao.',
      price: 6200,
      prep: 3,
    },
    {
      key: 'helado',
      name: 'Helado artesanal',
      description: 'Sabores del día.',
      price: 4600,
      prep: 3,
      variants: [
        ['Dos bochas', 4600, true],
        ['Tres bochas', 6100],
      ],
    },
    {
      key: 'brownie',
      name: 'Brownie tibio',
      description: 'Con nueces y salsa de chocolate.',
      price: 5900,
      prep: 6,
      groups: ['helado'],
    },
    {
      key: 'cheesecake',
      name: 'Cheesecake de frutos rojos',
      description: 'Horneado, con salsa casera.',
      price: 6400,
      prep: 3,
    },
    {
      key: 'ensalada-frutas',
      name: 'Ensalada de frutas',
      description: 'Fruta fresca de estación.',
      price: 4200,
      prep: 4,
      groups: ['helado'],
    },
  ]),
];

export const categoryId = (key: string) => demoId('category', key);
export const productId = (key: string) => demoId('product', key);

const ROLE_BY_CATEGORY = new Map<string, ProductRole>(
  CATEGORIES.map((c) => [categoryId(c.key), c.role]),
);
const ROLE_BY_PRODUCT = new Map<string, ProductRole>(
  PRODUCTS.filter((p) => p.role).map((p) => [productId(p.key), p.role!]),
);

/** Rol de un producto por su id; null si es de una categoría creada a mano. */
export function roleOf(product: { id: string; categoryId: string }): ProductRole | null {
  return ROLE_BY_PRODUCT.get(product.id) ?? ROLE_BY_CATEGORY.get(product.categoryId) ?? null;
}
