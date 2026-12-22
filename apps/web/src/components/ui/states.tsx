import { CircleAlert, type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';
import { ApiRequestError, NetworkError } from '@/lib/api-client';

export function errorMessage(error: unknown, fallback = 'Algo salió mal. Probá de nuevo.'): string {
  return error instanceof ApiRequestError || error instanceof NetworkError
    ? error.message
    : fallback;
}

/** Aviso de un cambio hecho sin conexión, que quedó en cola. */
export const savedMessage = (orderNumber: number) =>
  `#${orderNumber}: guardado, se envía al volver la conexión`;

export function ErrorBanner({ error }: { error: unknown }) {
  return (
    <div role="alert" className="flex gap-2 rounded-md bg-bad/10 px-3 py-2.5 text-sm text-bad">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {errorMessage(error)}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="grid place-items-center px-4 py-16 text-center">
      <span className="mb-3 grid size-12 place-items-center rounded-xl bg-sunk text-mute">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-[40ch] text-sm text-mute">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
