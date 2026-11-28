import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  approveAccountSchema,
  clinicStaffQuerySchema,
  createUserSchema,
  doctorProfileSchema,
  staffPermissionsSchema,
  updateUserSchema,
  type ApproveAccountInput,
  type ClinicStaffQuery,
  type CreateUserInput,
  type DoctorProfileInput,
  type StaffPermissionsInput,
  type UpdateUserInput,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() actor: AuthenticatedUser) {
    return this.users.me(actor);
  }

  @Patch('me')
  @Roles('DOCTOR')
  updateMe(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(doctorProfileSchema)) dto: DoctorProfileInput,
    @Req() req: Request,
  ) {
    return this.users.updateMyProfile(actor, dto, requestMeta(req));
  }

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.users.list(actor);
  }

  @Get('pending')
  @Roles('SUPER_ADMIN', 'ADMIN')
  listPending(@CurrentUser() actor: AuthenticatedUser) {
    return this.users.listPending(actor);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createUserSchema)) dto: CreateUserInput,
    @Req() req: Request,
  ) {
    return this.users.create(actor, dto, requestMeta(req));
  }

  @HttpCode(200)
  @Post(':id/approval')
  @Roles('SUPER_ADMIN', 'ADMIN')
  decideApproval(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(approveAccountSchema)) dto: ApproveAccountInput,
    @Req() req: Request,
  ) {
    return this.users.decideApproval(actor, id, dto.decision, requestMeta(req));
  }

  @HttpCode(200)
  @Post(':id/permissions/can-create-staff')
  @Roles('SUPER_ADMIN', 'ADMIN')
  grant(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.users.grantCreateStaff(actor, id, requestMeta(req));
  }

  @HttpCode(200)
  @Post(':id/permissions/can-create-staff/revoke')
  @Roles('SUPER_ADMIN', 'ADMIN')
  revoke(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.users.revokeCreateStaff(actor, id, requestMeta(req));
  }

  @HttpCode(200)
  @Post(':id/deactivate')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  deactivate(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.users.setActive(actor, id, false, requestMeta(req));
  }

  @HttpCode(200)
  @Post(':id/reactivate')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  reactivate(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.users.setActive(actor, id, true, requestMeta(req));
  }

  @Get('clinic-staff')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  clinicStaff(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(clinicStaffQuerySchema)) query: ClinicStaffQuery,
  ) {
    return this.users.clinicStaff(actor, query.clinicId);
  }

  @Put(':id/staff-permissions')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  setStaffPermissions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(staffPermissionsSchema)) dto: StaffPermissionsInput,
    @Req() req: Request,
  ) {
    return this.users.setStaffPermissions(actor, id, dto.permissions, requestMeta(req));
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  get(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.users.get(actor, id);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR')
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) dto: UpdateUserInput,
    @Req() req: Request,
  ) {
    return this.users.update(actor, id, dto, requestMeta(req));
  }
}
