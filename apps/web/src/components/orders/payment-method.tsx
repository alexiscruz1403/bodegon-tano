'use client';

import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@gastro/shared';
import { Banknote, CircleEllipsis, CreditCard, Landmark } from 'lucide-react';
import { cn } from '@/lib/utils';

const ICON: Record<PaymentMethod, typeof Banknote> = {
  CASH: Banknote,
  CARD: CreditCard,
  TRANSFER: Landmark,
  OTHER: CircleEllipsis,
};

/** Selector de medio de pago en tarjetas (radio accesible). */
export function PaymentMethodPicker({
  value,
  onChange,
  name = 'payment-method',
}: {
  value: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
  name?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13.5px] font-semibold">Medio de pago</legend>
      <div className="grid grid-cols-2 gap-2">
        {PAYMENT_METHODS.map((m) => {
          const Icon = ICON[m];
          return (
            <label
              key={m}
              className={cn(
                'flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 text-[14.5px] font-semibold shadow-[inset_0_0_0_1px_var(--line2)] has-focus-visible:outline-2 has-focus-visible:outline-acc',
                value === m && 'bg-acc-soft shadow-[inset_0_0_0_2px_var(--acc)]',
              )}
            >
              <input
                type="radio"
                name={name}
                value={m}
                checked={value === m}
                onChange={() => onChange(m)}
                className="sr-only"
              />
              <Icon className="size-4 text-mute" aria-hidden />
              {PAYMENT_METHOD_LABEL[m]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
