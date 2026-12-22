'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type BranchInput, type BranchView, branchInputSchema, slugify } from '@gastro/shared';
import { Building2, Clock, Loader2, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { type ChangeEvent, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RefreshButton } from '@/components/ui/refresh-button';
import { CardGridSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import { useBranches, useSaveBranch } from '@/lib/branches';
import { useRestaurant } from '@/lib/catalog';
import { plural } from '@/lib/format';
import { saveForm, useUnsavedGuard } from '@/lib/unsaved';

type Editing = { branch?: BranchView };

/** Sucursales del restaurante (RF-BRN-01). */
export function BranchesList() {
  const branches = useBranches();
  const [editing, setEditing] = useState<Editing | null>(null);

  return (
    <section className="max-w-[960px]">
      <header className="mb-5 flex flex-wrap items-start gap-3">
        <div className="grow">
          <h1 className="text-3xl tracking-tight">Sucursales</h1>
          <p className="text-sm text-mute">
            Cada sucursal tiene su carta, su salón, sus horarios y su personal.
          </p>
        </div>
        <RefreshButton keys={[['branches']]} />
        <Button onClick={() => setEditing({})}>
          <Plus aria-hidden />
          Nueva sucursal
        </Button>
      </header>

      {branches.isPending ? (
        <CardGridSkeleton count={2} />
      ) : branches.error ? (
        <ErrorBanner error={branches.error} />
      ) : branches.data.length === 0 ? (
        <EmptyState icon={Building2} title="Todavía no hay sucursales" />
      ) : (
        <ul className="enter grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
          {branches.data.map((b) => (
            <li
              key={b.id}
              className={`flex flex-col rounded-xl bg-panel shadow-mise ${b.isActive ? '' : 'opacity-70'}`}
            >
              <div className="grow p-4">
                <p className="text-base font-semibold">{b.name}</p>
                {b.address && <p className="mt-0.5 text-sm text-mute">{b.address}</p>}
                {b.phone && <p className="text-sm text-mute">{b.phone}</p>}
                <p className="mt-1 text-xs text-faint">
                  {plural(b.tableCount, 'mesa')}, {plural(b.userCount, 'persona')} del personal
                </p>
                <div className="mt-3">
                  {!b.isActive ? (
                    <Badge>Inactiva</Badge>
                  ) : b.isOpen ? (
                    <Badge tone="ok">Abierta ahora</Badge>
                  ) : (
                    <Badge tone="warn">Cerrada ahora</Badge>
                  )}
                </div>
              </div>
              <div className="flex gap-1.5 px-4 pb-4">
                <Button variant="secondary" size="sm" onClick={() => setEditing({ branch: b })}>
                  <Pencil aria-hidden />
                  Editar
                </Button>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/admin/sucursales/${b.id}/horarios`}>
                    <Clock aria-hidden />
                    Horarios
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <BranchDialog editing={editing} onClose={() => setEditing(null)} />
    </section>
  );
}

function BranchDialog({ editing, onClose }: { editing: Editing | null; onClose: () => void }) {
  const save = useSaveBranch();
  const restaurant = useRestaurant();
  const branch = editing?.branch;
  const [slugTouched, setSlugTouched] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isDirty },
  } = useForm<BranchInput>({
    resolver: zodResolver(branchInputSchema),
    values: {
      name: branch?.name ?? '',
      slug: branch?.slug ?? '',
      address: branch?.address ?? '',
      phone: branch?.phone ?? '',
      acceptsTakeaway: branch?.acceptsTakeaway ?? true,
      acceptsOnline: branch?.acceptsOnline ?? true,
      isActive: branch?.isActive ?? true,
    },
  });

  const close = () => {
    setSlugTouched(false);
    reset();
    onClose();
  };

  const submit = async (body: BranchInput) => {
    try {
      const b = await save.mutateAsync({ ...body, id: branch?.id });
      toast.success(branch ? `${b.name} guardada` : `Sucursal ${b.name} creada`);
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
    description: branch ? `Editaste ${branch.name}.` : 'La sucursal no se creó.',
  });

  const name = register('name', {
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      if (!branch && !slugTouched) setValue('slug', slugify(e.target.value));
    },
  });

  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && leave(close)}>
      <DialogContent title={branch ? `Editar ${branch.name}` : 'Nueva sucursal'}>
        <form onSubmit={handleSubmit(submit)} noValidate className="mt-4 grid gap-4">
          <div>
            <Label htmlFor="branch-name">Nombre</Label>
            <Input
              id="branch-name"
              autoFocus
              placeholder="Ej. Caballito"
              aria-invalid={Boolean(errors.name)}
              {...name}
            />
            <FieldError message={errors.name?.message} />
          </div>
          <div>
            <Label htmlFor="branch-slug">Dirección de la carta</Label>
            <div className="flex items-center rounded-md bg-panel shadow-[inset_0_0_0_1px_var(--line2)] focus-within:shadow-[inset_0_0_0_1px_var(--acc)]">
              <span className="shrink-0 pl-3 text-sm whitespace-nowrap text-mute">
                /r/{restaurant.data?.slug ?? '…'}/
              </span>
              <Input
                id="branch-slug"
                className="min-w-0 flex-1 bg-transparent pl-0.5 shadow-none focus:shadow-none aria-invalid:shadow-none"
                aria-invalid={Boolean(errors.slug)}
                aria-describedby="branch-slug-help"
                {...register('slug', { onChange: () => setSlugTouched(true) })}
              />
            </div>
            <p id="branch-slug-help" className="mt-1 text-xs text-mute">
              Cambiarla invalida los QR y links ya impresos de esta sucursal.
            </p>
            <FieldError message={errors.slug?.message} />
          </div>
          <div>
            <Label htmlFor="branch-address">Dirección</Label>
            <Input
              id="branch-address"
              placeholder="Av. Rivadavia 5200, CABA"
              {...register('address')}
            />
            <FieldError message={errors.address?.message} />
          </div>
          <div className="max-w-[260px]">
            <Label htmlFor="branch-phone">Teléfono</Label>
            <Input id="branch-phone" inputMode="tel" {...register('phone')} />
            <FieldError message={errors.phone?.message} />
          </div>
          <div className="grid gap-3 border-t pt-4">
            <Toggle
              control={control}
              name="acceptsTakeaway"
              title="Pedidos para retirar"
              help="Los clientes pueden pedir desde la carta y pasar a buscar."
            />
            <Toggle
              control={control}
              name="acceptsOnline"
              title="Pedidos online"
              help="Sin esto, la carta solo toma pedidos desde el QR de una mesa."
            />
            <Toggle
              control={control}
              name="isActive"
              title="Sucursal activa"
              help="Si la desactivás, su carta deja de estar disponible y el personal no puede operar en ella."
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
              {branch ? 'Guardar' : 'Crear sucursal'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Toggle({
  control,
  name,
  title,
  help,
}: {
  control: ReturnType<typeof useForm<BranchInput>>['control'];
  name: 'acceptsTakeaway' | 'acceptsOnline' | 'isActive';
  title: string;
  help: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            <b className="block font-semibold">{title}</b>
            <span className="text-xs text-mute">{help}</span>
          </span>
          <Switch checked={field.value ?? true} onCheckedChange={field.onChange} />
        </label>
      )}
    />
  );
}
