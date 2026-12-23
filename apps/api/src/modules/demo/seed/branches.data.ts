import { type TableShape, type UserRole } from '../../../generated/prisma/client';

export const DEMO_DOMAIN = 'bodegontano.demo';

export interface SeedUser {
  email: string;
  fullName: string;
  role: UserRole;
}

interface SeedTable {
  label: string;
  shape: TableShape;
  capacity: number;
  width: number;
  height: number;
  posX: number;
  posY: number;
  rotation?: number;
  /** Mozo que la atiende: posición en `waiters`. */
  waiter: number;
}

export interface SeedBranch {
  slug: string;
  name: string;
  address: string;
  phone: string;
  /** 0 = domingo. Ninguna franja cruza la medianoche: a esa hora se reinicia la demo. */
  hours: { days: number[]; opensAt: string; closesAt: string }[];
  /** Cierres del año en curso, `MM-DD`. */
  closures: { date: string; reason: string }[];
  staff: SeedUser[];
  waiters: SeedUser[];
  areas: { name: string; width: number; height: number; tables: SeedTable[] }[];
  /** Productos que en esta sucursal no se ofrecen hoy. */
  unavailable: string[];
  /** Agotados en general que acá sí hay. */
  available: string[];
}

export const ADMIN: SeedUser = {
  email: `admin@${DEMO_DOMAIN}`,
  fullName: 'Martina Ruiz',
  role: 'ADMIN',
};

const user = (name: string, fullName: string, role: UserRole): SeedUser => ({
  email: `${name}@${DEMO_DOMAIN}`,
  fullName,
  role,
});

const square = (
  label: string,
  posX: number,
  posY: number,
  waiter: number,
  rotation = 0,
): SeedTable => ({
  label,
  shape: 'SQUARE',
  capacity: 4,
  width: 80,
  height: 80,
  posX,
  posY,
  rotation,
  waiter,
});
const round = (
  label: string,
  posX: number,
  posY: number,
  waiter: number,
  capacity = 2,
): SeedTable => {
  const size = capacity > 2 ? 100 : 70;
  return { label, shape: 'ROUND', capacity, width: size, height: size, posX, posY, waiter };
};
const long = (
  label: string,
  posX: number,
  posY: number,
  waiter: number,
  capacity = 6,
): SeedTable => ({
  label,
  shape: 'RECTANGLE',
  capacity,
  width: capacity > 6 ? 200 : 140,
  height: 80,
  posX,
  posY,
  waiter,
});

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const TUESDAY_TO_SUNDAY = [0, 2, 3, 4, 5, 6];

