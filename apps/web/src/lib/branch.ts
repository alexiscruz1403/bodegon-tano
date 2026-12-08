'use client';

import { type AuthUser } from '@gastro/shared';
import { useBranchStore } from '@/stores/branch-store';
import { useSession } from './session';

type Branch = AuthUser['branches'][number];

/** La elegida si sigue siendo del usuario; si no, la primera. */
export function pickBranch(branches: readonly Branch[], selectedId?: string): Branch | undefined {
  return branches.find((b) => b.id === selectedId) ?? branches[0];
}

/** Sucursal en la que trabaja el panel. Toda pantalla del personal la toma de acá. */
export function useCurrentBranch(): Branch | undefined {
  const { data: user } = useSession();
  const selected = useBranchStore((s) => (user ? s.byUser[user.id] : undefined));
  return user ? pickBranch(user.branches, selected) : undefined;
}

/** Cambia de sucursal. Las queries llevan el `branchId` en la key: cada pantalla recarga sola. */
export function useSelectBranch() {
  const { data: user } = useSession();
  const select = useBranchStore((s) => s.select);
  return (branchId: string) => {
    if (user) select(user.id, branchId);
  };
}
