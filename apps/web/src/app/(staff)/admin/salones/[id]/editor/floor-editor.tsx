'use client';

import {
  type DiningArea,
  type DiningTable,
  FLOOR_GRID,
  type LayoutTable,
  TABLE_DEFAULTS,
  TABLE_MAX_SIZE,
  TABLE_MIN_SIZE,
  TABLE_ROTATIONS,
  TableShape,
  keepsAspect,
  layoutInputSchema,
  snapToGrid,
} from '@gastro/shared';
import {
  ArrowLeft,
  Circle,
  Loader2,
  Move,
  Pencil,
  QrCode,
  RectangleHorizontal,
  Square,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import { FloorCanvas } from '@/components/floor/floor-canvas';
import { QrDialog } from '@/components/floor/qr-dialog';
import { TableTile } from '@/components/floor/table-tile';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  SheetContent,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FloorSkeleton, Skeleton } from '@/components/ui/skeleton';
import { ErrorBanner, errorMessage } from '@/components/ui/states';
import { useAreas, useSaveLayout } from '@/lib/floor';
import { plural } from '@/lib/format';
import { useCurrentBranch } from '@/lib/branch';
import { useUnsavedGuard } from '@/lib/unsaved';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';

/** Mesa en edición. `key` identifica también a las nuevas, que todavía no tienen id. */
type Draft = Omit<LayoutTable, 'areaId'> & { key: string; areaId: string };

const SHAPE_LABEL: Record<TableShape, string> = {
  ROUND: 'Redonda',
  SQUARE: 'Cuadrada',
  RECTANGLE: 'Rectangular',
};
const SHAPE_ICON = { ROUND: Circle, SQUARE: Square, RECTANGLE: RectangleHorizontal };

const toDraft = (t: DiningTable): Draft => ({
  key: t.id,
  id: t.id,
  areaId: t.areaId,
  label: t.label,
  capacity: t.capacity,
  shape: t.shape,
  posX: t.posX,
  posY: t.posY,
  width: t.width,
  height: t.height,
  rotation: (TABLE_ROTATIONS as readonly number[]).includes(t.rotation)
    ? (t.rotation as Draft['rotation'])
    : 0,
});

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** Qué cambió respecto de lo guardado, para el aviso al salir. */
function describeChanges(saved: Draft[], drafts: Draft[]): string {
  const byId = new Map(saved.map((t) => [t.id, t]));
  let moved = 0;
  let edited = 0;
  for (const d of drafts) {
    const s = d.id ? byId.get(d.id) : undefined;
    if (!s) continue;
    if (s.posX !== d.posX || s.posY !== d.posY) moved++;
    else if (JSON.stringify(s) !== JSON.stringify(d)) edited++;
  }
  const added = drafts.filter((d) => !d.id).length;
  const removed = saved.filter((s) => !drafts.some((d) => d.id === s.id)).length;
  const parts = [
    moved && `moviste ${plural(moved, 'mesa')}`,
    edited && `editaste ${plural(edited, 'mesa')}`,
    added && `agregaste ${added}`,
    removed && `quitaste ${removed}`,
  ].filter(Boolean) as string[];
  if (parts.length === 0) return 'Hay cambios en el plano.';
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0]!;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** Editor visual del plano (DESIGN §12.7, §10.2, §10.4). Se guarda todo junto con "Guardar plano". */
export function FloorEditor({ areaId }: { areaId: string }) {
  const branch = useCurrentBranch();
  const areas = useAreas(branch?.id);
  const area = areas.data?.find((a) => a.id === areaId);

  if (areas.isPending) {
    return (
      <section className="grid gap-4 p-4 md:p-6">
        <Skeleton className="h-8 w-56" />
        <FloorSkeleton />
      </section>
    );
  }
  if (areas.error) return <ErrorBanner error={areas.error} />;
  if (!area) return <ErrorBanner error={new Error('Este salón no existe o está inactivo.')} />;
  return <Editor key={area.id} area={area} areas={areas.data} />;
}

