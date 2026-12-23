import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  type AccessTokenPayload,
  JOIN_MESSAGE,
  type JoinAck,
  joinRoomSchema,
  REALTIME_NAMESPACE,
  Role,
  roleSchema,
  rooms,
} from '@gastro/shared';
import { type Namespace, type Socket } from 'socket.io';
import { PrismaService } from '../../prisma/prisma.service';

/** Error del handshake que el cliente reconoce para refrescar el token y reintentar. */
export const UNAUTHORIZED = 'unauthorized';

const KITCHEN_ROLES: readonly Role[] = [Role.ADMIN, Role.COOK];
const STAFF_ROLES: readonly Role[] = [Role.ADMIN, Role.WAITER, Role.CASHIER];

interface SocketData {
  user?: AccessTokenPayload;
}

/**
 * Gateway de Socket.IO (SPEC §10). El personal se autentica en el handshake (`auth.token`) y entra
 * solo a las rooms de sus sucursales según su rol; los anónimos solo pueden unirse a rooms públicas.
 */
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Namespace;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: Namespace): void {
    server.use((socket, next) => {
      const token: unknown = socket.handshake.auth?.token;
      if (token === undefined || token === null || token === '') return next();
      if (typeof token !== 'string') return next(new Error(UNAUTHORIZED));
      this.jwt
        .verifyAsync<AccessTokenPayload>(token)
        .then((payload) => {
          (socket.data as SocketData).user = {
            sub: payload.sub,
            role: roleSchema.parse(payload.role),
            restaurantId: payload.restaurantId,
          };
          next();
        })
        .catch(() => next(new Error(UNAUTHORIZED)));
    });
  }

  async handleConnection(client: Socket): Promise<void> {
    const user = (client.data as SocketData).user;
    if (!user) return;
    try {
      const branches = await this.prisma.branch.findMany({
        where: {
          restaurantId: user.restaurantId,
          isActive: true,
          ...(user.role === Role.ADMIN ? {} : { users: { some: { userId: user.sub } } }),
        },
        select: { id: true },
      });
      const joined: string[] = [];
      for (const { id } of branches) {
        if (KITCHEN_ROLES.includes(user.role)) joined.push(rooms.kitchen(id));
        if (STAFF_ROLES.includes(user.role)) joined.push(rooms.staff(id));
      }
      await client.join(joined);
      client.emit('ready', { rooms: joined.length });
    } catch (err) {
      this.logger.error({ err }, 'No se pudo asignar las rooms del personal');
      client.disconnect(true);
    }
  }

  /** Personal con alguna pantalla abierta en este momento. */
  connectedUserIds(): Set<string> {
    const ids = new Set<string>();
    for (const socket of this.server?.sockets.values() ?? []) {
      const user = (socket.data as SocketData).user;
      if (user) ids.add(user.sub);
    }
    return ids;
  }

  /** Rooms públicas: pantalla de retiro de una sucursal o seguimiento de un pedido. */
  @SubscribeMessage(JOIN_MESSAGE)
  async join(@ConnectedSocket() client: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const parsed = joinRoomSchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: 'Room inválida.' };
    const msg = parsed.data;
    if (msg.room === 'pickup') {
      const branch = await this.prisma.branch.findFirst({
        where: { id: msg.branchId, isActive: true },
        select: { id: true },
      });
      if (!branch) return { ok: false, error: 'Local inexistente.' };
      await client.join(rooms.pickup(branch.id));
      return { ok: true };
    }
    const order = await this.prisma.order.findUnique({
      where: { trackingToken: msg.trackingToken },
      select: { trackingToken: true },
    });
    if (!order) return { ok: false, error: 'Pedido inexistente.' };
    await client.join(rooms.order(order.trackingToken));
    return { ok: true };
  }
}
