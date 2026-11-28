import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { FavouriteMedicineInput, MedicineSearchQuery } from '@eclinic/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClinicScopeService } from '../clinics/clinic-scope.service';
import type { RequestMeta } from '../common/request-meta';
import { PrismaService } from '../prisma/prisma.service';
import { markAudit } from '../records/record-helpers';

function presentFavourite(row: {
  id: string;
  medicineName: string;
  potency: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  instructions: string | null;
}) {
  return {
    id: row.id,
    medicineName: row.medicineName,
    potency: row.potency || null,
    dosage: row.dosage,
    frequency: row.frequency,
    duration: row.duration,
    instructions: row.instructions,
  };
}

@Injectable()
export class MedicinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ClinicScopeService,
  ) {}

  async search(actor: AuthenticatedUser, query: MedicineSearchQuery) {
    const q = query.q.trim();
    const clinicFilter = this.scope.whereFor(actor);
    if (query.clinicId) {
      await this.scope.assertCanAccess(actor, query.clinicId);
    }

    const [catalog, favourites, recent] = await Promise.all([
      this.prisma.clinicMedicine.findMany({
        where: {
          isActive: true,
          name: { contains: q, mode: 'insensitive' },
          clinic: query.clinicId ? { id: query.clinicId } : clinicFilter,
        },
        orderBy: { name: 'asc' },
        take: 20,
        select: { name: true, potency: true, dosage: true },
        distinct: ['name', 'potency'],
      }),
      actor.role === 'DOCTOR'
        ? this.prisma.doctorFavouriteMedicine.findMany({
            where: { doctorId: actor.id, medicineName: { contains: q, mode: 'insensitive' } },
            orderBy: { medicineName: 'asc' },
            take: 10,
          })
        : Promise.resolve([]),
      actor.role === 'DOCTOR'
        ? this.prisma.prescriptionItem.findMany({
            where: {
              medicineName: { contains: q, mode: 'insensitive' },
              prescription: { doctorId: actor.id, status: 'ISSUED' },
            },
            orderBy: { prescription: { issuedAt: 'desc' } },
            take: 30,
            select: {
              medicineName: true,
              potency: true,
              dosage: true,
              frequency: true,
              duration: true,
              instructions: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const seen = new Set<string>();
    const recentUnique = [];
    for (const item of recent) {
      const key = `${item.medicineName}|${item.potency ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      recentUnique.push({ ...item, source: 'recent' as const });
      if (recentUnique.length >= 10) break;
    }

    return {
      catalog: catalog.map((item) => ({
        medicineName: item.name,
        potency: item.potency || null,
        dosage: item.dosage,
        source: 'catalog' as const,
      })),
      favourites: favourites.map((item) => ({ ...presentFavourite(item), source: 'favourite' as const })),
      recent: recentUnique,
    };
  }

  async listFavourites(actor: AuthenticatedUser) {
    const rows = await this.prisma.doctorFavouriteMedicine.findMany({
      where: { doctorId: actor.id },
      orderBy: { medicineName: 'asc' },
    });
    return rows.map(presentFavourite);
  }

  async addFavourite(actor: AuthenticatedUser, dto: FavouriteMedicineInput, meta: RequestMeta) {
    const potency = dto.potency?.trim() ?? '';
    try {
      const created = await this.prisma.doctorFavouriteMedicine.create({
        data: {
          doctorId: actor.id,
          medicineName: dto.medicineName,
          potency,
          dosage: dto.dosage ?? null,
          frequency: dto.frequency ?? null,
          duration: dto.duration ?? null,
          instructions: dto.instructions ?? null,
        },
      });
      markAudit(meta, actor, { action: 'MEDICINE_FAVOURITE_ADD', entityType: 'DoctorFavouriteMedicine', entityId: created.id });
      return presentFavourite(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ message: 'That favourite is already saved', code: 'FAVOURITE_EXISTS' });
      }
      throw error;
    }
  }

  async removeFavourite(actor: AuthenticatedUser, id: string, meta: RequestMeta) {
    const row = await this.prisma.doctorFavouriteMedicine.findFirst({ where: { id, doctorId: actor.id } });
    if (!row) throw new NotFoundException({ message: 'Favourite not found', code: 'FAVOURITE_NOT_FOUND' });
    await this.prisma.doctorFavouriteMedicine.delete({ where: { id: row.id } });
    markAudit(meta, actor, { action: 'MEDICINE_FAVOURITE_REMOVE', entityType: 'DoctorFavouriteMedicine', entityId: row.id });
    return { id: row.id, deleted: true };
  }

  async recent(actor: AuthenticatedUser) {
    const rows = await this.prisma.prescriptionItem.findMany({
      where: { prescription: { doctorId: actor.id, status: 'ISSUED' } },
      orderBy: { prescription: { issuedAt: 'desc' } },
      take: 40,
      select: {
        medicineName: true,
        potency: true,
        dosage: true,
        frequency: true,
        duration: true,
        instructions: true,
      },
    });
    const seen = new Set<string>();
    const unique = [];
    for (const row of rows) {
      const key = `${row.medicineName}|${row.potency ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
      if (unique.length >= 20) break;
    }
    return unique;
  }
}
