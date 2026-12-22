'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type LoginInput, ROLE_HOME, canAccessRoute, loginSchema } from '@gastro/shared';
import {
  ChefHat,
  CircleAlert,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Receipt,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiRequestError } from '@/lib/api-client';
import { useLogin, useSession } from '@/lib/session';

/** Solo se aceptan rutas internas (evita redirecciones abiertas con ?next=//otro.sitio). */
function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

function errorBanner(error: unknown) {
  if (!(error instanceof ApiRequestError)) {
    return {
      icon: CircleAlert,
      tone: 'bad',
      text: 'No pudimos conectar con el servidor. Probá de nuevo.',
    };
  }
  if (error.status === 429) return { icon: Clock, tone: 'warn', text: error.message };
  if (error.status === 403) return { icon: Lock, tone: 'bad', text: error.message };
  if (error.status === 401) return { icon: CircleAlert, tone: 'bad', text: error.message };
  return { icon: CircleAlert, tone: 'bad', text: 'Algo salió mal. Probá de nuevo.' };
}

/** Usuarios del seed, uno por rol. */
const DEMO_USERS = [
  { label: 'Administración', email: 'admin@almacentano.demo', icon: ShieldCheck },
  { label: 'Caja', email: 'caja@almacentano.demo', icon: Receipt },
  { label: 'Mozo', email: 'mozo@almacentano.demo', icon: UtensilsCrossed },
  { label: 'Cocina', email: 'cocina@almacentano.demo', icon: ChefHat },
];

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const session = useSession();
  const login = useLogin();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  // Si ya hay sesión (cookie vigente), se entra directo.
  const user = session.data;
  useEffect(() => {
    if (!user) return;
    router.replace(next && canAccessRoute(user.role, next) ? next : ROLE_HOME[user.role]);
  }, [user, next, router]);

  const onSubmit = handleSubmit((values) => login.mutate(values));
  const banner = login.isError ? errorBanner(login.error) : null;
  const credentialsError = login.error instanceof ApiRequestError && login.error.status === 401;
  const busy = login.isPending || login.isSuccess;

  // Solo en la demo: la contraseña va en el código público de la página, a propósito.
  const demoPassword = process.env.NEXT_PUBLIC_DEMO_PASSWORD;

  return (
    <form onSubmit={onSubmit} noValidate className="w-full max-w-[360px]">
      <h1 className="mb-1.5 text-2xl">Entrar al panel</h1>
      <p className="mb-6 text-sm text-mute">Usá el email que te dio el administrador.</p>

      {banner && (
        <div
          role="alert"
          className={`mb-4 flex items-start gap-2 rounded-md px-3 py-2.5 text-sm ${
            banner.tone === 'warn' ? 'bg-warn/10 text-warn' : 'bg-bad/10 text-bad'
          }`}
        >
          <banner.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
          {banner.text}
        </div>
      )}

      <div className="mb-3.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          autoFocus
          aria-invalid={Boolean(errors.email) || credentialsError}
          aria-describedby={errors.email ? 'email-error' : undefined}
          {...register('email')}
        />
        {errors.email && (
          <p id="email-error" className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-bad">
            <CircleAlert className="size-3.5" aria-hidden />
            {errors.email.message}
          </p>
        )}
      </div>

      <div className="mb-3.5">
        <Label htmlFor="password">Contraseña</Label>
        <div className="relative">
          <Input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            className="pr-11"
            aria-invalid={Boolean(errors.password) || credentialsError}
            aria-describedby={errors.password ? 'password-error' : 'password-help'}
            {...register('password')}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute top-1 right-1 size-8 min-h-8"
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? <EyeOff /> : <Eye />}
          </Button>
        </div>
        {errors.password ? (
          <p
            id="password-error"
            className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-bad"
          >
            <CircleAlert className="size-3.5" aria-hidden />
            {errors.password.message}
          </p>
        ) : (
          <p id="password-help" className="mt-1.5 text-[12.5px] text-mute">
            ¿La olvidaste? Pedile al administrador que la restablezca.
          </p>
        )}
      </div>

      <Button type="submit" size="lg" className="mt-1.5 w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" aria-hidden />}
        {busy ? 'Entrando…' : 'Entrar'}
      </Button>

      {demoPassword && (
        <fieldset disabled={busy} className="mt-7 border-t pt-5">
          <legend className="sr-only">Probar la demo</legend>
          <p className="mb-2.5 text-sm text-mute">Probá la demo sin registrarte. Entrar como:</p>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_USERS.map(({ label, email, icon: Icon }) => (
              <Button
                key={email}
                type="button"
                variant="secondary"
                className="justify-start"
                aria-label={`Entrar como ${label}`}
                onClick={() => login.mutate({ email, password: demoPassword })}
              >
                <Icon aria-hidden />
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
      )}
    </form>
  );
}
