'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ModifierGroup,
  type ModifierGroupInput,
  modifierGroupInputSchema,
  modifierRuleLabel,
} from '@gastro/shared';
import { ArrowDown, ArrowLeft, ArrowUp, Info, Loader2, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { FormSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import { useDeleteModifierGroup, useModifierGroup, useSaveModifierGroup } from '@/lib/catalog';
import { productDraft, productDraftPath, useProductDraft } from '@/lib/product-draft';
import { saveForm, useUnsavedGuard } from '@/lib/unsaved';

function toForm(g: ModifierGroup | undefined): ModifierGroupInput {
  return {
    name: g?.name ?? '',
    minSelect: g?.minSelect ?? 0,
    maxSelect: g?.maxSelect ?? 1,
    options: g
      ? g.options.map((o) => ({
          id: o.id,
          name: o.name,
          priceDelta: Number(o.priceDelta),
          isAvailable: o.isAvailable,
        }))
      : [{ name: '', priceDelta: 0, isAvailable: true }],
  };
}

export function GroupEditor({ id, forProduct }: { id: string | undefined; forProduct?: boolean }) {
  const group = useModifierGroup(id);
  if (group.isLoading) return <FormSkeleton />;
  if (group.error) return <ErrorBanner error={group.error} />;
  return <Form key={group.data?.id ?? 'nuevo'} group={group.data} forProduct={forProduct} />;
}

function Form({ group, forProduct }: { group: ModifierGroup | undefined; forProduct?: boolean }) {
  const router = useRouter();
  // Se llegó desde el editor de un producto: al crear el grupo se vuelve ahí con el grupo elegido.
  const draft = useProductDraft();
  const backTo = forProduct && !group && draft ? productDraftPath(draft) : null;
  const save = useSaveModifierGroup();
  const remove = useDeleteModifierGroup();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ModifierGroupInput>({
    resolver: zodResolver(modifierGroupInputSchema),
    defaultValues: toForm(group),
  });
  const options = useFieldArray({ control, name: 'options', keyName: 'key' });
  const values = useWatch({ control });
  const min = Number.isFinite(values.minSelect) ? (values.minSelect ?? 0) : 0;
  const max = Number.isFinite(values.maxSelect) ? (values.maxSelect ?? 1) : 1;

  /** Con `leaving` ya se está yendo a otra pantalla: no hace falta abrir el grupo creado. */
  const submit = async (body: ModifierGroupInput, leaving = false) => {
    let saved: ModifierGroup;
    try {
      saved = await save.mutateAsync({ ...body, id: group?.id });
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
    if (group) {
      toast.success('Grupo guardado');
      reset(toForm(saved));
    } else if (backTo) {
      productDraft.addGroup(saved.id);
      toast.success('Grupo creado y agregado al producto');
      if (!leaving) router.replace(backTo);
    } else {
      toast.success('Grupo creado');
      if (!leaving) router.replace(`/admin/carta/adicionales/${saved.id}`);
    }
    return true;
  };

  useUnsavedGuard({
    dirty: isDirty,
    onSave: saveForm(handleSubmit, (body: ModifierGroupInput) => submit(body, true)),
    onDiscard: () => reset(toForm(group)),
    description: group ? `Editaste ${group.name}.` : 'El grupo no se creó.',
  });

  return (
    <form
      onSubmit={handleSubmit(async (v) => void (await submit(v)))}
      noValidate
      className="enter max-w-[660px] pb-20"
    >
      <Button asChild variant="ghost" size="sm" className="mb-5">
        <Link href={backTo ?? '/admin/carta/adicionales'}>
          <ArrowLeft aria-hidden />
          {backTo ? 'Volver al producto' : 'Adicionales'}
        </Link>
      </Button>
      <h1 className="mb-5 text-2xl tracking-tight">{group ? group.name : 'Nuevo grupo'}</h1>

      <div className="grid gap-4">
        <div>
          <Label htmlFor="g-name">Nombre del grupo</Label>
          <Input
            id="g-name"
            placeholder="Ej. Extras"
            aria-invalid={Boolean(errors.name)}
            {...register('name')}
          />
          {errors.name ? (
            <FieldError message={errors.name.message} />
          ) : (
            <p className="mt-1.5 text-[12.5px] text-mute">
              Así lo ve el cliente: &quot;{values.name || 'Extras'} (
              {modifierRuleLabel(min, Math.max(max, 1)).toLowerCase()})&quot;.
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:max-w-[320px]">
          <div>
            <Label htmlFor="g-min">Mínimo</Label>
            <Input
              id="g-min"
              type="number"
              inputMode="numeric"
              min={0}
              aria-invalid={Boolean(errors.minSelect)}
              {...register('minSelect', { valueAsNumber: true })}
            />
            {errors.minSelect ? (
              <FieldError message={errors.minSelect.message} />
            ) : (
              <p className="mt-1.5 text-[12.5px] text-mute">0 = opcional</p>
            )}
          </div>
          <div>
            <Label htmlFor="g-max">Máximo</Label>
            <Input
              id="g-max"
              type="number"
              inputMode="numeric"
              min={1}
              aria-invalid={Boolean(errors.maxSelect)}
              {...register('maxSelect', { valueAsNumber: true })}
            />
            <FieldError message={errors.maxSelect?.message} />
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Opciones</h2>
          <span className="flex gap-6 text-xs text-mute">
            <span>Recargo</span>
            <span>Disponible</span>
          </span>
        </div>
        <ul className="grid gap-2">
          {options.fields.map((field, i) => (
            <li
              key={field.key}
              className="grid grid-cols-[minmax(0,1fr)_120px_auto_auto] items-start gap-2"
            >
              <div>
                <Input
                  placeholder="Ej. Huevo frito"
                  aria-label={`Opción ${i + 1}`}
                  aria-invalid={Boolean(errors.options?.[i]?.name)}
                  {...register(`options.${i}.name`)}
                />
                <FieldError message={errors.options?.[i]?.name?.message} />
              </div>
              <div>
                <Controller
                  control={control}
                  name={`options.${i}.priceDelta`}
                  render={({ field: f }) => (
                    <MoneyInput
                      prefix="+$"
                      ref={f.ref}
                      name={f.name}
                      value={f.value}
                      onChange={f.onChange}
                      onBlur={f.onBlur}
                      placeholder="0"
                      aria-label={`Recargo de la opción ${i + 1}`}
                      aria-invalid={Boolean(errors.options?.[i]?.priceDelta)}
                    />
                  )}
                />
                <FieldError message={errors.options?.[i]?.priceDelta?.message} />
              </div>
              <Controller
                control={control}
                name={`options.${i}.isAvailable`}
                render={({ field: f }) => (
                  <Switch
                    className="mt-2"
                    checked={f.value !== false}
                    onCheckedChange={f.onChange}
                    aria-label={`Disponible: opción ${i + 1}`}
                  />
                )}
              />
              <span className="flex">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9"
                  disabled={i === 0}
                  aria-label={`Subir opción ${i + 1}`}
                  onClick={() => options.move(i, i - 1)}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9"
                  disabled={i === options.fields.length - 1}
                  aria-label={`Bajar opción ${i + 1}`}
                  onClick={() => options.move(i, i + 1)}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9"
                  disabled={options.fields.length === 1}
                  aria-label={`Quitar opción ${i + 1}`}
                  onClick={() => options.remove(i)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <FieldError message={errors.options?.message ?? errors.options?.root?.message} />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() => options.append({ name: '', priceDelta: 0, isAvailable: true })}
        >
          <Plus aria-hidden />
          Agregar opción
        </Button>

        {group && group.products.length > 0 && (
          <p className="flex gap-2 rounded-lg bg-info/10 px-3 py-2.5 text-sm text-info">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Lo usan <b>{group.products.map((p) => p.name).join(', ')}</b>. Los cambios aplican a
              pedidos nuevos.
            </span>
          </p>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-end gap-2 border-t bg-panel px-5 py-3 md:left-[232px]">
        {group && (
          <Button
            type="button"
            variant="danger"
            className="mr-auto"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 aria-hidden />
            Eliminar
          </Button>
        )}
        <span className="hidden text-sm text-mute sm:inline">
          {isDirty ? 'Cambios sin guardar' : group ? 'Sin cambios' : ''}
        </span>
        <Button asChild variant="ghost">
          <Link href={backTo ?? '/admin/carta/adicionales'} data-unsaved="skip">
            Cancelar
          </Link>
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
          {group ? 'Guardar grupo' : 'Crear grupo'}
        </Button>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        {group && (
          <DialogContent
            role="alertdialog"
            title={`¿Eliminar ${group.name}?`}
            description={
              group.products.length > 0
                ? `Se quita de ${group.products.length} producto${group.products.length === 1 ? '' : 's'}.`
                : 'No lo usa ningún producto.'
            }
          >
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost">Cancelar</Button>
              </DialogClose>
              <Button
                className="bg-bad hover:bg-[color-mix(in_srgb,var(--bad)_88%,#000)]"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(group.id, {
                    onSuccess: () => {
                      toast.success('Grupo eliminado');
                      router.replace('/admin/carta/adicionales');
                    },
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              >
                Eliminar
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </form>
  );
}
