'use client';

import {
  FLOOR_EVENTS,
  type FloorEventPayload,
  JOIN_MESSAGE,
  type JoinRoom,
  ORDER_EVENTS,
  type OrderEventPayload,
  REALTIME_NAMESPACE,
  REALTIME_PATH,
} from '@gastro/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getAccessToken, refreshSession } from './api-client';
import { useOnline } from './connectivity';

/**
 * Tiempo real (SPEC §10). El socket solo avisa: los datos se vuelven a pedir por REST
 * (`invalidateQueries`), y al reconectar se refresca todo porque pudo haberse perdido algo.
 */

export type ChannelKind = 'staff' | 'public';

export interface RealtimeStatus {
  connected: boolean;
  /** Desde cuándo está caído (ms). null mientras conecta por primera vez o si está conectado. */
  offlineSince: number | null;
}

const INITIAL: RealtimeStatus = { connected: false, offlineSince: null };
/** Desmontar y volver a montar enseguida (StrictMode, navegación) no corta la conexión. */
const RELEASE_DELAY_MS = 1_500;
const MAX_AUTH_RETRIES = 3;

class Channel {
  private socket: Socket | null = null;
  private refs = 0;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  private authRetries = 0;
  private status: RealtimeStatus = INITIAL;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly withAuth: boolean) {}

  acquire(): Socket {
    if (this.releaseTimer) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
    }
    this.refs++;
    const socket = (this.socket ??= this.create());
    if (!socket.connected && !socket.active) socket.connect();
    return socket;
  }

  release(): void {
    this.refs = Math.max(0, this.refs - 1);
    if (this.refs > 0 || this.releaseTimer) return;
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = null;
      if (this.refs > 0) return;
      this.socket?.disconnect();
      this.socket = null;
      this.setStatus(INITIAL);
    }, RELEASE_DELAY_MS);
  }

  /** Al volver la conexión: no espera al próximo reintento del socket. */
  reconnect(): void {
    this.authRetries = 0;
    if (this.socket && !this.socket.connected) this.socket.connect();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getStatus = (): RealtimeStatus => this.status;

  private setStatus(next: RealtimeStatus): void {
    this.status = next;
    for (const l of this.listeners) l();
  }

  private create(): Socket {
    const socket = io(REALTIME_NAMESPACE, {
      path: REALTIME_PATH,
      addTrailingSlash: false,
      autoConnect: false,
      ...(this.withAuth ? { auth: (cb) => cb({ token: getAccessToken() ?? '' }) } : {}),
    });
    socket.on('connect', () => {
      this.authRetries = 0;
      this.setStatus({ connected: true, offlineSince: null });
    });
    socket.on('disconnect', () => {
      this.setStatus({ connected: false, offlineSince: Date.now() });
    });
    socket.on('connect_error', (err) => {
      if (!this.status.offlineSince) this.setStatus({ connected: false, offlineSince: Date.now() });
      // El servidor rechazó el token (vencido): se renueva y se reintenta a mano.
      if (err.message === 'unauthorized' && this.authRetries < MAX_AUTH_RETRIES) {
        this.authRetries++;
        void refreshSession().then(
          (session) => {
            if (session && this.socket === socket) socket.connect();
          },
          // Sin conexión: `reconnect()` lo retoma al volver.
          () => undefined,
        );
      }
    });
    return socket;
  }
}

const channels: Record<ChannelKind, Channel> = {
  staff: new Channel(true),
  public: new Channel(false),
};

export function reconnectRealtime(): void {
  channels.staff.reconnect();
  channels.public.reconnect();
}

export function useRealtimeStatus(kind: ChannelKind): RealtimeStatus {
  const channel = channels[kind];
  const online = useOnline();
  const status = useSyncExternalStore(channel.subscribe, channel.getStatus, () => INITIAL);
  // El socket tarda en notar un corte: sin conexión no hay nada en vivo.
  return online ? status : { ...status, connected: false };
}

