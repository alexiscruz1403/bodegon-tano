import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Env } from '../../config/env';
import { DemoResetService } from './demo-reset.service';
import { DemoSimulatorService } from './demo-simulator.service';

const TICK_MS = 15_000;
/** Tope del tiempo que se recupera si un ciclo tardó: después de una pausa no llegan todos juntos. */
const MAX_ELAPSED_MS = 60_000;

/** El ciclo de la demo: reinicia si cambió el día y hace avanzar el local. Solo con DEMO_MODE. */
@Injectable()
export class DemoRunnerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DemoRunnerService.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private stopped = false;
  private lastTick = 0;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly reset: DemoResetService,
    private readonly simulator: DemoSimulatorService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get('DEMO_MODE', { infer: true })) return;
    this.logger.log('Modo demo activo');
    this.schedule(0);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  /** Cada ciclo se programa al terminar el anterior: nunca se superponen. */
  private schedule(delay: number): void {
    this.timer = setTimeout(() => {
      this.running = this.cycle().finally(() => {
        if (!this.stopped) this.schedule(TICK_MS);
      });
    }, delay);
  }

  private async cycle(): Promise<void> {
    try {
      await this.reset.resetIfNeeded();
      const now = Date.now();
      const elapsed = Math.min(now - this.lastTick, MAX_ELAPSED_MS);
      this.lastTick = now;
      await this.simulator.tick(elapsed);
    } catch (err) {
      this.logger.error({ err }, 'Falló un ciclo de la demo');
    }
  }
}
