import { z } from 'zod';
import { type Role, roleSchema } from './enums';

/** ABM de usuarios del personal (SPEC §2.3, §9.3). */

const userFields = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Escribí un email válido.')),
  fullName: z.string().trim().min(2, 'Escribí el nombre.').max(120, 'Como máximo 120 caracteres.'),
  role: roleSchema,
  branchIds: z.array(z.uuid()).min(1, 'Elegí al menos una sucursal.').max(50),
  isActive: z.boolean(),
});

/** La contraseña no se elige: se genera una temporal que se muestra una sola vez. */
export const userCreateSchema = userFields.omit({ isActive: true });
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

export interface CreatedUser extends PasswordResetResult {
  user: UserView;
}

export const ROLE_DESCRIPTION: Record<Role, string> = {
  WAITER: 'Salón, mesas y pedidos de sus mesas',
  CASHIER: 'Confirma, cobra, entrega y disponibilidad',
  COOK: 'Tickets de cocina y disponibilidad',
  ADMIN: 'Todo, incluida la configuración',
};
