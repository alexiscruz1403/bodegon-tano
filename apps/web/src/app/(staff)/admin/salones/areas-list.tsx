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
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorBanner, Loading, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import { useAreas, useCreateArea, useUpdateArea } from '@/lib/floor';
import { plural } from '@/lib/format';
import { useCurrentBranch } from '@/lib/branch';

type Editing = { area?: DiningArea };

/** Salones de la sucursal con mesas, capacidad y estado (DESIGN §12.7). */
export function AreasList() {
  const branch = useCurrentBranch();
  const areas = useAreas(branch?.id, { includeInactive: true });
  const [editing, setEditing] = useState<Editing | null>(null);

  if (!branch) return <ErrorBanner error={new Error('No tenés una sucursal asignada.')} />;
  if (areas.isPending) return <Loading />;
  if (areas.error) return <ErrorBanner error={areas.error} />;

  return (
    <section className="max-w-[760px]">
      <header className="mb-5 flex flex-wrap items-start gap-3">
        <div className="grow">
          <h1 className="text-3xl tracking-tight">Salones y mesas</h1>
          <p className="text-sm text-mute">
            Sucursal {branch.name}. Ubicá las mesas en el plano y descargá sus QR.
          </p>
        </div>
        {areas.data.some((a) => a.isActive && a.tables.length > 0) && (
          <QrPdfButton branchId={branch.id} filename={`qr-mesas-${branch.name}.pdf`}>
            QR de todas las mesas
          </QrPdfButton>
        )}
        <Button onClick={() => setEditing({})}>
          <Plus aria-hidden />
          Nuevo salón
        </Button>
      </header>

      {areas.data.length === 0 ? (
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
        <div className="overflow-x-auto rounded-xl bg-panel shadow-mise">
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
              {areas.data.map((area) => {
                const capacity = area.tables.reduce((n, t) => n + t.capacity, 0);
                const occupied = area.tables.filter((t) => t.status === 'OCCUPIED').length;
                return (
                  <tr key={area.id} className="border-b last:border-b-0">
                    <td className="px-3 py-2.5 font-semibold">{area.name}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{area.tables.length}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {plural(capacity, 'persona')}
                    </td>
                    <td className="px-3 py-2.5">
                      {area.isActive ? (
                        <Badge tone="ok">
                          {occupied > 0 ? `${plural(occupied, 'ocupada')}` : 'Activo'}
                        </Badge>
                      ) : (
                        <Badge>Inactivo</Badge>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-9"
                          aria-label={`Editar ${area.name}`}
                          onClick={() => setEditing({ area })}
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
                            <Button asChild variant="secondary" size="sm">
                              <Link href={`/admin/salones/${area.id}/editor`}>Editar plano</Link>
                            </Button>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-mute">Un salón con mesas ocupadas no se puede desactivar.</p>

      <AreaDialog branchId={branch.id} editing={editing} onClose={() => setEditing(null)} />
    </section>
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
    formState: { errors },
  } = useForm<AreaInput>({
    resolver: zodResolver(areaInputSchema),
    values: { name: area?.name ?? '', isActive: area?.isActive ?? true },
  });

  const onSubmit = handleSubmit((body) => {
    const done = {
      onSuccess: (a: DiningArea) => {
        toast.success(area ? `${a.name} guardado` : `${a.name} creado`);
        onClose();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (area) update.mutate({ id: area.id, ...body }, done);
    else create.mutate(body, done);
  });

  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={area ? `Editar ${area.name}` : 'Nuevo salón'}>
        <form onSubmit={onSubmit} noValidate className="mt-4 grid gap-4">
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
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Cancelar
              </Button>
            </DialogClose>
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
