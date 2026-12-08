import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_INIT_SCRIPT, THEME_KEY, applyTheme } from '@/lib/theme';
import { ThemeCycleButton, ThemeToggle } from './theme-toggle';

function mockSystem(dark: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: dark && query.includes('dark'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.head.innerHTML = '';
    mockSystem(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('arranca en Sistema sin forzar data-theme', () => {
    render(<ThemeToggle />);
    expect(screen.getByRole('radio', { name: 'Sistema' })).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('Claro fuerza data-theme="light" y lo guarda', async () => {
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole('radio', { name: 'Claro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
    expect(screen.getByRole('radio', { name: 'Claro' })).toHaveAttribute('aria-checked', 'true');
  });

  it('volver a Sistema quita data-theme y la preferencia guardada', async () => {
    localStorage.setItem(THEME_KEY, 'dark');
    render(<ThemeToggle />);
    expect(screen.getByRole('radio', { name: 'Oscuro' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('radio', { name: 'Sistema' }));
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('el botón compacto recorre Sistema, Claro y Oscuro', async () => {
    render(<ThemeCycleButton />);
    const button = screen.getByRole('button');
    await userEvent.click(button);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await userEvent.click(button);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await userEvent.click(button);
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });
});

describe('applyTheme', () => {
  beforeEach(() => {
    document.head.innerHTML =
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f7f6f4">' +
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f0f0f">';
    mockSystem(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('con un modo forzado la barra del navegador toma su color, y Sistema la restaura', () => {
    applyTheme('dark');
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
    expect(
      metas.every((m) => m.getAttribute('content') === '#0f0f0f' && !m.hasAttribute('media')),
    ).toBe(true);
    applyTheme('system');
    expect(metas.map((m) => m.getAttribute('content'))).toEqual(['#f7f6f4', '#0f0f0f']);
    expect(metas[1]).toHaveAttribute('media', '(prefers-color-scheme: dark)');
  });
});

describe('THEME_INIT_SCRIPT', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('aplica el modo guardado antes de hidratar', () => {
    localStorage.setItem(THEME_KEY, 'light');
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });

  it('acepta ?tema=oscuro para configurar una pantalla sin UI', () => {
    window.history.replaceState(null, '', '/pantalla/demo/centro?tema=oscuro');
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    window.history.replaceState(null, '', '/');
  });
});
