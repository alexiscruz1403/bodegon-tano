'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CloudAlert, RefreshCw, WifiOff } from 'lucide-react';
import { usePathname } from 'next/navigation';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { toast } from 'sonner';
import { Dialog } from '@/components/ui/dialog';
import { startConnectivity, useOnline } from '@/lib/connectivity';
import { formatDateTime, formatTime, plural } from '@/lib/format';
import { useOutbox } from '@/lib/outbox/store';
import { syncOutbox, useSyncing } from '@/lib/outbox/sync';
import { isPersisted, lastUpdate } from '@/lib/persistence';
import { reconnectRealtime } from '@/lib/realtime';
import { completePendingLogout, renewSession, useCurrentUser } from '@/lib/session';
import { ReviewSheet } from './review-sheet';

/** La TV del local avisa el corte a su manera. */
const HIDDEN = /^\/pantalla\//;

/** Al volver la conexión: valida la sesión, retoma el tiempo real y envía lo pendiente. */
function useResync(online: boolean, userId: string | undefined, pending: number) {
  const qc = useQueryClient();
  const wasOffline = useRef(false);

  useEffect(startConnectivity, []);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    void (userId ? renewSession(qc) : completePendingLogout()).then(() => {
      reconnectRealtime();
      // Pudo haberse perdido algún evento: se refresca aunque los datos sean recientes.
      void qc.invalidateQueries({ predicate: isPersisted });
    });
  }, [online, userId, qc]);

  useEffect(() => {
    if (!online || !userId || pending === 0) return;
    void syncOutbox(qc, userId, (count) =>
      toast.success(`Conexión recuperada, ${plural(count, 'cambio enviado', 'cambios enviados')}`),
    );
  }, [online, userId, pending, qc]);
}

/** Aviso único de conexión, arriba de todo: sin conexión, sincronizando o cambios por revisar. */
export function ConnectionBanner() {
  const online = useOnline();
  const user = useCurrentUser();
  const { pending, review } = useOutbox(user?.id);
  const syncing = useSyncing((s) => s.syncing);
  const pathname = usePathname();
  const [reviewing, setReviewing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useResync(online, user?.id, pending.length);

  // Corre los elementos fijos de cada pantalla (ver --banner-h en globals.css).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() =>
      root.style.setProperty('--banner-h', `${el.offsetHeight}px`),
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--banner-h');
    };
  }, []);

  let content: ReactNode = null;
  if (HIDDEN.test(pathname)) content = null;
  else if (!online) content = <Offline pending={pending.length} />;
  else if (syncing) {
    content = (
      <Row>
        <RefreshCw className="size-4 shrink-0 animate-spin text-warn" aria-hidden />
        <b>Sincronizando {plural(pending.length, 'cambio')}</b>
      </Row>
    );
  } else if (review.length > 0) {
    content = (
      <Row>
        <CloudAlert className="size-4 shrink-0 text-warn" aria-hidden />
        <b>{plural(review.length, 'cambio')} para revisar</b>
        <button
          type="button"
          onClick={() => setReviewing(true)}
          className="-my-1 rounded-sm px-2 py-1 font-semibold underline underline-offset-2"
        >
          Revisar
        </button>
      </Row>
    );
  }

  return (
    <>
      <div ref={ref} role="status" className="sticky top-0 z-[35]">
        {content}
      </div>
      <Dialog open={reviewing && review.length > 0} onOpenChange={setReviewing}>
        {user && review.length > 0 && <ReviewSheet entries={review} userId={user.id} />}
      </Dialog>
    </>
  );
}

function Row({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-center gap-x-3 gap-y-0.5 border-b bg-[color-mix(in_srgb,var(--warn)_16%,var(--panel))] px-4 py-2 text-sm text-ink">
      {children}
    </div>
  );
}

function Offline({ pending }: { pending: number }) {
  const qc = useQueryClient();
  // Al abrir sin conexión, los datos guardados se leen un instante después.
  const updatedAt = useSyncExternalStore(
    useCallback((listener) => qc.getQueryCache().subscribe(listener), [qc]),
    () => lastUpdate(qc),
    () => 0,
  );
  const [today] = useState(() => new Date().toDateString());
  const time =
    new Date(updatedAt).toDateString() === today
      ? `de las ${formatTime(updatedAt)}`
      : `del ${formatDateTime(updatedAt)}`;
  return (
    <Row>
      <span className="flex items-center gap-2 font-bold">
        <WifiOff className="size-4 shrink-0 text-warn" aria-hidden />
        Sin conexión
      </span>
      {updatedAt > 0 && <span>Mostrando datos {time}</span>}
      {pending > 0 && <span className="font-semibold">{plural(pending, 'cambio')} sin enviar</span>}
    </Row>
  );
}
