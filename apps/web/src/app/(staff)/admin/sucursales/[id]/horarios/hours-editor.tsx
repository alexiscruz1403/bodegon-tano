'use client';

import {
  type ClosureView,
  DAY_LABEL,
  type OpeningHourInput,
  WEEK_ORDER,
  closureInputSchema,
  crossesMidnight,
  openingHoursSchema,
  timeToMinutes,
} from '@gastro/shared';
import { ChevronLeft, Loader2, Plus, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RefreshButton } from '@/components/ui/refresh-button';
import { FormSkeleton, ListSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import {
  useAddClosure,
  useBranch,
  useClosures,
  useOpeningHours,
  useRemoveClosure,
  useSaveOpeningHours,
} from '@/lib/branches';
import { useUnsavedGuard } from '@/lib/unsaved';
import { cn } from '@/lib/utils';

type Slot = Omit<OpeningHourInput, 'dayOfWeek'>;
type Week = Record<number, Slot[]>;

const DEFAULT_SLOT: Slot = { opensAt: '12:00', closesAt: '15:30' };

function toWeek(hours: OpeningHourInput[]): Week {
  const week: Week = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  for (const h of hours) week[h.dayOfWeek]!.push({ opensAt: h.opensAt, closesAt: h.closesAt });
  return week;
}

function fromWeek(week: Week): OpeningHourInput[] {
  return WEEK_ORDER.flatMap((d) => week[d]!.map((s) => ({ dayOfWeek: d, ...s })));
}

const dateLabel = (date: string) =>
  new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

/** Horario semanal y cierres excepcionales de una sucursal (RF-SCH-01, RF-SCH-02). */
export function HoursEditor({ branchId }: { branchId: string }) {
  const branch = useBranch(branchId);
  const hours = useOpeningHours(branchId);
  const save = useSaveOpeningHours(branchId);
  /** Cambios sin guardar; sin borrador se muestra lo que vino del servidor. */
  const [draft, setDraft] = useState<Week | null>(null);
  const [error, setError] = useState<string | null>(null);
  const week = draft ?? (hours.data ? toWeek(hours.data) : null);
  const dirty = draft !== null;

  const onSave = async () => {
    if (!week) return false;
    const parsed = openingHoursSchema.safeParse({ hours: fromWeek(week) });
    if (!parsed.success) {
      setError('Revisá las franjas: cada una tiene que abrir y cerrar a horas distintas.');
      return false;
    }
    try {
      await save.mutateAsync(parsed.data);
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
    setDraft(null);
    toast.success('Horario guardado');
    return true;
  };
  const discard = () => {
    setDraft(null);
    setError(null);
  };
  useUnsavedGuard({
    dirty,
    onSave,
    onDiscard: discard,
    description: 'Cambiaste el horario semanal.',
  });

  if (branch.error) return <ErrorBanner error={branch.error} />;
  if (hours.error) return <ErrorBanner error={hours.error} />;
  if (branch.isPending || hours.isPending || !week) return <FormSkeleton fields={7} />;

  const update = (day: number, slots: Slot[]) => {
    setDraft({ ...week, [day]: slots });
    setError(null);
  };

  return (
    <section className="enter max-w-[760px]">
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
        <Link href="/admin/sucursales">
          <ChevronLeft aria-hidden />
          Sucursales
        </Link>
      </Button>
      <header className="mb-5 flex flex-wrap items-start gap-3">
        <div className="grow">
          <h1 className="text-3xl tracking-tight">Horarios de {branch.data.name}</h1>
          <p className="text-sm text-mute">
            Fuera de horario la carta muestra el local cerrado y no toma pedidos.
          </p>
        </div>
        {branch.data.isOpen ? (
          <Badge tone="ok">Abierta ahora</Badge>
        ) : (
          <Badge tone="warn">Cerrada ahora</Badge>
        )}
        <RefreshButton className="-mt-1.5" keys={[['branches']]} />
      </header>

      <div className="rounded-xl bg-panel p-4 shadow-mise sm:p-5">
        <h2 className="text-lg">Horario semanal</h2>
        <p className="mb-3 text-sm text-mute">
          Puede haber más de una franja por día. Si cierra después de medianoche, la franja sigue
          perteneciendo al día en que abrió. Sin ninguna franja cargada, la sucursal figura siempre
          abierta.
        </p>
        <ul className="divide-y">
          {WEEK_ORDER.map((day) => (
            <DayRow
              key={day}
              day={day}
              slots={week[day]!}
              onChange={(slots) => update(day, slots)}
            />
          ))}
        </ul>
        <WeekBars week={week} />
        {error && (
          <p role="alert" className="mt-3 text-sm text-bad">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          {dirty && (
            <Button variant="ghost" onClick={discard}>
              Descartar cambios
            </Button>
          )}
          <Button onClick={() => void onSave()} disabled={!dirty || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Guardar horario
          </Button>
        </div>
      </div>

      <Closures branchId={branchId} />
    </section>
  );
}

function DayRow({
  day,
  slots,
  onChange,
}: {
  day: number;
  slots: Slot[];
  onChange: (slots: Slot[]) => void;
}) {
  const label = DAY_LABEL[day]!;
  const open = slots.length > 0;
  const set = (i: number, patch: Partial<Slot>) =>
    onChange(slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const last = slots.at(-1);

  return (
    <li className="grid grid-cols-[1fr_auto] items-start gap-3 py-3 sm:grid-cols-[96px_auto_minmax(0,1fr)]">
      <b className="pt-2 text-sm">{label}</b>
      <Switch
        className="mt-2"
        checked={open}
        aria-label={`Abre el ${label.toLowerCase()}`}
        onCheckedChange={(on) => onChange(on ? [DEFAULT_SLOT] : [])}
      />
      <div className="flex flex-wrap items-center gap-2 max-sm:col-span-2">
        {!open && <span className="pt-2 text-sm text-mute">Cerrado</span>}
        {slots.map((s, i) => (
          <span
            key={i}
            className="flex items-center gap-1 rounded-lg bg-sunk py-1 pr-1 pl-2 text-sm"
          >
            <input
              type="time"
              value={s.opensAt}
              aria-label={`${label}, franja ${i + 1}, abre`}
              onChange={(e) => set(i, { opensAt: e.target.value })}
              className="rounded bg-transparent tabular-nums focus-visible:ring-2 focus-visible:ring-acc focus-visible:outline-none"
            />
            <span className="text-mute">a</span>
            <input
              type="time"
              value={s.closesAt}
              aria-label={`${label}, franja ${i + 1}, cierra`}
              onChange={(e) => set(i, { closesAt: e.target.value })}
              className={cn(
                'rounded bg-transparent tabular-nums focus-visible:ring-2 focus-visible:ring-acc focus-visible:outline-none',
                s.opensAt === s.closesAt && 'text-bad',
              )}
            />
            {crossesMidnight(s) && s.opensAt !== s.closesAt && (
              <span className="text-xs text-mute">(día siguiente)</span>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`Quitar franja ${s.opensAt} a ${s.closesAt}`}
              onClick={() => onChange(slots.filter((_, j) => j !== i))}
            >
              <X aria-hidden />
            </Button>
          </span>
        ))}
        {open && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange([
                ...slots,
                last && timeToMinutes(last.closesAt) < timeToMinutes('20:00')
                  ? { opensAt: '20:00', closesAt: '23:30' }
                  : DEFAULT_SLOT,
              ])
            }
          >
            <Plus aria-hidden />
            Franja
          </Button>
        )}
      </div>
    </li>
  );
}

/** Marcas cada 2 horas, de 06 a 06. */
const HOUR_MARKS = Array.from({ length: 13 }, (_, i) => i * 2);

/**
 * Vista de la semana de 06 a 06 para ver huecos de un vistazo. En pantallas angostas se desplaza
 * hacia los costados y el día queda fijo a la izquierda.
 */
function WeekBars({ week }: { week: Week }) {
  const START = 6 * 60;
  const pct = (m: number) => (((m - START + 1440) % 1440) / 1440) * 100;
  const day =
    'sticky left-0 z-10 flex w-10 shrink-0 items-center self-stretch bg-panel text-xs text-mute';
  return (
    <div className="mt-4 overflow-x-auto" aria-hidden data-testid="week-bars">
      <div className="min-w-[560px] pr-3">
        <div className="relative">
          {/* Líneas guía, detrás de las barras. */}
          <div className="absolute inset-y-0 right-0 left-10">
            {HOUR_MARKS.map((h) => (
              <i
                key={h}
                className="absolute inset-y-0 border-l border-line"
                style={{ left: `${(h / 24) * 100}%` }}
              />
            ))}
          </div>
          {WEEK_ORDER.map((d) => (
            <div key={d} className="flex h-6 items-center">
              <span className={day}>{DAY_LABEL[d]!.slice(0, 3)}</span>
              <div className="relative h-2.5 grow rounded-full bg-sunk/70">
                {week[d]!.map((s, i) => {
                  const from = pct(timeToMinutes(s.opensAt));
                  let to = pct(timeToMinutes(s.closesAt));
                  if (to <= from) to = 100;
                  return (
                    <i
                      key={i}
                      className="absolute inset-y-0 rounded-full bg-acc"
                      style={{ left: `${from}%`, width: `${to - from}%` }}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="flex h-5">
          <span className={day} />
          <div className="relative grow text-[11px] text-mute tabular-nums">
            {HOUR_MARKS.map((h) => (
              <span
                key={h}
                // La primera no se centra: la taparía la columna fija de los días.
                className={cn('absolute top-1', h > 0 && '-translate-x-1/2')}
                style={{ left: `${(h / 24) * 100}%` }}
              >
                {String((h + 6) % 24).padStart(2, '0')}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Closures({ branchId }: { branchId: string }) {
  const closures = useClosures(branchId);
  const remove = useRemoveClosure(branchId);
  const [adding, setAdding] = useState(false);

  return (
    <div className="mt-6 rounded-xl bg-panel p-4 shadow-mise sm:p-5">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 className="text-lg">Cierres excepcionales</h2>
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          Agregar cierre
        </Button>
      </div>
      <p className="mb-3 text-sm text-mute">
        Feriados o vacaciones. Tienen prioridad sobre el horario semanal.
      </p>
      {closures.isPending ? (
        <ListSkeleton rows={2} />
      ) : closures.error ? (
        <ErrorBanner error={closures.error} />
      ) : closures.data.length === 0 ? (
        <p className="py-4 text-sm text-mute">No hay cierres próximos.</p>
      ) : (
        <ul className="divide-y">
          {closures.data.map((c: ClosureView) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="w-32 font-semibold capitalize">{dateLabel(c.date)}</span>
              <span className="grow text-mute">{c.reason ?? 'Sin motivo'}</span>
              <Button
                variant="ghost"
                size="icon"
                className="size-9"
                aria-label={`Quitar el cierre del ${dateLabel(c.date)}`}
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(c.id, {
                    onSuccess: () => toast.success('Cierre quitado'),
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ClosureDialog branchId={branchId} open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function ClosureDialog({
  branchId,
  open,
  onClose,
}: {
  branchId: string;
  open: boolean;
  onClose: () => void;
}) {
  const add = useAddClosure(branchId);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setDate('');
    setReason('');
    setError(null);
    onClose();
  };

  const submit = async () => {
    const parsed = closureInputSchema.safeParse({ date, reason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Revisá los datos.');
      return false;
    }
    try {
      await add.mutateAsync(parsed.data);
    } catch (err) {
      setError(errorMessage(err));
      return false;
    }
    toast.success('Cierre agregado');
    close();
    return true;
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };
  const leave = useUnsavedGuard({
    dirty: open && (date !== '' || reason !== ''),
    onSave: submit,
    onDiscard: close,
    description: 'El cierre no se agregó.',
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && leave(close)}>
      <DialogContent
        title="Agregar cierre"
        description="Ese día la carta muestra el local cerrado con el motivo."
      >
        <form onSubmit={onSubmit} noValidate className="mt-4 grid gap-4">
          <div className="max-w-[220px]">
            <Label htmlFor="closure-date">Fecha</Label>
            <Input
              id="closure-date"
              type="date"
              value={date}
              aria-invalid={Boolean(error) && !date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="closure-reason">Motivo (opcional)</Label>
            <Input
              id="closure-reason"
              placeholder="Ej. Feriado, vacaciones"
              value={reason}
              maxLength={160}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <FieldError message={error ?? undefined} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={add.isPending}>
              {add.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Agregar cierre
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
