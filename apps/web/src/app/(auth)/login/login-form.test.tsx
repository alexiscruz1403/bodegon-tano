import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from './login-form';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams('next=/cocina'),
}));

const user = {
  id: '6f9619ff-8b86-4d01-b42d-00cf4fc964ff',
  email: 'cocina@bodegontano.demo',
  fullName: 'Raúl Gómez',
  role: 'COOK',
  restaurantId: '6f9619ff-8b86-4d01-b42d-00cf4fc964fe',
  branches: [],
};

function json(status: number, body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('LoginForm', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation((url: string) =>
      url.endsWith('/auth/refresh')
        ? json(401, { statusCode: 401, error: 'Unauthorized', message: 'Sin sesión' })
        : json(404, {}),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    replace.mockReset();
  });

  it('valida los campos antes de enviar', async () => {
    render(<LoginForm />, { wrapper });
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Escribí un email válido.')).toBeInTheDocument();
    expect(screen.getByText('Escribí tu contraseña.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/v1/auth/login', expect.anything());
  });

  it('muestra el error de credenciales que devuelve la API', async () => {
    fetchMock.mockImplementation((url: string) =>
      json(401, {
        statusCode: 401,
        error: 'Unauthorized',
        message: url.endsWith('/login') ? 'El email o la contraseña no coinciden.' : 'Sin sesión',
      }),
    );
    render(<LoginForm />, { wrapper });
    await userEvent.type(screen.getByLabelText('Email'), 'cocina@bodegontano.demo');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'incorrecta');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El email o la contraseña no coinciden.',
    );
  });

  it('al entrar redirige a la ruta pedida si el rol la permite', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.endsWith('/auth/login')
        ? json(200, { accessToken: 'token', user })
        : json(401, { statusCode: 401, error: 'Unauthorized', message: 'Sin sesión' }),
    );
    render(<LoginForm />, { wrapper });
    await userEvent.type(screen.getByLabelText('Email'), 'cocina@bodegontano.demo');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'demo-almacen-2026');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/cocina'));
  });

  it('permite ver la contraseña', async () => {
    render(<LoginForm />, { wrapper });
    const input = screen.getByLabelText('Contraseña');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(input).toHaveAttribute('type', 'text');
  });

  it('sin contraseña demo no ofrece entrar por rol', () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_PASSWORD', '');
    render(<LoginForm />, { wrapper });
    expect(screen.queryByRole('button', { name: /^Entrar como/ })).not.toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it('"Entrar como" inicia sesión con el usuario demo de ese rol', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_PASSWORD', 'demo-de-prueba');
    render(<LoginForm />, { wrapper });
    expect(screen.getAllByRole('button', { name: /^Entrar como/ })).toHaveLength(4);
    await userEvent.click(screen.getByRole('button', { name: 'Entrar como Cocina' }));
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/auth/login'));
    expect(JSON.parse(String((call![1] as RequestInit).body))).toEqual({
      email: 'cocina@bodegontano.demo',
      password: 'demo-de-prueba',
    });
    vi.unstubAllEnvs();
  });
});
