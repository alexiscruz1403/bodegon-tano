import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type Request } from 'express';
import { type Observable, concatMap } from 'rxjs';
import { type RequestUser } from '../decorators/current-user.decorator';
import { CacheService } from './cache.service';

/**
 * Para los controladores que editan lo que se guarda en caché (carta, horarios, restaurante): toda
 * escritura exitosa la invalida antes de responder, así quien la hizo ya lee lo nuevo.
 */
@Injectable()
export class InvalidatesCacheInterceptor implements NestInterceptor {
  constructor(private readonly cache: CacheService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const restaurantId = req.user?.restaurantId;
    if (req.method === 'GET' || !restaurantId) return next.handle();
    return next.handle().pipe(
      concatMap(async (result: unknown) => {
        await this.cache.invalidate(restaurantId);
        return result;
      }),
    );
  }
}
