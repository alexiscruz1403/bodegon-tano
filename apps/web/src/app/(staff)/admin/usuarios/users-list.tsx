'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ROLES,
  ROLE_DESCRIPTION,
  ROLE_LABEL,
  type Role,
  type UserCreateInput,
  type UserView,
  userCreateSchema,
} from '@gastro/shared';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Search,
  Unlock,
  Users,
} from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RefreshButton } from '@/components/ui/refresh-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner, errorMessage } from '@/components/ui/states';
import { useBranches } from '@/lib/branches';
import { formatDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { saveForm, useUnsavedGuard } from '@/lib/unsaved';
import { useCreateUser, useResetPassword, useUpdateUser, useUsers } from '@/lib/users';
import { cn } from '@/lib/utils';

const FILTERS: { value: Role | ''; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'ADMIN', label: 'Admin' },
  { value: 'CASHIER', label: 'Caja' },
  { value: 'WAITER', label: 'Mozos' },
  { value: 'COOK', label: 'Cocina' },
];

const ROLE_TONE: Record<Role, 'acc' | 'info' | 'ok' | 'warn'> = {
  ADMIN: 'acc',
  CASHIER: 'info',
  WAITER: 'ok',
  COOK: 'warn',
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

type Dialogs =
  | { kind: 'form'; user?: UserView }
  | { kind: 'toggle'; user: UserView }
  | { kind: 'reset'; user: UserView }
  | { kind: 'password'; email: string; fullName: string; password: string };

/** Personal del restaurante: rol, sucursales y acceso (RF-USR-02, RF-USR-03). */
export function UsersList() {
  const { data: me } = useSession();
  const [role, setRole] = useState<Role | ''>('');
  const [q, setQ] = useState('');
  const deferredQ = useDeferredValue(q.trim());
  const users = useUsers({ role: role || undefined, q: deferredQ || undefined });
  const [dialog, setDialog] = useState<Dialogs | null>(null);

  return (
    <section className="max-w-[1000px]">
      <header className="mb-5 flex flex-wrap items-start gap-3">
        <div className="grow">
          <h1 className="text-3xl tracking-tight">Usuarios</h1>
          <p className="text-sm text-mute">Quién trabaja, con qué rol y en qué sucursales.</p>
        </div>
        <RefreshButton keys={[['users']]} />
        <Button onClick={() => setDialog({ kind: 'form' })}>
          <Plus aria-hidden />
          Nuevo usuario
        </Button>
      </header>

      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <label className="relative max-w-[280px] min-w-[200px] grow">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
            aria-hidden
          />
          <Input
            className="pl-9"
            placeholder="Nombre o email"
            aria-label="Buscar usuario"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <SegmentedControl
          label="Filtrar por rol"
          value={role}
          onChange={setRole}
          options={FILTERS}
          itemClassName="max-sm:px-2.5 max-sm:text-[13px]"
        />
      </div>

      {users.isPending ? (
        <ListSkeleton avatar />
      ) : users.error ? (
        <ErrorBanner error={users.error} />
      ) : users.data.length === 0 ? (
        <EmptyState icon={Users} title="No hay usuarios con ese filtro" />
      ) : (
        <>
          <ul className="enter grid gap-2 sm:grid-cols-2 lg:hidden">
            {users.data.map((u) => (
              <li
                key={u.id}
                className={cn('rounded-xl bg-panel p-4 shadow-mise', !u.isActive && 'text-mute')}
              >
                <div className="flex items-start gap-2.5">
                  <Person user={u} isMe={u.id === me?.id} />
                  <Badge className="shrink-0" tone={u.isActive ? ROLE_TONE[u.role] : 'plain'}>
                    {ROLE_LABEL[u.role]}
                  </Badge>
                </div>
                <dl className="mt-3 grid gap-1 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="shrink-0 text-mute">Sucursales</dt>
                    <dd className="text-right">{branchNames(u)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="shrink-0 text-mute">Último ingreso</dt>
                    <dd className="text-right">{lastLogin(u)}</dd>
                  </div>
                </dl>
                <UserActions
                  user={u}
                  isMe={u.id === me?.id}
                  className="mt-3 border-t pt-2"
                  onAction={(kind) => setDialog({ kind, user: u })}
                />
              </li>
            ))}
          </ul>
          <div className="enter relative hidden overflow-x-auto rounded-xl bg-panel shadow-mise lg:block">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-mute">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">Persona</th>
                  <th className="px-3 py-2 font-medium">Rol</th>
                  <th className="px-3 py-2 font-medium">Sucursales</th>
                  <th className="px-3 py-2 font-medium">Último ingreso</th>
                  <th className="px-3 py-2">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.data.map((u) => (
                  <tr
                    key={u.id}
                    className={cn('border-b last:border-b-0', !u.isActive && 'text-mute')}
                  >
                    <td className="px-3 py-2.5">
                      <Person user={u} isMe={u.id === me?.id} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={u.isActive ? ROLE_TONE[u.role] : 'plain'}>
                        {ROLE_LABEL[u.role]}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-mute">{branchNames(u)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-mute">{lastLogin(u)}</td>
                    <td className="px-2 py-1.5">
                      <UserActions
                        user={u}
                        isMe={u.id === me?.id}
                        className="justify-end"
                        onAction={(kind) => setDialog({ kind, user: u })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <UserDialog
        editing={dialog?.kind === 'form' ? dialog : null}
        isSelf={dialog?.kind === 'form' && dialog.user?.id === me?.id}
        onClose={() => setDialog(null)}
        onCreated={(email, fullName, password) =>
          setDialog({ kind: 'password', email, fullName, password })
        }
      />
      <ToggleDialog
        user={dialog?.kind === 'toggle' ? dialog.user : null}
        onClose={() => setDialog(null)}
      />
      <ResetDialog
        user={dialog?.kind === 'reset' ? dialog.user : null}
        onClose={() => setDialog(null)}
        onReset={(u, password) =>
          setDialog({ kind: 'password', email: u.email, fullName: u.fullName, password })
        }
      />
      <PasswordDialog
        shown={dialog?.kind === 'password' ? dialog : null}
        onClose={() => setDialog(null)}
      />
    </section>
  );
}

const branchNames = (u: UserView) => u.branches.map((b) => b.name).join(', ') || 'Ninguna';
const lastLogin = (u: UserView) => (u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Nunca');

function Person({ user, isMe }: { user: UserView; isMe: boolean }) {
  return (
    <span className="flex min-w-0 grow items-center gap-2.5">
      <span
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-full bg-sunk text-xs font-semibold',
          !user.isActive && 'opacity-50',
        )}
        aria-hidden
      >
        {initials(user.fullName)}
      </span>
      <span className="min-w-0 leading-tight">
        <b className="block font-semibold">
          {user.fullName}
          {!user.isActive && <Badge className="ml-1.5">Inactivo</Badge>}
          {isMe && <span className="ml-1.5 text-xs text-mute">(vos)</span>}
        </b>
        <span className="block truncate text-xs text-mute">{user.email}</span>
      </span>
    </span>
  );
}

/** Acciones sobre un usuario; las comparten la tarjeta (mobile) y la fila (escritorio). */
function UserActions({
  user: u,
  isMe,
  className,
  onAction,
}: {
  user: UserView;
  isMe: boolean;
  className?: string;
  onAction: (kind: 'form' | 'reset' | 'toggle') => void;
}) {
  return (
    <span className={cn('flex gap-0.5', className)}>
      <Button
        variant="ghost"
        size="icon"
        className="size-9"
        aria-label={`Editar a ${u.fullName}`}
        onClick={() => onAction('form')}
      >
        <Pencil aria-hidden />
      </Button>
      {u.isActive && (
        <Button
          variant="ghost"
          size="icon"
          className="size-9"
          aria-label={`Restablecer la contraseña de ${u.fullName}`}
          onClick={() => onAction('reset')}
        >
          <KeyRound aria-hidden />
        </Button>
      )}
      {!isMe && (
        <Button
          variant="ghost"
          size="icon"
          className={cn('size-9', u.isActive && 'text-bad hover:text-bad')}
          aria-label={`${u.isActive ? 'Desactivar' : 'Reactivar'} a ${u.fullName}`}
          onClick={() => onAction('toggle')}
        >
          {u.isActive ? <Lock aria-hidden /> : <Unlock aria-hidden />}
        </Button>
      )}
    </span>
  );
}

function UserDialog({
  editing,
  isSelf,
  onClose,
  onCreated,
}: {
  editing: { user?: UserView } | null;
  isSelf: boolean;
  onClose: () => void;
  onCreated: (email: string, fullName: string, password: string) => void;
}) {
  const branches = useBranches();
  const create = useCreateUser();
  const update = useUpdateUser();
  const user = editing?.user;
  const pending = create.isPending || update.isPending;
  const activeBranches = (branches.data ?? []).filter(
    (b) => b.isActive || user?.branches.some((ub) => ub.id === b.id),
  );
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<UserCreateInput>({
    resolver: zodResolver(userCreateSchema),
    values: {
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      role: user?.role ?? 'WAITER',
      branchIds:
        user?.branches.map((b) => b.id) ??
        (activeBranches.length === 1 ? [activeBranches[0]!.id] : []),
    },
  });

  const close = () => {
    reset();
    onClose();
  };
  const submit = async (body: UserCreateInput) => {
    try {
      if (user) {
        const saved = await update.mutateAsync({ id: user.id, ...body });
        toast.success(`${saved.fullName} guardado`);
        close();
        return true;
      }
      const r = await create.mutateAsync(body);
      onCreated(r.user.email, r.user.fullName, r.temporaryPassword);
    } catch (e) {
      toast.error(errorMessage(e));
    }
    // Recién creado no se sigue de largo: la contraseña temporal se muestra una sola vez.
    return false;
  };
  const leave = useUnsavedGuard({
    dirty: editing !== null && isDirty,
    onSave: saveForm(handleSubmit, submit),
    onDiscard: close,
    description: user ? `Editaste a ${user.fullName}.` : 'El usuario no se creó.',
  });

  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && leave(close)}>
      <DialogContent title={user ? `Editar a ${user.fullName}` : 'Nuevo usuario'}>
        <form onSubmit={handleSubmit(submit)} noValidate className="mt-4 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="user-name">Nombre y apellido</Label>
              <Input
                id="user-name"
                autoFocus
                placeholder="Ej. Juana Pérez"
                aria-invalid={Boolean(errors.fullName)}
                {...register('fullName')}
              />
              <FieldError message={errors.fullName?.message} />
            </div>
            <div>
              <Label htmlFor="user-email">Email</Label>
              <Input
                id="user-email"
                type="email"
                autoComplete="off"
                placeholder="juana@turestaurante.com"
                aria-invalid={Boolean(errors.email)}
                {...register('email')}
              />
              <FieldError message={errors.email?.message} />
            </div>
          </div>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <fieldset disabled={isSelf}>
                <legend className="mb-1.5 text-sm font-medium">Rol</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ROLES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={field.value === r}
                      onClick={() => field.onChange(r)}
                      className="rounded-lg px-3 py-2 text-left text-sm shadow-[inset_0_0_0_1px_var(--line2)] aria-pressed:bg-acc-soft aria-pressed:shadow-[inset_0_0_0_1.5px_var(--acc)] disabled:opacity-60"
                    >
                      <b className="block font-semibold">{ROLE_LABEL[r]}</b>
                      <span className="text-xs text-mute">{ROLE_DESCRIPTION[r]}</span>
                    </button>
                  ))}
                </div>
                {isSelf && (
                  <p className="mt-1 text-xs text-mute">No podés cambiar tu propio rol.</p>
                )}
              </fieldset>
            )}
          />
          <Controller
            control={control}
            name="branchIds"
            render={({ field }) => (
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium">Sucursales</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {activeBranches.map((b) => (
                    <label key={b.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--acc)]"
                        checked={field.value.includes(b.id)}
                        onChange={(e) =>
                          field.onChange(
                            e.target.checked
                              ? [...field.value, b.id]
                              : field.value.filter((id) => id !== b.id),
                          )
                        }
                      />
                      {b.name}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-xs text-mute">
                  Si trabaja en más de una, elige en cuál está desde el panel.
                </p>
                <FieldError message={errors.branchIds?.message} />
              </fieldset>
            )}
          />
          {!user && (
            <p className="rounded-md bg-info/10 px-3 py-2 text-sm text-info">
              Le vamos a generar una contraseña temporal para que le pases.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {user ? 'Guardar' : 'Crear usuario'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ToggleDialog({ user, onClose }: { user: UserView | null; onClose: () => void }) {
  const update = useUpdateUser();
  const deactivate = user?.isActive ?? true;
  const onConfirm = () => {
    if (!user) return;
    update.mutate(
      { id: user.id, isActive: !user.isActive },
      {
        onSuccess: (u) => {
          toast.success(`${u.fullName} ${u.isActive ? 'reactivado' : 'desactivado'}`);
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };
  return (
    <Dialog open={user !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={user ? `¿${deactivate ? 'Desactivar' : 'Reactivar'} a ${user.fullName}?` : ''}
        description={
          deactivate
            ? 'No va a poder iniciar sesión y se cierran sus sesiones. Sus pedidos quedan registrados con su nombre y sus mesas pasan a "sin mozo asignado". Lo podés reactivar cuando quieras.'
            : 'Va a poder volver a iniciar sesión con su contraseña.'
        }
      >
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancelar</Button>
          </DialogClose>
          <Button
            variant={deactivate ? 'danger' : 'primary'}
            disabled={update.isPending}
            onClick={onConfirm}
          >
            {update.isPending && <Loader2 className="animate-spin" aria-hidden />}
            {deactivate ? 'Desactivar' : 'Reactivar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResetDialog({
  user,
  onClose,
  onReset,
}: {
  user: UserView | null;
  onClose: () => void;
  onReset: (user: UserView, password: string) => void;
}) {
  const reset = useResetPassword();
  return (
    <Dialog open={user !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={user ? `¿Restablecer la contraseña de ${user.fullName}?` : ''}
        description="Se cierran sus sesiones abiertas y se genera una contraseña temporal nueva para que le pases."
      >
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancelar</Button>
          </DialogClose>
          <Button
            disabled={reset.isPending}
            onClick={() =>
              user &&
              reset.mutate(user.id, {
                onSuccess: (r) => onReset(user, r.temporaryPassword),
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            {reset.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Restablecer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({
  shown,
  onClose,
}: {
  shown: { email: string; fullName: string; password: string } | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(shown.password);
      setCopied(true);
    } catch {
      toast.error('No se pudo copiar. Seleccionala y copiala a mano.');
    }
  };
  return (
    <Dialog
      open={shown !== null}
      onOpenChange={(o) => {
        if (!o) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <DialogContent
        title={shown ? `Contraseña temporal de ${shown.fullName}` : ''}
        description="Pasásela por un canal privado. No la vamos a volver a mostrar."
      >
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-sunk py-2 pr-2 pl-3">
          <code className="grow font-mono text-lg tracking-wide select-all">{shown?.password}</code>
          <Button variant="ghost" size="icon" aria-label="Copiar contraseña" onClick={copy}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          </Button>
        </div>
        <p className="mt-1.5 text-xs text-mute">Usuario: {shown?.email}</p>
        <DialogFooter>
          <DialogClose asChild>
            <Button>Listo, ya la copié</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
