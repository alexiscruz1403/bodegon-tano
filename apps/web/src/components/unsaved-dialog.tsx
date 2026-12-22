'use client';

import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { hasUnsavedChanges, releaseGuard, requestLeave, useUnsavedStore } from '@/lib/unsaved';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogFooter } from './ui/dialog';

/** Parte de la Navigation API que usamos (no está en todos los navegadores ni en los tipos). */
interface TraverseEvent extends Event {
  navigationType: string;
  destination: { key: string; url: string; sameDocument: boolean };
}
type NavigationLike = EventTarget & { traverseTo: (key: string) => void };

const DEFAULT_DESCRIPTION = 'Si salís ahora, se pierden.';

/**
 * Aviso único de cambios sin guardar. Frena links internos, atrás y adelante, F5 y Ctrl+R. Al
 * recargar desde la barra o cerrar la pestaña, el navegador solo permite su propio aviso.
 */
export function UnsavedDialog() {
  const router = useRouter();
  const pending = useUnsavedStore((s) => s.pending);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) e.preventDefault();
    };

    const onClick = (e: MouseEvent) => {
      if (!hasUnsavedChanges()) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!(a instanceof HTMLAnchorElement) || a.target === '_blank') return;
      // `data-unsaved="skip"`: "Cancelar" ya es descartar, y el producto se lleva su borrador.
      if (a.hasAttribute('download') || a.dataset.unsaved === 'skip') return;
      const url = new URL(a.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname)
        return;
      e.preventDefault();
      e.stopPropagation();
      // Se repite el clic para que corra también lo que hace el link (cerrar el menú en mobile).
      requestLeave(() => (a.isConnected ? a.click() : router.push(url.pathname + url.search)));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const reload = e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r');
      if (!reload || !hasUnsavedChanges()) return;
      e.preventDefault();
      requestLeave(() => window.location.reload());
    };

    const navigation = (window as { navigation?: NavigationLike }).navigation;
    const onNavigate = (event: Event) => {
      const e = event as TraverseEvent;
      if (e.navigationType !== 'traverse' || !e.cancelable || !e.destination.sameDocument) return;
      if (!hasUnsavedChanges()) return;
      if (new URL(e.destination.url).pathname === window.location.pathname) return;
      e.preventDefault();
      requestLeave(() => navigation?.traverseTo(e.destination.key));
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown, true);
    navigation?.addEventListener('navigate', onNavigate);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKeyDown, true);
      navigation?.removeEventListener('navigate', onNavigate);
    };
  }, [router]);

  const close = () => useUnsavedStore.setState({ pending: null });

  const leave = () => {
    if (!pending) return;
    releaseGuard(pending.guard);
    close();
    // Recién cuando el aviso se desmontó: si no, el foco vuelve a la pantalla anterior.
    setTimeout(pending.proceed);
  };

  const onDiscard = () => {
    pending?.guard.current.onDiscard?.();
    leave();
  };

  const onSave = async () => {
    setSaving(true);
    try {
      if (await pending?.guard.current.onSave?.()) leave();
      else close();
    } catch {
      close();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={pending !== null} onOpenChange={(o) => !o && !saving && close()}>
      {pending && (
        <UnsavedContent
          options={pending.guard.current}
          saving={saving}
          onSave={() => void onSave()}
          onDiscard={onDiscard}
          onCancel={close}
        />
      )}
    </Dialog>
  );
}

function UnsavedContent({
  options,
  saving,
  onSave,
  onDiscard,
  onCancel,
}: {
  options: { onSave?: unknown; description?: string | (() => string) };
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}) {
  const { description } = options;
  const detail = typeof description === 'function' ? description() : description;
  return (
    <DialogContent
      role="alertdialog"
      title="Tenés cambios sin guardar"
      description={detail ? `${detail} ${DEFAULT_DESCRIPTION}` : DEFAULT_DESCRIPTION}
      hideClose
      className="z-[70]"
      overlayClassName="z-[60]"
    >
      <DialogFooter className="flex-wrap">
        <Button variant="ghost" disabled={saving} onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant="danger" disabled={saving} onClick={onDiscard}>
          Salir sin guardar
        </Button>
        {Boolean(options.onSave) && (
          <Button disabled={saving} onClick={onSave}>
            {saving && <Loader2 className="animate-spin" aria-hidden />}
            Guardar
          </Button>
        )}
      </DialogFooter>
    </DialogContent>
  );
}
