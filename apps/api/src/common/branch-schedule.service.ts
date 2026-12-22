import { Injectable } from '@nestjs/common';
import {
  type BranchStatus,
  type ClosureView,
  type OpeningHourView,
  isBranchOpen,
  localParts,
  nextOpening,
} from '@gastro/shared';
import { PrismaService } from '../prisma/prisma.service';

/** `TIME` de Postgres llega como Date del 1970-01-01 en UTC. */
export function toTime(value: Date): string {
  return value.toISOString().slice(11, 16);
}

export function fromTime(value: string): Date {
  return new Date(`1970-01-01T${value}:00Z`);
}

/** `DATE` de Postgres llega como Date a medianoche UTC. */
export function toDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function fromDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

export interface BranchSchedule {
  hours: OpeningHourView[];
  /** Fechas `YYYY-MM-DD`. */
  closures: string[];
}

/** Estado abierto/cerrado de una sucursal según sus horarios y cierres (SPEC §2.4). */
@Injectable()
export class BranchScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  async hours(branchId: string): Promise<OpeningHourView[]> {
    const rows = await this.prisma.openingHour.findMany({
      where: { branchId },
      orderBy: [{ dayOfWeek: 'asc' }, { opensAt: 'asc' }],
    });
    return rows.map((h) => ({
      id: h.id,
      dayOfWeek: h.dayOfWeek,
      opensAt: toTime(h.opensAt),
      closesAt: toTime(h.closesAt),
    }));
  }

  /** Cierres desde ayer en adelante (ayer cubre la madrugada de una franja que cruza medianoche). */
  async upcomingClosures(branchId: string, today: string): Promise<ClosureView[]> {
    const since = new Date(`${today}T00:00:00Z`);
    since.setUTCDate(since.getUTCDate() - 1);
    const rows = await this.prisma.branchClosure.findMany({
      where: { branchId, date: { gte: since } },
      orderBy: { date: 'asc' },
    });
    return rows.map((c) => ({ id: c.id, date: toDate(c.date), reason: c.reason }));
  }

  async status(branchId: string, timeZone: string, now = new Date()): Promise<BranchStatus> {
    const { date } = localParts(now, timeZone);
    return this.evaluate(await this.load(branchId, date), timeZone, now);
  }

  /** Lo que define el estado sin depender de la hora: es lo que se puede guardar en caché. */
  async load(branchId: string, today: string): Promise<BranchSchedule> {
    const [hours, closures] = await Promise.all([
      this.hours(branchId),
      this.upcomingClosures(branchId, today),
    ]);
    return { hours, closures: closures.map((c) => c.date) };
  }

  evaluate(schedule: BranchSchedule, timeZone: string, now = new Date()): BranchStatus {
    const input = { ...schedule, now, timeZone };
    const isOpen = isBranchOpen(input);
    return { isOpen, nextOpening: isOpen ? null : nextOpening(input) };
  }
}