function Editor({ area, areas }: { area: DiningArea; areas: DiningArea[] }) {
  const save = useSaveLayout(area.id);
  const initial = useMemo(() => area.tables.map(toDraft), [area.tables]);
  const [saved, setSaved] = useState<Draft[]>(initial);
  const [drafts, setDrafts] = useState<Draft[]>(initial);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Draft | null>(null);
  /** Propiedades en un panel, donde no entran al lado del lienzo. */
  const [sheetOpen, setSheetOpen] = useState(false);
  const wide = useMediaQuery('(min-width: 901px)', true);
  const [qrFor, setQrFor] = useState<DiningTable | null>(null);
  const tileRefs = useRef(new Map<string, HTMLButtonElement>());

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(drafts), [saved, drafts]);
  const visible = drafts.filter((d) => d.areaId === area.id);
  const selected = drafts.find((d) => d.key === selectedKey) ?? null;
  const occupiedIds = new Set(area.tables.filter((t) => t.status === 'OCCUPIED').map((t) => t.id));

  const patch = useCallback((key: string, change: Partial<Draft>) => {
    setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...change } : d)));
  }, []);

  // ── Guardar ─────────────────────────────────────────────────────────────

  const doSave = async () => {
    const body = {
      tables: drafts.map(
        ({ id, label, capacity, shape, posX, posY, width, height, rotation, areaId }) => ({
          ...(id ? { id } : {}),
          label,
          capacity,
          shape,
          posX,
          posY,
          width,
          height,
          rotation,
          ...(areaId !== area.id ? { areaId } : {}),
        }),
      ),
    };
    const parsed = layoutInputSchema.safeParse(body);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Revisá los datos de las mesas.');
      return false;
    }
    try {
      const next = (await save.mutateAsync(parsed.data)).tables.map(toDraft);
      setSaved(next);
      setDrafts(next);
      setSelectedKey((k) => (k && next.some((t) => t.key === k) ? k : null));
      toast.success('Plano guardado');
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };

  useUnsavedGuard({
    dirty,
    onSave: doSave,
    onDiscard: () => setDrafts(saved),
    description: () => describeChanges(saved, drafts),
  });

  // ── Agregar y quitar ────────────────────────────────────────────────────

  const nextLabel = () => {
    const labels = [
      ...areas.flatMap((a) => a.tables.map((t) => t.label)),
      ...drafts.map((d) => d.label),
    ];
    return String(Math.max(0, ...labels.map((l) => Number(l)).filter(Number.isFinite)) + 1);
  };

  const freeSpot = (w: number, h: number) => {
    const overlaps = (x: number, y: number) =>
      visible.some(
        (d) =>
          x < d.posX + d.width + 10 &&
          x + w + 10 > d.posX &&
          y < d.posY + d.height + 10 &&
          y + h + 10 > d.posY,
      );
    for (let y = 20; y + h <= area.height; y += 20) {
      for (let x = 20; x + w <= area.width; x += 20) {
        if (!overlaps(x, y)) return { posX: x, posY: y };
      }
    }
    return { posX: 20, posY: 20 };
  };

  const add = (shape: TableShape) => {
    const { width, height, capacity } = TABLE_DEFAULTS[shape];
    const label = nextLabel();
    const key = `new-${crypto.randomUUID()}`;
    const draft: Draft = {
      key,
      areaId: area.id,
      label,
      capacity,
      shape,
      width,
      height,
      rotation: 0,
      ...freeSpot(width, height),
    };
    setDrafts((list) => [...list, draft]);
    setSelectedKey(key);
    toast(`Mesa ${label} agregada`, {
      action: {
        label: 'Deshacer',
        onClick: () => {
          setDrafts((list) => list.filter((d) => d.key !== key));
          setSelectedKey((k) => (k === key ? null : k));
        },
      },
    });
  };

  const remove = (draft: Draft) => {
    const index = drafts.findIndex((d) => d.key === draft.key);
    setDrafts((list) => list.filter((d) => d.key !== draft.key));
    setSelectedKey(null);
    setDeleting(null);
    toast(`Mesa ${draft.label} quitada`, {
      description: 'Se da de baja al guardar el plano.',
      action: {
        label: 'Deshacer',
        onClick: () => setDrafts((list) => [...list.slice(0, index), draft, ...list.slice(index)]),
      },
    });
  };

  // ── Arrastrar y redimensionar ───────────────────────────────────────────

  const startPointer = (e: PointerEvent<HTMLElement>, draft: Draft, mode: 'move' | 'resize') => {
    if (e.button !== 0) return;
    // Con el dedo, primero se elige con un toque; hasta entonces el gesto desplaza la pantalla.
    if (e.pointerType === 'touch' && draft.key !== selectedKey) return;
    e.stopPropagation();
    setSelectedKey(draft.key);
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const y0 = e.clientY;
    const start = { ...draft };
    let moved = false;

    const onMove = (ev: globalThis.PointerEvent) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) setDragging(draft.key);
      moved = true;
      if (mode === 'move') {
        patch(draft.key, {
          posX: clamp(snapToGrid(start.posX + dx), 0, area.width - start.width),
          posY: clamp(snapToGrid(start.posY + dy), 0, area.height - start.height),
        });
      } else {
        const width = clamp(
          snapToGrid(start.width + dx),
          TABLE_MIN_SIZE,
          Math.min(TABLE_MAX_SIZE, area.width - start.posX),
        );
        const height = keepsAspect(start.shape)
          ? width
          : clamp(
              snapToGrid(start.height + dy),
              TABLE_MIN_SIZE,
              Math.min(TABLE_MAX_SIZE, area.height - start.posY),
            );
        patch(draft.key, { width, height });
      }
    };
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      setDragging(null);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  const onTileKey = (e: KeyboardEvent<HTMLButtonElement>, draft: Draft) => {
    const step = e.shiftKey ? 1 : FLOOR_GRID;
    const delta = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[e.key];
    if (delta) {
      e.preventDefault();
      patch(draft.key, {
        posX: clamp(draft.posX + delta[0]!, 0, area.width - draft.width),
        posY: clamp(draft.posY + delta[1]!, 0, area.height - draft.height),
      });
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      setDeleting(draft);
    }
  };

  const askDelete = (draft: Draft) => {
    setSheetOpen(false);
    setDeleting(draft);
  };

  const properties = selected ? (
    <Properties
      key={selected.key}
      draft={selected}
      areas={areas}
      occupied={Boolean(selected.id && occupiedIds.has(selected.id))}
      onChange={(change) => patch(selected.key, change)}
      onDelete={() => askDelete(selected)}
      onQr={
        selected.id
          ? () => {
              setSheetOpen(false);
              setQrFor(area.tables.find((t) => t.id === selected.id) ?? null);
            }
          : undefined
      }
    />
  ) : null;

  // ── Vista ───────────────────────────────────────────────────────────────

  return (
    <section className="enter flex min-h-[calc(100dvh-56px-var(--banner-h))] flex-1 flex-col md:min-h-[calc(100dvh-var(--banner-h))]">
      <header className="flex flex-wrap items-center gap-3 px-4 pt-4 pb-3 md:px-6">
        <h1 className="text-2xl tracking-tight">Plano de {area.name}</h1>
        <span role="status" className={cn('text-sm', dirty ? 'font-medium text-acc' : 'text-mute')}>
          {dirty ? 'Cambios sin guardar' : 'Guardado'}
        </span>
        <span className="grow" />
        <Button asChild variant="ghost">
          <Link href="/admin/salones">
            <ArrowLeft aria-hidden />
            Salones
          </Link>
        </Button>
        <Button disabled={!dirty || save.isPending} onClick={() => void doSave()}>
          {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Guardar plano
        </Button>
      </header>

      <div className="grid flex-1 border-t min-[901px]:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-1.5 border-b px-4 py-2.5 md:px-6">
            <nav aria-label="Salones" className="flex flex-wrap gap-1">
              {areas.map((a) => (
                <Link
                  key={a.id}
                  href={`/admin/salones/${a.id}/editor`}
                  aria-current={a.id === area.id ? 'page' : undefined}
                  className={cn(
                    'rounded-md px-2.5 py-1.5 text-[13px] font-semibold',
                    a.id === area.id ? 'bg-ink text-panel' : 'text-mute hover:bg-sunk',
                  )}
                >
                  {a.name}
                </Link>
              ))}
            </nav>
            <span className="grow" />
            {(Object.keys(SHAPE_LABEL) as TableShape[]).map((shape) => {
              const Icon = SHAPE_ICON[shape];
              return (
                <Button key={shape} size="sm" variant="secondary" onClick={() => add(shape)}>
                  <Icon aria-hidden />
                  {SHAPE_LABEL[shape]}
                </Button>
              );
            })}
          </div>

          <div className="relative flex-1 p-4 md:p-6">
            <FloorCanvas
              width={area.width}
              height={area.height}
              onBackgroundClick={() => setSelectedKey(null)}
            >
              {visible.map((d) => (
                <TableTile
                  key={d.key}
                  ref={(el) => {
                    if (el) tileRefs.current.set(d.key, el);
                    else tileRefs.current.delete(d.key);
                  }}
                  table={d}
                  selected={d.key === selectedKey}
                  dragging={d.key === dragging}
                  aria-label={`Mesa ${d.label}, ${SHAPE_LABEL[d.shape].toLowerCase()}, ${plural(d.capacity, 'persona')}`}
                  aria-pressed={d.key === selectedKey}
                  className={cn(d.key === dragging ? 'cursor-grabbing' : 'cursor-grab')}
                  style={{ touchAction: d.key === selectedKey ? 'none' : 'manipulation' }}
                  onClick={() => setSelectedKey(d.key)}
                  onPointerDown={(e) => startPointer(e, d, 'move')}
                  onFocus={() => setSelectedKey(d.key)}
                  onKeyDown={(e) => onTileKey(e, d)}
                >
                  {d.key === selectedKey && (
                    <span
                      aria-hidden
                      data-testid="resize-handle"
                      className="absolute -right-3 -bottom-3 grid size-6 cursor-nwse-resize touch-none place-items-center pointer-coarse:-right-5 pointer-coarse:-bottom-5 pointer-coarse:size-10"
                      onPointerDown={(e) => startPointer(e, d, 'resize')}
                    >
                      <span className="size-3 rounded-[3px] bg-panel ring-2 ring-acc" />
                    </span>
                  )}
                </TableTile>
              ))}
              {visible.length === 0 && (
                <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-mute">
                  {area.name} no tiene mesas. Agregá la primera con los botones de arriba.
                </p>
              )}
            </FloorCanvas>
          </div>
        </div>

        {wide && (
          <aside className="border-l p-4">
            {properties ?? (
              <div className="grid justify-items-center gap-1 px-2 py-10 text-center text-sm text-mute">
                <Move className="mb-1 size-5" aria-hidden />
                <b className="text-ink">Elegí una mesa</b>
                Arrastrala para moverla y tirá de la esquina para cambiar el tamaño.
              </div>
            )}
          </aside>
        )}
      </div>

      {!wide && (
        <div className="sticky bottom-0 z-20 flex min-h-16 items-center gap-3 border-t bg-panel/95 px-4 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] backdrop-blur">
          {selected ? (
            <>
              <p className="grow text-sm">
                <b className="block font-semibold">Mesa {selected.label}</b>
                <span className="text-[13px] text-mute">Arrastrala para moverla.</span>
              </p>
              <Button variant="secondary" onClick={() => setSheetOpen(true)}>
                <Pencil aria-hidden />
                Editar mesa
              </Button>
            </>
          ) : (
            <p className="text-sm text-mute">Tocá una mesa para moverla o editarla.</p>
          )}
        </div>
      )}

      <Dialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        {deleting && (
          <DialogContent
            role="alertdialog"
            title={`¿Quitar la mesa ${deleting.label}?`}
            description={
              deleting.id && occupiedIds.has(deleting.id)
                ? 'La mesa está ocupada: cerrala o transferila antes de quitarla del plano.'
                : 'Al guardar el plano, su QR deja de funcionar. Si después creás otra mesa con el mismo número, vuelve con el mismo QR.'
            }
          >
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost">Cancelar</Button>
              </DialogClose>
              <Button
                className="bg-bad hover:bg-[color-mix(in_srgb,var(--bad)_88%,#000)]"
                disabled={Boolean(deleting.id && occupiedIds.has(deleting.id))}
                onClick={() => remove(deleting)}
              >
                Quitar mesa
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={!wide && sheetOpen && Boolean(selected)} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          title={selected ? `Mesa ${selected.label}` : ''}
          // Sin foco en el primer campo: en el celular abriría el teclado y taparía el panel.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
        >
          {properties}
        </SheetContent>
      </Dialog>

      <QrDialog table={qrFor} onClose={() => setQrFor(null)} onRegenerated={setQrFor} />
    </section>
  );
}

function Properties({
  draft,
  areas,
  occupied,
  onChange,
  onDelete,
  onQr,
}: {
  draft: Draft;
  areas: DiningArea[];
  occupied: boolean;
  onChange: (change: Partial<Draft>) => void;
  onDelete: () => void;
  onQr?: () => void;
}) {
  const numberField = (key: 'capacity' | 'width' | 'height', raw: string) => {
    const value = Number(raw);
    if (raw === '' || !Number.isFinite(value)) return;
    if (key === 'capacity') return onChange({ capacity: Math.round(value) });
    const size = Math.round(value);
    if (keepsAspect(draft.shape)) onChange({ width: size, height: size });
    else onChange({ [key]: size });
  };

  const setShape = (shape: TableShape) => {
    if (shape === draft.shape) return;
    if (shape === TableShape.RECTANGLE) {
      onChange({ shape, width: Math.min(TABLE_MAX_SIZE, snapToGrid(draft.width * 1.7)) });
    } else {
      const side = Math.min(draft.width, draft.height);
      onChange({ shape, width: side, height: side });
    }
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold max-[900px]:sr-only">Mesa {draft.label}</h2>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 max-[900px]:hidden"
          aria-label={`Quitar la mesa ${draft.label}`}
          onClick={onDelete}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
      {occupied && (
        <p className="rounded-lg bg-warn/12 px-3 py-2 text-xs text-warn">
          Mesa ocupada: podés moverla, pero no quitarla del plano.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="pp-label">Número</Label>
          <Input
            id="pp-label"
            value={draft.label}
            maxLength={20}
            onChange={(e) => onChange({ label: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="pp-cap">Capacidad</Label>
          <Input
            id="pp-cap"
            type="number"
            inputMode="numeric"
            min={1}
            max={40}
            defaultValue={draft.capacity}
            onChange={(e) => numberField('capacity', e.target.value)}
          />
        </div>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Forma</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {(Object.keys(SHAPE_LABEL) as TableShape[]).map((shape) => (
            <button
              key={shape}
              type="button"
              aria-pressed={draft.shape === shape}
              aria-label={SHAPE_LABEL[shape]}
              onClick={() => setShape(shape)}
              className={cn(
                'grid h-13 place-items-center rounded-[10px]',
                draft.shape === shape
                  ? 'shadow-[inset_0_0_0_2px_var(--acc)]'
                  : 'shadow-[inset_0_0_0_1px_var(--line2)]',
              )}
            >
              <i
                aria-hidden
                className={cn(
                  'block bg-ink/80',
                  shape === 'ROUND' && 'size-[22px] rounded-full',
                  shape === 'SQUARE' && 'size-[22px] rounded',
                  shape === 'RECTANGLE' && 'h-[18px] w-8 rounded',
                )}
              />
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        {(['width', 'height'] as const).map((key) => (
          <div key={key}>
            <Label htmlFor={`pp-${key}`}>{key === 'width' ? 'Ancho (px)' : 'Alto (px)'}</Label>
            <Input
              id={`pp-${key}`}
              type="number"
              inputMode="numeric"
              min={TABLE_MIN_SIZE}
              max={TABLE_MAX_SIZE}
              step={FLOOR_GRID}
              value={draft[key]}
              disabled={key === 'height' && keepsAspect(draft.shape)}
              onChange={(e) => numberField(key, e.target.value)}
            />
          </div>
        ))}
      </div>

      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Rotación</legend>
        <div className="flex rounded-md bg-sunk p-0.5">
          {TABLE_ROTATIONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={draft.rotation === r}
              onClick={() => onChange({ rotation: r })}
              className={cn(
                'flex-1 rounded-[5px] py-1.5 text-[13px] font-semibold',
                draft.rotation === r ? 'bg-panel shadow-mise' : 'text-mute',
              )}
            >
              {r}°
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <Label htmlFor="pp-area">Salón</Label>
        <select
          id="pp-area"
          className="h-10 w-full rounded-md bg-panel px-2.5 text-sm shadow-[inset_0_0_0_1px_var(--line2)]"
          value={draft.areaId}
          onChange={(e) => onChange({ areaId: e.target.value })}
        >
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      {onQr && (
        <Button variant="ghost" size="sm" className="justify-self-start px-0" onClick={onQr}>
          <QrCode aria-hidden />
          Ver QR de esta mesa
        </Button>
      )}
      <Button
        variant="danger"
        size="sm"
        className="justify-self-start px-0 min-[901px]:hidden"
        onClick={onDelete}
      >
        <Trash2 aria-hidden />
        Quitar mesa
      </Button>
      <p className="hidden text-xs text-mute min-[901px]:block">
        Flechas para mover 10 px (Mayús: 1 px). Supr para quitar.
      </p>
    </div>
  );
}
