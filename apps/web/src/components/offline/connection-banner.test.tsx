import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useConnectivity } from '@/lib/connectivity';
import { outbox } from '@/lib/outbox/store';
import { SESSION_KEY } from '@/lib/session';
import { ConnectionBanner } from './connection-banner';

let pathname = '/cocina';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

function setup() {
  const qc = new QueryClient();
  qc.setQueryData(SESSION_KEY, { id: 'u1' });
  qc.setQueryData(['orders', 'kitchen', 'b1'], []);
  render(
    <QueryClientProvider client={qc}>
      <ConnectionBanner />
    </QueryClientProvider>,
  );
}
const queue = () =>
  outbox.add({
    userId: 'u1',
    orderId: 'o1',
    orderNumber: 46,
    change: { kind: 'status', status: 'PREPARING', via: 'kitchen' },
  });

beforeEach(() => {
  localStorage.clear();
  pathname = '/cocina';
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')));
});
afterEach(() => {
  act(() => useConnectivity.setState({ online: true }));
  vi.unstubAllGlobals();
});

describe('ConnectionBanner', () => {
  it('con conexión no muestra nada', () => {
    setup();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('sin conexión dice de cuándo son los datos y cuántos cambios faltan enviar', () => {
    setup();
    act(() => useConnectivity.setState({ online: false }));
    expect(screen.getByText('Sin conexión')).toBeInTheDocument();
    expect(screen.getByText(/^Mostrando datos de las \d\d:\d\d$/)).toBeInTheDocument();
    act(queue);
    expect(screen.getByText('1 cambio sin enviar')).toBeInTheDocument();
  });

  it('en la TV de retiro no aparece', () => {
    pathname = '/pantalla/almacen/centro';
    setup();
    act(() => useConnectivity.setState({ online: false }));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('deja revisar y descartar lo que no se envió', async () => {
    queue();
    outbox.review(outbox.next('u1')!, 'El pedido se canceló.');
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Revisar' }));
    expect(screen.getByText('Pedido #46')).toBeInTheDocument();
    expect(screen.getByText('El pedido se canceló.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(localStorage.getItem('gastro-outbox')).toBeNull();
  });
});
