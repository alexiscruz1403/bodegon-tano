import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { BranchAccessService } from '../branch-access.service';
import { type RequestUser } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Guard global (SPEC §5.3): en toda ruta privada con `:branchId`, la sucursal tiene que ser del
 * restaurante del usuario y estar entre las suyas. Responde 404 para no revelar si existe.
 * Un `branchId` que no es UUID sigue de largo para que `ParseUUIDPipe` responda 400.
 */
@Injectable()
export class BranchAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: BranchAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const branchId = req.params?.branchId;
    if (!req.user || typeof branchId !== 'string' || !UUID_RE.test(branchId)) return true;

    await this.access.assert(req.user, branchId);
    return true;
  }
}
