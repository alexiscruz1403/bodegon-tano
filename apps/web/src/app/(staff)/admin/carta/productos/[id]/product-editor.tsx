'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ModifierGroup,
  type Product,
  type ProductInput,
  type ProductInputParsed,
  modifierRuleLabel,
  productInputSchema,
} from '@gastro/shared';
import { ArrowLeft, Check, History, Loader2, Plus, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { Thumb } from '@/components/menu/thumb';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  SheetContent,
} from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { FormSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  useCategories,
  useDeleteProduct,
  useModifierGroups,
  useProduct,
  useSaveProduct,
} from '@/lib/catalog';
import { formatMoney } from '@/lib/format';
import { productDraft } from '@/lib/product-draft';
import { saveForm, useUnsavedGuard } from '@/lib/unsaved';
import { deleteImage } from '@/lib/upload';
import { ImageField } from './image-field';

type FormValues = ProductInput;

function toForm(p: Product | undefined, defaultCategory: string): FormValues {
  return {
    categoryId: p?.categoryId ?? defaultCategory,
    name: p?.name ?? '',
    description: p?.description ?? '',
    basePrice: p ? Number(p.basePrice) : (undefined as unknown as number),
    imageUrl: p?.imageUrl ?? null,
    prepTimeMinutes: p?.prepTimeMinutes ?? 10,
    isAvailable: p?.isAvailable ?? true,
    variants: (p?.variants ?? []).map((v) => ({
      id: v.id,
      name: v.name,
      price: Number(v.price),
      isDefault: v.isDefault,
    })),
    modifierGroupIds: p?.modifierGroupIds ?? [],
  };
}

export function ProductEditor({ id }: { id: string | undefined }) {
  const product = useProduct(id);
  const categories = useCategories();
  const groups = useModifierGroups();

  if (product.isLoading || categories.isPending || groups.isPending)
    return <FormSkeleton fields={6} />;
  const error = product.error ?? categories.error ?? groups.error;
  if (error) return <ErrorBanner error={error} />;
  if (!categories.data || !groups.data) return <FormSkeleton fields={6} />;

  return (
    <Form
      key={product.data?.id ?? 'nuevo'}
      product={product.data}
      categories={categories.data.map((c) => ({ id: c.id, name: c.name }))}
      groups={groups.data}
    />
  );
}

