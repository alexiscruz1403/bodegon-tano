'use client';

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { THEME_LABEL, THEME_PREFS, type ThemePref, useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const ICON: Record<ThemePref, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };

/** Selector de modo en tres segmentos (Sistema, Claro, Oscuro). */
export function ThemeToggle({ className }: { className?: string }) {
  const { pref, setPref } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Modo de color"
      className={cn('grid grid-cols-3 gap-0.5 rounded-md bg-sunk p-0.5', className)}
    >
      {THEME_PREFS.map((option) => {
        const Icon = ICON[option];
        const checked = option === pref;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={checked}
            title={THEME_LABEL[option]}
            onClick={() => setPref(option)}
            className={cn(
              'flex min-h-8 items-center justify-center gap-1.5 rounded-sm text-xs font-medium text-mute transition-colors hover:text-ink',
              checked && 'bg-panel text-ink shadow-mise',
            )}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden />
            {THEME_LABEL[option]}
          </button>
        );
      })}
    </div>
  );
}

/** Variante compacta: un botón que pasa por Sistema, Claro y Oscuro. */
export function ThemeCycleButton({ className }: { className?: string }) {
  const { pref, setPref } = useTheme();
  const next = THEME_PREFS[(THEME_PREFS.indexOf(pref) + 1) % THEME_PREFS.length]!;
  const Icon = ICON[pref];
  return (
    <button
      type="button"
      onClick={() => setPref(next)}
      aria-label={`Modo de color: ${THEME_LABEL[pref]}. Cambiar a ${THEME_LABEL[next]}`}
      title={`Modo ${THEME_LABEL[pref].toLowerCase()}`}
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full text-mute transition-[color,background-color,transform] duration-150 ease-out hover:bg-sunk hover:text-ink active:scale-[0.97]',
        className,
      )}
    >
      <Icon className="size-[18px]" aria-hidden />
    </button>
  );
}
