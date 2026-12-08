import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Sucursal elegida en el panel, por usuario (dos personas pueden compartir la tablet de caja).
 * Solo guarda la preferencia: qué sucursales puede ver cada uno lo decide la sesión.
 */
interface BranchState {
  byUser: Record<string, string>;
  select: (userId: string, branchId: string) => void;
}

export const useBranchStore = create<BranchState>()(
  persist(
    (set) => ({
      byUser: {},
      select: (userId, branchId) => set((s) => ({ byUser: { ...s.byUser, [userId]: branchId } })),
    }),
    { name: 'gastro-branch', storage: createJSONStorage(() => localStorage) },
  ),
);