function Form({
  product,
  categories,
  groups,
}: {
  product: Product | undefined;
  categories: { id: string; name: string }[];
  groups: ModifierGroup[];
}) {
  const router = useRouter();
  const save = useSaveProduct();
  const remove = useDeleteProduct();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickGroups, setPickGroups] = useState(false);
  const defaults = useMemo(() => toForm(product, categories[0]?.id ?? ''), [product, categories]);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isDirty, isSubmitted },
  } = useForm<FormValues, unknown, ProductInputParsed>({
    resolver: zodResolver(productInputSchema),
    defaultValues: defaults,
  });
  const variants = useFieldArray({ control, name: 'variants', keyName: 'key' });
  const values = useWatch({ control });
  const draftId = product?.id ?? null;
  // Si se salió del editor con cambios sin guardar (por ejemplo, a crear un grupo), se recuperan.
  // Form solo se monta en el cliente (espera las queries), así que puede leer sessionStorage.
  const [restored, setRestored] = useState(() => productDraft.for(draftId) !== null);
  const restoring = useRef(true);

  useEffect(() => {
    const draft = productDraft.for(draftId);
    if (draft) reset({ ...defaults, ...draft.values } as FormValues, { keepDefaultValues: true });
  }, [draftId, defaults, reset]);

  // Mientras haya cambios sin guardar, quedan en el borrador de la pestaña.
  useEffect(() => {
    // El primer render todavía muestra los valores de antes de recuperar el borrador.
    if (restoring.current) {
      restoring.current = false;
      return;
    }
    if (isDirty) productDraft.save(draftId, values as Partial<FormValues>);
    else if (productDraft.for(draftId)) productDraft.clear();
  }, [values, isDirty, draftId]);

  const discardDraft = () => {
    productDraft.clear();
    reset(defaults);
    setRestored(false);
  };
  const hasVariants = variants.fields.length > 0;
  const selectedGroups = (values.modifierGroupIds ?? []).flatMap((gid) => {
    const g = groups.find((x) => x.id === gid);
    return g ? [g] : [];
  });

  /** Con `leaving` ya se está yendo a otra pantalla: no hace falta abrir el producto creado. */
  const submit = async (parsed: ProductInputParsed, leaving = false) => {
    const body = { ...parsed };
    const def = body.variants.find((v) => v.isDefault);
    if (def) body.basePrice = def.price;
    const oldImage = product?.imageUrl;
    let saved: Product;
    try {
      saved = await save.mutateAsync({ ...body, id: product?.id });
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
    productDraft.clear();
    setRestored(false);
    if (oldImage && oldImage !== saved.imageUrl) void deleteImage(oldImage);
    if (product) {
      toast.success('Producto guardado');
      reset(toForm(saved, saved.categoryId));
    } else {
      toast.success('Producto creado. Ya podés agregarle una foto.');
      if (!leaving) router.replace(`/admin/carta/productos/${saved.id}`);
    }
    return true;
  };

  useUnsavedGuard({
    dirty: isDirty,
    onSave: saveForm(handleSubmit, (parsed: ProductInputParsed) => submit(parsed, true)),
    onDiscard: discardDraft,
    description: product ? `Editaste ${product.name}.` : 'El producto no se creó.',
  });

  const errorCount = Object.keys(errors).length;
  const previewPrice = hasVariants
    ? (values.variants?.find((v) => v?.isDefault)?.price ?? 0)
    : (values.basePrice ?? 0);

  return (
    <form
      onSubmit={handleSubmit(async (v) => void (await submit(v)))}
      noValidate
      className="enter pb-20"
    >
      <div className="mb-5 flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin/carta/productos">
            <ArrowLeft aria-hidden />
            Productos
          </Link>
        </Button>
      </div>
      <h1 className="mb-5 text-2xl tracking-tight">{product ? product.name : 'Nuevo producto'}</h1>

      {restored && isDirty && (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-info/10 px-3 py-2.5 text-sm text-info"
        >
          <History className="size-4 shrink-0" aria-hidden />
          <span className="grow">Recuperamos los cambios que no habías guardado.</span>
          <button type="button" className="font-semibold underline" onClick={discardDraft}>
            Descartarlos
          </button>
        </div>
      )}

      {isSubmitted && errorCount > 0 && (
        <div role="alert" className="mb-5 rounded-md bg-bad/10 px-3 py-2.5 text-sm text-bad">
          Revisá {errorCount === 1 ? 'el campo marcado' : `los ${errorCount} campos marcados`} antes
          de guardar.
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid gap-4">
          <div>
            <Label htmlFor="p-name">Nombre</Label>
            <Input
              id="p-name"
              placeholder="Ej. Milanesa napolitana"
              aria-invalid={Boolean(errors.name)}
              {...register('name')}
            />
            <FieldError message={errors.name?.message} />
          </div>
          <div>
            <Label htmlFor="p-desc">
              Descripción <span className="font-normal text-mute">(opcional)</span>
            </Label>
            <Textarea
              id="p-desc"
              rows={2}
              placeholder="Qué lleva, en una línea"
              {...register('description')}
            />
            <FieldError message={errors.description?.message} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="p-cat">Categoría</Label>
              <select
                id="p-cat"
                className="block min-h-10 w-full rounded-md bg-panel px-3 text-[14.5px] shadow-[inset_0_0_0_1px_var(--line2)] focus:outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--acc)]"
                aria-invalid={Boolean(errors.categoryId)}
                {...register('categoryId')}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <FieldError message={errors.categoryId?.message} />
            </div>
            <div>
              <Label htmlFor="p-prep">Tiempo de preparación</Label>
              <div className="relative">
                <Input
                  id="p-prep"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  className="pr-12"
                  aria-invalid={Boolean(errors.prepTimeMinutes)}
                  {...register('prepTimeMinutes', { valueAsNumber: true })}
                />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-mute">
                  min
                </span>
              </div>
              <FieldError message={errors.prepTimeMinutes?.message} />
            </div>
          </div>

          <SectionTitle>Precio</SectionTitle>
          <SegmentedControl
            label="Tipo de precio"
            className="sm:w-fit"
            itemClassName="grow"
            value={hasVariants ? 'variants' : 'single'}
            onChange={(v) => {
              if (v === 'variants' && !hasVariants) {
                variants.append({ name: '', price: values.basePrice ?? 0, isDefault: true });
              } else if (v === 'single' && hasVariants) {
                variants.remove();
              }
            }}
            options={[
              { value: 'single', label: 'Precio único' },
              { value: 'variants', label: 'Con variantes' },
            ]}
          />

          {hasVariants ? (
            <div>
              <p className="mb-2 text-xs text-mute">
                Una elección del cliente que define el precio, como el tamaño. Marcá la que viene
                por defecto.
              </p>
              <ul className="grid gap-2">
                {variants.fields.map((field, i) => (
                  <li
                    key={field.key}
                    className="grid grid-cols-[20px_minmax(0,1fr)_130px_36px] items-start gap-2"
                  >
                    <Controller
                      control={control}
                      name={`variants.${i}.isDefault`}
                      render={({ field: f }) => (
                        <input
                          type="radio"
                          name="variant-default"
                          className="mt-3 size-4 accent-[var(--acc)]"
                          aria-label={`Por defecto: variante ${i + 1}`}
                          checked={Boolean(f.value)}
                          onChange={() =>
                            variants.fields.forEach((_, j) =>
                              setValue(`variants.${j}.isDefault`, j === i, { shouldDirty: true }),
                            )
                          }
                        />
                      )}
                    />
                    <div>
                      <Input
                        placeholder="Ej. Grande"
                        aria-label={`Nombre de la variante ${i + 1}`}
                        aria-invalid={Boolean(errors.variants?.[i]?.name)}
                        {...register(`variants.${i}.name`)}
                      />
                      <FieldError message={errors.variants?.[i]?.name?.message} />
                    </div>
                    <div>
                      <Controller
                        control={control}
                        name={`variants.${i}.price`}
                        render={({ field: f }) => (
                          <MoneyInput
                            ref={f.ref}
                            name={f.name}
                            value={f.value}
                            onChange={f.onChange}
                            onBlur={f.onBlur}
                            aria-label={`Precio de la variante ${i + 1}`}
                            aria-invalid={Boolean(errors.variants?.[i]?.price)}
                          />
                        )}
                      />
                      <FieldError message={errors.variants?.[i]?.price?.message} />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9"
                      aria-label={`Quitar variante ${i + 1}`}
                      onClick={() => {
                        const wasDefault = values.variants?.[i]?.isDefault;
                        variants.remove(i);
                        if (wasDefault && variants.fields.length > 1) {
                          setValue('variants.0.isDefault', true, { shouldDirty: true });
                        }
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
              <FieldError message={errors.variants?.message ?? errors.variants?.root?.message} />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-1"
                onClick={() => variants.append({ name: '', price: 0, isDefault: false })}
              >
                <Plus aria-hidden />
                Agregar variante
              </Button>
            </div>
          ) : (
            <div className="sm:max-w-[200px]">
              <Label htmlFor="p-price">Precio</Label>
              <Controller
                control={control}
                name="basePrice"
                render={({ field: f }) => (
                  <MoneyInput
                    id="p-price"
                    ref={f.ref}
                    name={f.name}
                    value={f.value}
                    onChange={f.onChange}
                    onBlur={f.onBlur}
                    placeholder="0"
                    aria-invalid={Boolean(errors.basePrice)}
                  />
                )}
              />
              <FieldError message={errors.basePrice?.message} />
            </div>
          )}

          <SectionTitle
            action={
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/carta/adicionales" data-unsaved="skip">
                  Administrar grupos
                </Link>
              </Button>
            }
          >
            Adicionales
          </SectionTitle>
          {selectedGroups.length > 0 && (
            <ul className="grid gap-2">
              {selectedGroups.map((g) => (
                <li
                  key={g.id}
                  className="rounded-lg px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--line2)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      <b className="font-semibold">{g.name}</b>{' '}
                      <span className="text-sm text-mute">
                        ({modifierRuleLabel(g.minSelect, g.maxSelect).toLowerCase()})
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Quitar ${g.name}`}
                      onClick={() =>
                        setValue(
                          'modifierGroupIds',
                          (values.modifierGroupIds ?? []).filter((x) => x !== g.id),
                          { shouldDirty: true },
                        )
                      }
                    >
                      <X aria-hidden />
                    </Button>
                  </div>
                  <p className="mt-1 text-[13px] text-mute">
                    {g.options
                      .map(
                        (o) =>
                          o.name + (Number(o.priceDelta) ? ` +${formatMoney(o.priceDelta)}` : ''),
                      )
                      .join(', ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-fit"
            onClick={() => setPickGroups(true)}
          >
            <Plus aria-hidden />
            Agregar grupo de adicionales
          </Button>

          <SectionTitle>Disponibilidad</SectionTitle>
          <Controller
            control={control}
            name="isAvailable"
            render={({ field }) => (
              <label className="flex items-center gap-3 text-sm">
                <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} />
                Disponible para pedir
              </label>
            )}
          />
          <p className="-mt-2 text-xs text-mute">
            Aplica a todas las sucursales y reemplaza lo marcado en cada una. Para una sola, usá
            Disponibilidad. Según la configuración, en la carta se ve deshabilitado u oculto.
          </p>
        </div>

        <aside className="grid gap-3 lg:sticky lg:top-[calc(24px+var(--banner-h))]">
          <SectionTitle>Imagen</SectionTitle>
          <Controller
            control={control}
            name="imageUrl"
            render={({ field }) => (
              <ImageField productId={product?.id} value={field.value} onChange={field.onChange} />
            )}
          />
          <SectionTitle>Así se ve en la carta</SectionTitle>
          <div className="flex gap-3 rounded-2xl bg-panel p-3 shadow-mise">
            <span className="min-w-0 grow">
              <b className="block leading-tight font-semibold">
                {values.name || 'Nombre del producto'}
              </b>
              <span className="mt-0.5 line-clamp-2 block text-[13px] text-mute">
                {values.description || 'Descripción'}
              </span>
              <b className="mt-1.5 block text-sm">
                {Number.isFinite(previewPrice) ? formatMoney(previewPrice ?? 0) : '$ 0'}
              </b>
            </span>
            <Thumb name={values.name || '?'} imageUrl={values.imageUrl ?? null} size={64} />
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-end gap-2 border-t bg-panel px-5 py-3 md:left-[232px]">
        {product && (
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
          {isDirty ? 'Cambios sin guardar' : product ? 'Sin cambios' : ''}
        </span>
        <Button asChild variant="ghost">
          <Link
            href="/admin/carta/productos"
            data-unsaved="skip"
            onClick={() => productDraft.clear()}
          >
            Cancelar
          </Link>
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
          {product ? 'Guardar' : 'Crear producto'}
        </Button>
      </div>

      <Dialog open={pickGroups} onOpenChange={setPickGroups}>
        <SheetContent
          title="Agregar grupo"
          description="Los grupos se comparten entre productos: si cambiás un precio en un grupo, cambia en todos."
          footer={
            <DialogClose asChild>
              <Button className="w-full">
                <Check aria-hidden />
                Listo
              </Button>
            </DialogClose>
          }
        >
          {groups.length === 0 ? (
            <p className="text-sm text-mute">Todavía no hay grupos de adicionales.</p>
          ) : (
            <ul>
              {groups.map((g) => {
                const checked = (values.modifierGroupIds ?? []).includes(g.id);
                return (
                  <li key={g.id}>
                    <label className="flex cursor-pointer items-start gap-3 border-b py-2.5">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-[var(--acc)]"
                        checked={checked}
                        onChange={() =>
                          setValue(
                            'modifierGroupIds',
                            checked
                              ? (values.modifierGroupIds ?? []).filter((x) => x !== g.id)
                              : [...(values.modifierGroupIds ?? []), g.id],
                            { shouldDirty: true },
                          )
                        }
                      />
                      <span>
                        <b className="font-semibold">{g.name}</b>
                        <span className="block text-xs text-mute">
                          {g.options.map((o) => o.name).join(', ')}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <Button asChild variant="ghost" size="sm" className="mt-2">
            <Link href="/admin/carta/adicionales/nuevo?paraProducto=1" data-unsaved="skip">
              <Plus aria-hidden />
              Crear grupo nuevo
            </Link>
          </Button>
        </SheetContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        {product && (
          <DialogContent
            role="alertdialog"
            title={`¿Eliminar ${product.name}?`}
            description="Deja de aparecer en la carta. Los pedidos viejos lo siguen mostrando con su nombre y precio de ese momento."
          >
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost">Cancelar</Button>
              </DialogClose>
              <Button
                className="bg-bad hover:bg-[color-mix(in_srgb,var(--bad)_88%,#000)]"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(product.id, {
                    onSuccess: () => {
                      productDraft.clear();
                      toast.success('Producto eliminado');
                      router.replace('/admin/carta/productos');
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

function SectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <div className="mt-2 flex items-center justify-between">
      <h2 className="text-sm font-semibold">{children}</h2>
      {action}
    </div>
  );
}
