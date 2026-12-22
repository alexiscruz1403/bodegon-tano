import type { PublicMenu } from '@gastro/shared';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCart } from '@/stores/cart-store';
import { MenuView } from './menu-view';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/ui/refresh-button', () => ({ RefreshButton: () => null }));

const TABLE = { id: 't1', label: '5', qrToken: 'qr-5' };
const menu = {
  restaurant: { name: 'Bodegón Tano', slug: 'bodegon-tano' },
  branch: { id: 'b1', name: 'Palermo', slug: 'palermo', isOpen: true, acceptsTakeaway: true },
  categories: [],
} as unknown as PublicMenu;
const savedTable = () => useCart.getState().carts.b1?.table;

describe('MenuView abierta como app', () => {
  beforeEach(() => useCart.getState().setTable('b1', TABLE));

  it('desde el ícono olvida la mesa anterior y limpia la URL', () => {
    window.history.replaceState(null, '', '/r/bodegon-tano/palermo?app=1');
    render(<MenuView menu={menu} />);
    expect(savedTable()).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('en una visita común conserva la mesa', () => {
    window.history.replaceState(null, '', '/r/bodegon-tano/palermo');
    render(<MenuView menu={menu} />);
    expect(savedTable()).toEqual(TABLE);
  });
});
