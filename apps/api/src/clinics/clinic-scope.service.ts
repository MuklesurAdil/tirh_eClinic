import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ClinicScopeService {
  constructor(private readonly prisma: PrismaService) {}

  async assertCanAccess(user: AuthenticatedUser, clinicId: string) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException({ message: 'Clinic not found', code: 'CLINIC_NOT_FOUND' });
    if (!(await this.canAccess(user, clinic))) {
      throw new ForbiddenException({ message: 'You cannot access this clinic', code: 'CROSS_CLINIC' });
    }
    return clinic;
  }

  async canAccess(
    user: AuthenticatedUser,
    clinic: { id: string; ownerId: string | null; managerId?: string | null },
  ): Promise<boolean> {
    if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return true;
    if (user.role === 'DOCTOR') return clinic.ownerId === user.id;
    if (user.role === 'STAFF') {
      if (user.isClinicManager && clinic.managerId === user.id) return true;
      const membership = await this.prisma.clinicMember.findFirst({ where: { userId: user.id, clinicId: clinic.id } });
      return Boolean(membership);
    }
    return false;
  }

  whereFor(user: AuthenticatedUser): Prisma.ClinicWhereInput {
    if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return {};
    if (user.role === 'DOCTOR') return { ownerId: user.id };
    if (user.role === 'STAFF') return { members: { some: { userId: user.id } } };
    return { id: '__none__' };
  }
}
