import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { type Env } from './config/env';
import { RealtimeAdapter } from './modules/realtime/realtime.adapter';

export const API_PREFIX = 'api/v1';

/** Configuración HTTP común a main.ts y a los tests e2e. */
export function setupApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  app.setGlobalPrefix(API_PREFIX);
  // Detrás de Caddy: la IP real del visitante llega en X-Forwarded-For (rate limiting, logs)
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.use(helmet());
  app.use(cookieParser());
  const origins = config
    .get('CORS_ORIGIN', { infer: true })
    .split(',')
    .map((o) => o.trim());
  app.enableCors({ origin: origins, credentials: true });
  app.useWebSocketAdapter(new RealtimeAdapter(app, origins));
  app.enableShutdownHooks();
}
