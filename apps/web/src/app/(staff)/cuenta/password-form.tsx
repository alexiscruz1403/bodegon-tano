'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ChangePasswordInput,
  PASSWORD_MIN_LENGTH,
  changePasswordSchema,
} from '@gastro/shared';
import { useMutation } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiRequestError, api } from '@/lib/api-client';
import { saveForm, useUnsavedGuard } from '@/lib/unsaved';

const formSchema = changePasswordSchema
  .and(z.object({ repeat: z.string() }))
  .refine((v) => v.repeat === v.newPassword, {
    path: ['repeat'],
    message: 'No coincide con la nueva contraseña.',
  });
type FormValues = z.infer<typeof formSchema>;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-bad">
      <CircleAlert className="size-3.5" aria-hidden />
      {message}
    </p>
  );
}

export function PasswordForm() {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), mode: 'onTouched' });

  const change = useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      api<void>('/auth/me/password', { method: 'PATCH', body: input }),
    onSuccess: () => reset(),
  });

  const submit = async ({ currentPassword, newPassword }: FormValues) => {
    try {
      await change.mutateAsync({ currentPassword, newPassword });
      return true;
    } catch {
      return false; // El error queda a la vista arriba del formulario.
    }
  };
  useUnsavedGuard({
    dirty: isDirty,
    onSave: saveForm(handleSubmit, submit),
    onDiscard: () => reset(),
    description: 'La contraseña no se cambió.',
  });

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="max-w-[420px]">
      {change.isSuccess && (
        <div
          role="status"
          className="mb-4 flex gap-2 rounded-md bg-ok/10 px-3 py-2.5 text-sm text-ok"
        >
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Contraseña actualizada. Cerramos las otras sesiones.
        </div>
      )}
      {change.isError && (
        <div
          role="alert"
          className="mb-4 flex gap-2 rounded-md bg-bad/10 px-3 py-2.5 text-sm text-bad"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {change.error instanceof ApiRequestError ? change.error.message : 'Algo salió mal.'}
        </div>
      )}

      <div className="mb-3.5">
        <Label htmlFor="currentPassword">Contraseña actual</Label>
        <Input
          id="currentPassword"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(errors.currentPassword)}
          {...register('currentPassword')}
        />
        <FieldError id="currentPassword-error" message={errors.currentPassword?.message} />
      </div>
      <div className="mb-3.5">
        <Label htmlFor="newPassword">Nueva contraseña</Label>
        <Input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.newPassword)}
          {...register('newPassword')}
        />
        {errors.newPassword ? (
          <FieldError id="newPassword-error" message={errors.newPassword.message} />
        ) : (
          <p className="mt-1.5 text-[12.5px] text-mute">
            Al menos {PASSWORD_MIN_LENGTH} caracteres. Recomendado: una frase que recuerdes.
          </p>
        )}
      </div>
      <div className="mb-5">
        <Label htmlFor="repeat">Repetir nueva contraseña</Label>
        <Input
          id="repeat"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.repeat)}
          {...register('repeat')}
        />
        <FieldError id="repeat-error" message={errors.repeat?.message} />
      </div>
      <Button type="submit" disabled={change.isPending}>
        {change.isPending && <Loader2 className="animate-spin" aria-hidden />}
        Guardar contraseña
      </Button>
    </form>
  );
}
