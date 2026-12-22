import { Role } from '@gastro/shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { appForRole } from '@/lib/app-manifest';
import { DISMISS_DAYS, INSTALL_INIT_SCRIPT } from '@/lib/install';
import { AppHead } from './app-head';
import { InstallBanner } from './install-banner';
import { InstallMenuButton } from './install-menu-button';

const app = appForRole(Role.CASHIER);
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1';
const DAY = 24 * 60 * 60 * 1000;

/** Simula el evento del navegador, que captura el script inline del layout. */
function offerInstall() {
  const prompt = vi.fn().mockResolvedValue({ outcome: 'accepted' });
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
  act(() => void window.dispatchEvent(event));
  return prompt;
}

const useUserAgent = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
const banner = () => screen.queryByRole('region', { name: 'Instalar la app' });

function setup() {
  return render(
    <>
      <AppHead app={app} />
      <InstallBanner app={app} />
      <InstallMenuButton app={app} />
    </>,
  );
}

describe('instalación de la app', () => {
  beforeAll(() => {
    new Function(INSTALL_INIT_SCRIPT)();
  });
  beforeEach(() => {
    localStorage.clear();
    window.__installPrompt = null;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('no ofrece nada si el navegador no puede instalar', () => {
    setup();
    expect(banner()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Instalar app' })).toBeNull();
  });

  it('enlaza el manifest y abre el diálogo del navegador', async () => {
    setup();
    expect(document.querySelector('link[rel="manifest"]')).toHaveAttribute('href', app.manifest);
    const prompt = offerInstall();
    expect(banner()).toHaveTextContent('Instalá Bodegón Tano Caja');
    await userEvent.click(screen.getByRole('button', { name: 'Instalar' }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(banner()).toBeNull();
  });

  it('descarta un evento que llegó con el manifest de otra app', () => {
    setup();
    offerInstall();
    act(() => {
      window.__installPrompt!.manifest = '/apps/admin/app.webmanifest';
      window.dispatchEvent(new Event('gastro-install-change'));
    });
    expect(banner()).toBeNull();
  });

  it('se oculta al terminar la instalación', () => {
    setup();
    offerInstall();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(banner()).toBeNull();
  });

  it('al cerrarlo vuelve a los 30 días y el botón del menú sigue', async () => {
    const { unmount } = setup();
    offerInstall();
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar el aviso de instalación' }));
    expect(banner()).toBeNull();
    expect(screen.getByRole('button', { name: 'Instalar app' })).toBeInTheDocument();
    unmount();

    const closedAt = Date.now();
    const now = vi.spyOn(Date, 'now').mockReturnValue(closedAt + (DISMISS_DAYS - 1) * DAY);
    const again = setup();
    expect(banner()).toBeNull();
    again.unmount();
    now.mockReturnValue(closedAt + (DISMISS_DAYS + 1) * DAY);
    setup();
    expect(banner()).toBeInTheDocument();
  });

  it('en iOS muestra los pasos', async () => {
    useUserAgent(IPHONE);
    setup();
    expect(banner()).toHaveTextContent('Agregar a inicio');
    expect(screen.queryByRole('button', { name: 'Instalar' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Instalar app' }));
    expect(screen.getByRole('dialog', { name: 'Instalar Bodegón Tano Caja' })).toHaveTextContent(
      'Compartir',
    );
  });

  it('no aparece dentro del navegador de Instagram ni con la app abierta', () => {
    const ua = useUserAgent(`${IPHONE} Instagram 300.0`);
    const { unmount } = setup();
    expect(banner()).toBeNull();
    unmount();
    ua.mockReturnValue(IPHONE);
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(display-mode: standalone)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    setup();
    expect(banner()).toBeNull();
  });
});
