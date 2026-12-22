import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestLeave, useUnsavedGuard, useUnsavedStore } from '@/lib/unsaved';
import { UnsavedDialog } from './unsaved-dialog';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const TITLE = 'Tenés cambios sin guardar';

function Form({ onSave, visit }: { onSave?: () => Promise<boolean>; visit: () => void }) {
  const [text, setText] = useState('');
  useUnsavedGuard({ dirty: text !== '', onSave, onDiscard: () => setText('') });
  return (
    <>
      <UnsavedDialog />
      <input aria-label="Nombre" value={text} onChange={(e) => setText(e.target.value)} />
      <a
        href="/otra"
        onClick={(e) => {
          e.preventDefault();
          visit();
        }}
      >
        Otra pantalla
      </a>
    </>
  );
}

const edit = () => userEvent.type(screen.getByLabelText('Nombre'), 'Pizza');
const go = () => userEvent.click(screen.getByText('Otra pantalla'));

describe('aviso de cambios sin guardar', () => {
  afterEach(() => useUnsavedStore.setState({ guards: [], pending: null }));

  it('sin cambios, deja pasar', async () => {
    const visit = vi.fn();
    render(<Form visit={visit} />);
    await go();
    expect(visit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it('"Cancelar" se queda y conserva lo escrito', async () => {
    const visit = vi.fn();
    render(<Form visit={visit} onSave={() => Promise.resolve(true)} />);
    await edit();
    await go();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
    expect(visit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Pizza');
  });

  it('"Salir sin guardar" descarta y sigue', async () => {
    const visit = vi.fn();
    const onSave = vi.fn();
    render(<Form visit={visit} onSave={onSave} />);
    await edit();
    await go();
    await userEvent.click(await screen.findByRole('button', { name: 'Salir sin guardar' }));
    await waitFor(() => expect(visit).toHaveBeenCalledTimes(1));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Nombre')).toHaveValue('');
  });

  it('"Guardar" guarda y sigue', async () => {
    const visit = vi.fn();
    const onSave = vi.fn(() => Promise.resolve(true));
    render(<Form visit={visit} onSave={onSave} />);
    await edit();
    await go();
    await userEvent.click(await screen.findByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(visit).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('si no se pudo guardar, se queda en el formulario', async () => {
    const visit = vi.fn();
    render(<Form visit={visit} onSave={() => Promise.resolve(false)} />);
    await edit();
    await go();
    await userEvent.click(await screen.findByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
    expect(visit).not.toHaveBeenCalled();
    // Sigue avisando la próxima vez.
    await go();
    expect(await screen.findByText(TITLE)).toBeInTheDocument();
  });

  it('sin `onSave` no ofrece guardar', async () => {
    render(<Form visit={vi.fn()} />);
    await edit();
    await go();
    await screen.findByText(TITLE);
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
  });

  it('frena F5 y el cierre de la pestaña', async () => {
    render(<Form visit={vi.fn()} />);
    await edit();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    // fireEvent devuelve false si alguien canceló el evento.
    expect(fireEvent.keyDown(document.body, { key: 'F5' })).toBe(false);
    expect(await screen.findByText(TITLE)).toBeInTheDocument();
  });

  it('con dos formularios con cambios pregunta por cada uno', async () => {
    const discarded: string[] = [];
    function Two() {
      useUnsavedGuard({ dirty: true, onDiscard: () => discarded.push('página') });
      return <Inner />;
    }
    function Inner() {
      useUnsavedGuard({ dirty: true, onDiscard: () => discarded.push('diálogo') });
      return <UnsavedDialog />;
    }
    const action = vi.fn();
    render(<Two />);
    requestLeave(action);
    await userEvent.click(await screen.findByRole('button', { name: 'Salir sin guardar' }));
    await waitFor(() => expect(discarded).toHaveLength(1));
    expect(action).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: 'Salir sin guardar' }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(discarded).toHaveLength(2);
  });
});