export const BRANCHES: SeedBranch[] = [
  {
    slug: 'palermo',
    name: 'Palermo',
    address: 'Honduras 4900, Palermo, Buenos Aires',
    phone: '+54 11 4000-0001',
    hours: [{ days: EVERY_DAY, opensAt: '09:00', closesAt: '23:30' }],
    closures: [],
    staff: [user('caja', 'Sofía Ibarra', 'CASHIER'), user('cocina', 'Raúl Gómez', 'COOK')],
    waiters: [
      user('mozo', 'Diego Paz', 'WAITER'),
      user('mozo2', 'Valentina Sosa', 'WAITER'),
      user('mozo3', 'Tomás Acuña', 'WAITER'),
    ],
    areas: [
      {
        name: 'Salón principal',
        width: 1200,
        height: 800,
        tables: [
          round('1', 60, 60, 0),
          square('2', 220, 60, 0),
          square('3', 400, 60, 0),
          square('4', 580, 60, 0),
          long('5', 60, 260, 0),
          long('6', 300, 260, 0),
          long('7', 540, 260, 1, 8),
          square('8', 860, 60, 1),
          square('9', 860, 260, 1),
          round('10', 80, 480, 1, 4),
          round('11', 300, 480, 2, 4),
          round('12', 520, 480, 2, 4),
        ],
      },
      {
        name: 'Terraza',
        width: 800,
        height: 500,
        tables: [
          round('20', 60, 60, 1),
          round('21', 200, 60, 1),
          round('22', 340, 60, 2),
          long('23', 60, 240, 2),
          long('24', 280, 240, 2),
        ],
      },
      {
        name: 'Barra',
        width: 700,
        height: 300,
        tables: [round('30', 60, 100, 1), round('31', 190, 100, 1), round('32', 320, 100, 2)],
      },
    ],
    unavailable: ['cerveza-negra', 'empanada-caprese', 'ravioles', 'jugo-pomelo'],
    available: [],
  },
  {
    slug: 'belgrano',
    name: 'Belgrano',
    address: 'Av. Cabildo 2000, Belgrano, Buenos Aires',
    phone: '+54 11 4000-0002',
    hours: [
      { days: TUESDAY_TO_SUNDAY, opensAt: '12:00', closesAt: '15:30' },
      { days: TUESDAY_TO_SUNDAY, opensAt: '19:30', closesAt: '23:30' },
    ],
    closures: [{ date: '12-25', reason: 'Navidad' }],
    staff: [
      user('caja.belgrano', 'Julián Medina', 'CASHIER'),
      user('cocina.belgrano', 'Carla Benítez', 'COOK'),
    ],
    waiters: [
      user('mozo.belgrano', 'Lucía Fernández', 'WAITER'),
      user('mozo2.belgrano', 'Nicolás Ferreyra', 'WAITER'),
      user('mozo3.belgrano', 'Abril Molina', 'WAITER'),
    ],
    areas: [
      {
        name: 'Salón',
        width: 900,
        height: 700,
        tables: [
          long('1', 60, 60, 0),
          long('2', 60, 200, 0),
          long('3', 60, 340, 0),
          square('4', 320, 60, 0, 45),
          square('5', 320, 240, 1, 45),
          square('6', 320, 420, 1, 45),
          round('7', 540, 80, 1, 4),
          round('8', 540, 260, 2, 4),
          round('9', 540, 440, 2, 4),
          long('10', 60, 560, 2, 8),
        ],
      },
      {
        name: 'Patio',
        width: 700,
        height: 500,
        tables: [
          round('20', 80, 80, 0),
          round('21', 280, 80, 1),
          round('22', 480, 80, 1),
          square('23', 80, 260, 2),
          square('24', 280, 260, 2),
          square('25', 480, 260, 2),
        ],
      },
    ],
    unavailable: [
      'asado-tira',
      'pizza-rucula',
      'hamburguesa-veggie',
      'gin-tonic',
      'ensalada-frutas',
      'jugo-verde',
    ],
    available: ['tortilla-papas'],
  },
  {
    slug: 'san-telmo',
    name: 'San Telmo',
    address: 'Defensa 1000, San Telmo, Buenos Aires',
    phone: '+54 11 4000-0003',
    hours: [{ days: EVERY_DAY, opensAt: '12:00', closesAt: '23:00' }],
    closures: [],
    staff: [
      user('caja.santelmo', 'Paula Correa', 'CASHIER'),
      user('cocina.santelmo', 'Hernán Vega', 'COOK'),
    ],
    waiters: [
      user('mozo.santelmo', 'Bruno Cáceres', 'WAITER'),
      user('mozo2.santelmo', 'Micaela Torres', 'WAITER'),
      user('mozo3.santelmo', 'Iván Romero', 'WAITER'),
    ],
    areas: [
      {
        name: 'Planta baja',
        width: 1000,
        height: 600,
        tables: [
          square('1', 60, 60, 0),
          square('2', 60, 220, 0),
          square('3', 60, 380, 0),
          long('4', 260, 130, 0, 8),
          long('5', 260, 330, 1, 8),
          square('6', 600, 60, 1),
          square('7', 600, 220, 1),
          square('8', 600, 380, 1),
        ],
      },
      {
        name: 'Entrepiso',
        width: 700,
        height: 400,
        tables: [
          round('20', 60, 60, 2, 4),
          round('21', 240, 60, 2, 4),
          round('22', 420, 60, 2, 4),
          long('23', 160, 230, 2),
        ],
      },
      {
        name: 'Vereda',
        width: 800,
        height: 260,
        tables: [
          round('30', 60, 90, 0),
          round('31', 220, 90, 1),
          round('32', 380, 90, 1),
          round('33', 540, 90, 2),
        ],
      },
    ],
    unavailable: ['noquis', 'hamburguesa-azul', 'licuado-banana', 'cheesecake', 'vino-blanco'],
    available: ['tortilla-papas'],
  },
];
