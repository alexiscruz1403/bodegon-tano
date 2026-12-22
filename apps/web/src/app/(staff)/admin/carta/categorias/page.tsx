'use client';

import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { zodResolver } from '@hookform/resolvers/zod';
import { type Category, type CategoryInput, categoryInputSchema } from '@gastro/shared';
import { BookOpen, GripVertical, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RefreshButton } from '@/components/ui/refresh-button';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  useCategories,
  useDeleteCategory,
  useReorderCategories,
  useSaveCategory,
} from '@/lib/catalog';
import { plural } from '@/lib/format';
import { saveForm, useUnsavedGuard } from '@/lib/unsaved';
import { cn } from '@/lib/utils';

export default function CategoriesPage() {
  const { data: categories, isPending, error } = useCategories();
  const reorder = useReorderCategories();
  const save = useSaveCategory();
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [blocked, setBlocked] = useState<Category | null>(null);
  const remove = useDeleteCategory();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (isPending) return <ListSkeleton />;
  if (error) return <ErrorBanner error={error} />;

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!categories || !over || active.id === over.id) return;
    const from = categories.findIndex((c) => c.id === active.id);
    const to = categories.findIndex((c) => c.id === over.id);
    const ids = arrayMove(categories, from, to).map((c) => c.id);
    reorder.mutate(ids, {
      onSuccess: () => toast.success('Orden guardado'),
      onError: (e) => toast.error(errorMessage(e)),
    });
  }

  function toggle(c: Category, isActive: boolean) {
    save.mutate(
      { id: c.id, isActive },
      {
        onSuccess: () => toast.success(`${c.name} ${isActive ? 'visible' : 'oculta'} en la carta`),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  }

  function askDelete(c: Category) {
    if (c.productCount > 0) return setBlocked(c);
    remove.mutate(c.id, {
      onSuccess: () => toast.success(`${c.name} eliminada`),
      onError: (e) => toast.error(errorMessage(e)),
    });
  }

  return (
    <section className="enter max-w-[680px]">
      {categories.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Tu carta está vacía"
          action={
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              Crear la primera categoría
            </Button>
          }
        >
          Empezá creando una categoría, por ejemplo &quot;Entradas&quot; o &quot;Pizzas&quot;.
        </EmptyState>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm text-mute">Arrastrá para cambiar el orden en la carta.</p>
            <RefreshButton keys={[['catalog']]} />
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={categories} strategy={verticalListSortingStrategy}>
              <ul className="grid gap-1">
                {categories.map((c) => (
                  <CategoryRow
                    key={c.id}
                    category={c}
                    onToggle={(v) => toggle(c, v)}
                    onEdit={() => setEditing(c)}
                    onDelete={() => askDelete(c)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            Agregar categoría
          </Button>
        </>
      )}

      <CategoryDialog editing={editing} onClose={() => setEditing(null)} />

      <Dialog open={Boolean(blocked)} onOpenChange={(o) => !o && setBlocked(null)}>
        {blocked && (
          <DialogContent
            role="alertdialog"
            title={`No se puede eliminar ${blocked.name}`}
            description={`Tiene ${plural(blocked.productCount, 'producto')}. Movelos a otra categoría o ocultala para sacarla de la carta sin perder nada.`}
          >
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost">Entendido</Button>
              </DialogClose>
              {blocked.isActive && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    toggle(blocked, false);
                    setBlocked(null);
                  }}
                >
                  Ocultar categoría
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

function CategoryRow({
  category: c,
  onToggle,
  onEdit,
  onDelete,
}: {
  category: Category;
  onToggle: (v: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: c.id,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'grid grid-cols-[28px_minmax(0,1fr)_auto_auto_auto] items-center gap-2 rounded-lg bg-panel py-2 pr-2 pl-1 shadow-mise',
        isDragging && 'relative z-10 shadow-mise-lg',
      )}
    >
      <button
        type="button"
        className="grid h-9 cursor-grab touch-none place-items-center rounded-sm text-faint hover:text-ink active:cursor-grabbing"
        aria-label={`Mover ${c.name}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <span className="min-w-0">
        <b className={cn('block truncate font-semibold', !c.isActive && 'text-mute')}>{c.name}</b>
        <span className="text-xs text-mute">
          {plural(c.productCount, 'producto')}
          {!c.isActive && (
            <Badge className="ml-2" tone="plain">
              Oculta
            </Badge>
          )}
        </span>
      </span>
      <Switch checked={c.isActive} onCheckedChange={onToggle} aria-label={`Visible: ${c.name}`} />
      <Button
        variant="ghost"
        size="icon"
        className="size-9"
        onClick={onEdit}
        aria-label={`Editar ${c.name}`}
      >
        <Pencil aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-9"
        onClick={onDelete}
        aria-label={`Eliminar ${c.name}`}
      >
        <Trash2 aria-hidden />
      </Button>
    </li>
  );
}

function CategoryDialog({
  editing,
  onClose,
}: {
  editing: Category | 'new' | null;
  onClose: () => void;
}) {
  const save = useSaveCategory();
  const current = editing && editing !== 'new' ? editing : null;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<CategoryInput>({
    resolver: zodResolver(categoryInputSchema),
    values: {
      name: current?.name ?? '',
      description: current?.description ?? '',
      isActive: current?.isActive ?? true,
    },
  });

  const submit = async (values: CategoryInput) => {
    try {
      await save.mutateAsync({ ...values, id: current?.id });
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
    toast.success(current ? 'Categoría guardada' : 'Categoría creada');
    close();
    return true;
  };
  const onSave = saveForm(handleSubmit, submit);
  const close = () => {
    reset();
    onClose();
  };
  const leave = useUnsavedGuard({
    dirty: editing !== null && isDirty,
    onSave,
    onDiscard: close,
    description: current ? `Editaste la categoría ${current.name}.` : 'La categoría no se creó.',
  });

  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && leave(close)}>
      <DialogContent title={current ? 'Editar categoría' : 'Nueva categoría'}>
        <form onSubmit={handleSubmit(submit)} noValidate className="mt-4 grid gap-3.5">
          <div>
            <Label htmlFor="cat-name">Nombre</Label>
            <Input
              id="cat-name"
              autoFocus
              placeholder="Ej. Pizzas"
              aria-invalid={Boolean(errors.name)}
              {...register('name')}
            />
            <FieldError message={errors.name?.message} />
          </div>
          <div>
            <Label htmlFor="cat-desc">
              Descripción <span className="font-normal text-mute">(opcional)</span>
            </Label>
            <Textarea id="cat-desc" rows={2} {...register('description')} />
            <FieldError message={errors.description?.message} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
              {current ? 'Guardar' : 'Crear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
