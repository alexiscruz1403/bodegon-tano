import { type INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { REALTIME_PATH } from '@gastro/shared';
import { type Server, type ServerOptions } from 'socket.io';

/** Socket.IO con el mismo CORS que la API REST. En producción todo va por el mismo dominio. */
export class RealtimeAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    return super.createIOServer(port, {
      ...options,
      path: REALTIME_PATH,
      // Sin barra final: el rewrite de Next (dev) redirige `/socket.io/` a `/socket.io`.
      addTrailingSlash: false,
      cors: { origin: this.origins, credentials: true },
    }) as Server;
  }
}
