import { Check } from 'lucide-react';

/** Leyenda del plano en vivo (DESIGN §12.4: siempre visible). */
export function FloorLegend() {
  const item = 'flex items-center gap-1.5';
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-mute" aria-label="Referencias">
      <li className={item}>
        <span className="size-3.5 rounded bg-panel shadow-mise" aria-hidden />
        Libre
      </li>
      <li className={item}>
        <span className="size-3.5 rounded bg-ink" aria-hidden />
        Ocupada
      </li>
      <li className={item}>
        <span
          className="size-3.5 rounded bg-panel shadow-[inset_0_0_0_2px_var(--warn)]"
          aria-hidden
        />
        Reservada
      </li>
      <li className={item}>
        <span
          className="size-3.5 rounded bg-panel outline-2 outline-offset-2 outline-acc"
          aria-hidden
        />
        Mis mesas
      </li>
      <li className={item}>
        <span
          className="grid size-4 place-items-center rounded-full bg-warn text-[10px] font-bold text-white"
          aria-hidden
        >
          1
        </span>
        Por confirmar
      </li>
      <li className={item}>
        <span className="grid size-4 place-items-center rounded-full bg-ok text-white" aria-hidden>
          <Check className="size-2.5" strokeWidth={3} />
        </span>
        Listo para llevar
      </li>
    </ul>
  );
}
