import { z } from 'zod';
import { PASSWORD_MIN_LENGTH } from './auth';
import { type Role, roleSchema } from './enums';

/** ABM de usuarios del personal (SPEC §2.3, §9.3). */

const userFields = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Escribí un email válido.')),
  fullName: z.string().trim().min(2, 'Escribí el nombre.').max(120, 'Como máximo 120 caracteres.'),
  role: roleSchema,
  branchIds: z.array(z.uuid()).min(1, 'Elegí al menos una sucursal.').max(50),
  isActive: z.boolean(),
});

export const userCreateSchema = userFields.omit({ isActive: true }).extend({
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Al menos ${PASSWORD_MIN_LENGTH} caracteres.`)
    .max(128, 'Como máximo 128 caracteres.'),
});
export type UserCreateInput = z.input<typeof userCreateSchema>;

export const userUpdateSchema = userFields.partial();
export type UserUpdateInput = z.input<typeof userUpdateSchema>;

export const userListQuerySchema = z.object({
  role: roleSchema.optional(),
  branchId: z.uuid().optional(),
  q: z.string().trim().max(80).optional(),
});
export type UserListQuery = z.input<typeof userListQuerySchema>;

export interface UserView {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  branches: { id: string; name: string }[];
}

export interface PasswordResetResult {
  /** Contraseña temporal: se muestra una sola vez. */
  temporaryPassword: string;
}