/** Llama a `onReconnect` cada vez que el socket vuelve después de haberse caído. */
function useReconnect(kind: ChannelKind, enabled: boolean, onReconnect: () => void): void {
  const handler = useLatest(onReconnect);
  useEffect(() => {
    if (!enabled) return;
    const socket = channels[kind].acquire();
    // La primera conexión no cuenta: los datos recién se pidieron por REST.
    let hadConnection = socket.connected;
    const onConnect = () => {
      if (hadConnection) handler.current();
      hadConnection = true;
    };
    socket.on('connect', onConnect);
    return () => {
      socket.off('connect', onConnect);
      channels[kind].release();
    };
  }, [kind, enabled, handler]);
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

// ── Personal ─────────────────────────────────────────────────────────────

/**
 * Conecta el socket del personal (montado en el layout) y mantiene frescas las consultas: cada
 * evento de pedido invalida `['orders']` (listas, detalles, cocina) y también `['floor']`, porque
 * el plano muestra los pedidos por confirmar y listos de cada mesa. Los eventos del salón
 * invalidan ambos (una transferencia cambia la mesa de los pedidos).
 */
export function useStaffRealtime(enabled: boolean): void {
  const qc = useQueryClient();
  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ['orders'] });
    void qc.invalidateQueries({ queryKey: ['floor'] });
  };
  useOrderEvents(refreshAll, enabled);
  useFloorEvents(refreshAll, enabled);
  useReconnect('staff', enabled, refreshAll);
}

/** Escucha los eventos del salón (mesas, sesiones y transferencias). */
export function useFloorEvents(
  handler: (payload: FloorEventPayload) => void,
  enabled = true,
): void {
  const latest = useLatest(handler);
  useEffect(() => {
    if (!enabled) return;
    const socket = channels.staff.acquire();
    const on = (payload: FloorEventPayload) => latest.current(payload);
    for (const event of FLOOR_EVENTS) socket.on(event, on);
    return () => {
      for (const event of FLOOR_EVENTS) socket.off(event, on);
      channels.staff.release();
    };
  }, [enabled, latest]);
}

/** Escucha los eventos de pedido de las sucursales del usuario. */
export function useOrderEvents(
  handler: (payload: OrderEventPayload) => void,
  enabled = true,
): void {
  const latest = useLatest(handler);
  useEffect(() => {
    if (!enabled) return;
    const socket = channels.staff.acquire();
    const on = (payload: OrderEventPayload) => latest.current(payload);
    for (const event of ORDER_EVENTS) socket.on(event, on);
    return () => {
      for (const event of ORDER_EVENTS) socket.off(event, on);
      channels.staff.release();
    };
  }, [enabled, latest]);
}

// ── Público ──────────────────────────────────────────────────────────────

/**
 * Se une a una room pública (seguimiento o pantalla de retiro) y la vuelve a pedir en cada
 * reconexión. `handlers` se registran por nombre de evento.
 */
export function usePublicRoom(
  join: JoinRoom | null,
  handlers: Record<string, (payload: never) => void>,
  onReconnect?: () => void,
): RealtimeStatus {
  const latest = useLatest(handlers);
  const key = join ? JSON.stringify(join) : null;
  useEffect(() => {
    if (!key) return;
    const room = JSON.parse(key) as JoinRoom;
    const socket = channels.public.acquire();
    const doJoin = () => {
      socket.emit(JOIN_MESSAGE, room);
    };
    if (socket.connected) doJoin();
    socket.on('connect', doJoin);
    const bound = Object.keys(latest.current).map((event) => {
      const fn = (payload: unknown) => {
        const handler = latest.current[event] as ((p: unknown) => void) | undefined;
        handler?.(payload);
      };
      socket.on(event, fn);
      return [event, fn] as const;
    });
    return () => {
      socket.off('connect', doJoin);
      for (const [event, fn] of bound) socket.off(event, fn);
      channels.public.release();
    };
  }, [key, latest]);
  useReconnect('public', Boolean(key), () => onReconnect?.());
  return useRealtimeStatus('public');
}
