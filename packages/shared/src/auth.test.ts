import { describe, expect, it } from 'vitest';
import { changePasswordSchema, loginSchema } from './auth';

describe('esquemas de auth', () => {
  it('normaliza el email del login', () => {
    const r = loginSchema.parse({ email: '  Admin@BodegonTano.demo ', password: 'x' });
    expect(r.email).toBe('admin@bodegontano.demo');
  });

  it('exige contraseña nueva de 10+ caracteres y distinta', () => {
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'a', newPassword: 'corta' }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'misma-clave-123',
        newPassword: 'misma-clave-123',
      }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'vieja-clave-1',
        newPassword: 'nueva-clave-segura',
      }).success,
    ).toBe(true);
  });
});
