import { type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** `<select>` nativo con el estilo de los inputs: en mobile abre el selector del sistema. */
export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'min-h-10 min-w-0 rounded-md bg-panel px-3 py-2 text-base shadow-[inset_0_0_0_1px_var(--line2)] focus:shadow-[inset_0_0_0_1px_var(--acc)] focus:outline-none aria-invalid:shadow-[inset_0_0_0_1px_var(--bad)] sm:text-[14.5px]',
        className,
      )}
      {...props}
    />
  );
}
