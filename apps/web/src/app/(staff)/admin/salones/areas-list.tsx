'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type AreaInput, type DiningArea, areaInputSchema } from '@gastro/shared';
import { LayoutGrid, Loader2, Pencil, Plus, QrCode } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { QrPdfButton } from '@/components/floor/qr-pdf-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RefreshButton } from '@/components/ui/refresh-button';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import { useAreas, useCreateArea, useUpdateArea } from '@/lib/floor';
import { plural } from '@/lib/format';
import { useCurrentBranch } from '@/lib/branch';
import { saveForm, useUnsavedGuard } from '@/lib/unsaved';
import { cn } from '@/lib/utils';

type Editing = { area?: DiningArea };

/** Salones de la sucursal con mesas, capacidad y estado (DESIGN §12.7). */
export function AreasList() {
  const branch = useCurrentBranch();
  const areas = useAreas(branch?.id, { includeInactive: true });
  const [editing, setEditing] = useState<Editing | null>(null);

  if (!branch) return <ErrorBanner error={new Error('No tenés una sucursal asignada.')} />;

  return (
    <section className="max-w-[760px]">
      <header className="mb-5 flex flex-wrap items-start gap-3">
        <div className="grow">
          <h1 className="text-3xl tracking-tight">Salones y mesas</h1>
          <p className="text-sm text-mute">
            Sucursal {branch.name}. Ubicá las mesas en el plano y descargá sus QR.
          </p>
        </div>
        <RefreshButton keys={[['floor']]} />
        {areas.data?.some((a) => a.isActive && a.tables.length > 0) && (
          <QrPdfButton branchId={branch.id} filename={`qr-mesas-${branch.name}.pdf`}>
            QR de todas las mesas
          </QrPdfButton>
        )}
        <Button onClick={() => setEditing({})}>
          <Plus aria-hidden />
          Nuevo salón
        </Button>
      </header>

      {areas.isPending ? (
        <ListSkeleton rows={3} />
      ) : areas.error ? (
        <ErrorBanner error={areas.error} />
      ) : areas.data.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          title="Todavía no hay salones"
          action={
            <Button onClick={() => setEditing({})}>
              <Plus aria-hidden />
              Crear el primer salón
            </Button>
          }
        >
          Las mesas se agrupan por salón, por ejemplo &quot;Salón principal&quot; o
          &quot;Terraza&quot;.
        </EmptyState>
      ) : (
        <>
          <ul className="enter grid gap-2 lg:hidden">
            {areas.data.map((area) => (
              <li key={area.id} className="rounded-xl bg-panel p-4 shadow-mise">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{area.name}</p>
                    <p className="text-sm text-mute">
                      {plural(area.tables.length, 'mesa')}, {plural(capacityOf(area), 'persona')}
                    </p>
                  </div>
                  <AreaStatus area={area} />
                </div>
                <AreaActions
                  area={area}
                  className="mt-3 border-t pt-3"
                  onEdit={() => setEditing({ area })}
                />
              </li>
            ))}
          </ul>
          <div className="enter relative hidden overflow-x-auto rounded-xl bg-panel shadow-mise lg:block">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-mute">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">Salón</th>
                  <th className="px-3 py-2 text-right font-medium">Mesas</th>
                  <th className="px-3 py-2 text-right font-medium">Capacidad</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                  <th className="px-3 py-2">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {areas.data.map((area) => (
                  <tr key={area.id} className="border-b last:border-b-0">
                    <td className="px-3 py-2.5 font-semibold">{area.name}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{area.tables.length}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {plural(capacityOf(area), 'persona')}
                    </td>
                    <td className="px-3 py-2.5">
                      <AreaStatus area={area} />
                    </td>
                    <td className="px-2 py-1.5">
                      <AreaActions
                        area={area}
                        className="justify-end"
                        onEdit={() => setEditing({ area })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="mt-3 text-xs text-mute">Un salón con mesas ocupadas no se puede desactivar.</p>

      <AreaDialog branchId={branch.id} editing={editing} onClose={() => setEditing(null)} />
    </section>
  );
}

const capacityOf = (area: DiningArea) => area.tables.reduce((n, t) => n + t.capacity, 0);

function AreaStatus({ area }: { area: DiningArea }) {
  if (!area.isActive) return <Badge>Inactivo</Badge>;
  const occupied = area.tables.filter((t) => t.status === 'OCCUPIED').length;
  return <Badge tone="ok">{occupied > 0 ? plural(occupied, 'ocupada') : 'Activo'}</Badge>;
}

/** Acciones de un salón; las comparten la tarjeta (mobile) y la fila (escritorio). */
function AreaActions({
  area,
  className,
  onEdit,
}: {
  area: DiningArea;
  className?: string;
  onEdit: () => void;
}) {
  return (
    <span className={cn('flex items-center gap-1', className)}>
      <Button
        variant="ghost"
        size="icon"
        className="size-9"
        aria-label={`Editar ${area.name}`}
        onClick={onEdit}
      >
        <Pencil aria-hidden />
      </Button>
      {area.isActive && (
        <>
          <Button asChild variant="ghost" size="sm">
            <Link href={`/admin/salones/${area.id}/qr`}>
              <QrCode aria-hidden />
              QR
            </Link>
          </Button>
          <Button asChild variant="secondary" size="sm" className="ml-auto lg:ml-0">
            <Link href={`/admin/salones/${area.id}/editor`}>Editar plano</Link>
          </Button>
        </>
      )}
    </span>
  );
}

function AreaDialog({
  branchId,
  editing,
  onClose,
}: {
  branchId: string;
  editing: Editing | null;
  onClose: () => void;
}) {
  const create = useCreateArea(branchId);
  const update = useUpdateArea();
  const area = editing?.area;
  const pending = create.isPending || update.isPending;
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<AreaInput>({
    resolver: zodResolver(areaInputSchema),
    values: { name: area?.name ?? '', isActive: area?.isActive ?? true },
  });

  const close = () => {
    reset();
    onClose();
  };
  const submit = async (body: AreaInput) => {
    try {
      const saved = area
        ? await update.mutateAsync({ id: area.id, ...body })
        : await create.mutateAsync(body);
      toast.success(area ? `${saved.name} guardado` : `${saved.name} creado`);
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
    close();
    return true;
  };
  const leave = useUnsavedGuard({
    dirty: editing !== null && isDirty,
    onSave: saveForm(handleSubmit, submit),
    onDiscard: close,
    description: area ? `Editaste ${area.name}.` : 'El salón no se creó.',
  });

  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && leave(close)}>
      <DialogContent title={area ? `Editar ${area.name}` : 'Nuevo salón'}>
        <form onSubmit={handleSubmit(submit)} noValidate className="mt-4 grid gap-4">
          <div>
            <Label htmlFor="area-name">Nombre</Label>
            <Input
              id="area-name"
              autoFocus
              placeholder="Ej. Terraza, Planta alta"
              aria-invalid={Boolean(errors.name)}
              {...register('name')}
            />
            <FieldError message={errors.name?.message} />
          </div>
          <Controller
            control={control}
            name="isActive"
            render={({ field }) => (
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>
                  <b className="block font-semibold">Activo</b>
                  <span className="text-xs text-mute">
                    Un salón inactivo no aparece en el plano del salón.
                  </span>
                </span>
                <Switch checked={field.value ?? true} onCheckedChange={field.onChange} />
              </label>
            )}
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {area ? 'Guardar' : 'Crear salón'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
