'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/** Lo que tarda en irse el diálogo más lento (ver las animaciones de abajo). */
const EXIT_MS = 220;

/**
 * Diálogo que conserva lo último que mostró mientras se cierra. Casi todos dependen del dato que se
 * está editando: sin esto, al limpiarlo cambiaría el texto (o se cortaría) durante la salida.
 */
export function Dialog({ children, ...props }: ComponentProps<typeof DialogPrimitive.Root>) {
  const { open } = props;
  const [kept, setKept] = useState<ReactNode>(null);
  if (open && kept !== children) setKept(children);

  useEffect(() => {
    if (open !== false) return;
    const id = setTimeout(() => setKept(null), EXIT_MS);
    return () => clearTimeout(id);
  }, [open]);

  return (
    <DialogPrimitive.Root {...props}>
      {open === false && kept !== null ? kept : children}
    </DialogPrimitive.Root>
  );
}
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const overlay =
  'fixed inset-0 z-40 bg-black/40 data-[state=open]:animate-[fade-in_180ms_ease-out] data-[state=closed]:animate-[fade-out_180ms_ease-in]';

/** Diálogo centrado. En mobile ocupa el ancho con márgenes. */
export function DialogContent({
  className,
  children,
  title,
  description,
  hideClose,
  overlayClassName,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  title: ReactNode;
  description?: ReactNode;
  hideClose?: boolean;
  overlayClassName?: string;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={cn(overlay, overlayClassName)} />
      <DialogPrimitive.Content
        className={cn(
          'fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-raise p-5 shadow-mise-lg focus:outline-none data-[state=closed]:animate-[pop-out_140ms_ease-in] data-[state=open]:animate-[pop-in_200ms_var(--ease-out)]',
          className,
        )}
        {...props}
      >
        <DialogPrimitive.Title className="pr-8 text-lg">{title}</DialogPrimitive.Title>
        {description ? (
          <DialogPrimitive.Description className="mt-1.5 text-sm text-mute">
            {description}
          </DialogPrimitive.Description>
        ) : (
          <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
        )}
        {children}
        {!hideClose && (
          <DialogPrimitive.Close
            className="absolute top-3.5 right-3.5 grid size-8 place-items-center rounded-sm text-mute hover:bg-sunk hover:text-ink"
            aria-label="Cerrar"
          >
            <X className="size-4" aria-hidden />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mt-5 flex justify-end gap-2', className)} {...props} />;
}

/** Panel que entra desde abajo en mobile y desde la derecha en escritorio. */
export function SheetContent({
  className,
  children,
  title,
  description,
  footer,
  side = 'auto',
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  side?: 'auto' | 'bottom';
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlay} />
      <DialogPrimitive.Content
        className={cn(
          'fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl bg-raise shadow-mise-lg focus:outline-none data-[state=closed]:animate-[sheet-down_200ms_ease-in] data-[state=open]:animate-[sheet-up_320ms_var(--ease-drawer)]',
          side === 'auto' &&
            'sm:inset-y-0 sm:right-0 sm:left-auto sm:max-h-none sm:w-[420px] sm:rounded-none sm:data-[state=closed]:animate-[sheet-right_200ms_ease-in] sm:data-[state=open]:animate-[sheet-left_320ms_var(--ease-drawer)]',
          side === 'bottom' && 'mx-auto max-w-[560px]',
          className,
        )}
        {...props}
      >
        <div className="flex items-center gap-2 px-5 pt-4 pb-3">
          <div className="grow">
            <DialogPrimitive.Title className="text-[17px]">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className={description ? 'text-sm text-mute' : 'sr-only'}>
              {description ?? title}
            </DialogPrimitive.Description>
          </div>
          <DialogPrimitive.Close
            className="grid size-9 place-items-center rounded-sm text-mute hover:bg-sunk hover:text-ink"
            aria-label="Cerrar"
          >
            <X className="size-[18px]" aria-hidden />
          </DialogPrimitive.Close>
        </div>
        <div className="grow overflow-y-auto px-5 pb-4">{children}</div>
        {footer && (
          <div className="border-t px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
