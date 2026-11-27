import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  bookAppointmentSchema,
  listAppointmentsQuerySchema,
  patientLookupQuerySchema,
  rescheduleAppointmentSchema,
  slotsQuerySchema,
  type BookAppointmentInput,
  type ListAppointmentsQuery,
  type PatientLookupQuery,
  type RescheduleAppointmentInput,
  type SlotsQuery,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AppointmentsService } from './appointments.service';

@ApiTags('appointments')
@ApiBearerAuth()
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get('public-slots')
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  publicSlots(@Query(new ZodValidationPipe(slotsQuerySchema)) query: SlotsQuery) {
    return this.appointments.publicSlots(query.clinicId, query.date);
  }

  @Get('slots')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  slots(@CurrentUser() actor: AuthenticatedUser, @Query(new ZodValidationPipe(slotsQuerySchema)) query: SlotsQuery) {
    return this.appointments.slots(actor, query);
  }

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(listAppointmentsQuerySchema)) query: ListAppointmentsQuery,
    @Req() req: Request,
  ) {
    return this.appointments.list(actor, query, requestMeta(req));
  }

  @Post()
  @Roles('DOCTOR', 'STAFF', 'PATIENT')
  book(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(bookAppointmentSchema)) dto: BookAppointmentInput,
    @Req() req: Request,
  ) {
    return this.appointments.book(actor, dto, requestMeta(req));
  }

  @Patch(':id/reschedule')
  @Roles('DOCTOR', 'STAFF', 'PATIENT')
  reschedule(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rescheduleAppointmentSchema)) dto: RescheduleAppointmentInput,
    @Req() req: Request,
  ) {
    return this.appointments.reschedule(actor, id, dto.startsAt, requestMeta(req));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles('DOCTOR', 'STAFF', 'PATIENT')
  cancel(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.appointments.cancel(actor, id, requestMeta(req));
  }
}

@ApiTags('patients')
@ApiBearerAuth()
@Controller('patients')
export class PatientsController {
  constructor(private readonly appointments: AppointmentsService) {}

  /**
   * Exact-match lookup so staff can book for a patient and open their record.
   * Returns the account's id, name, and mobile, and the names of its records.
   */
  @Get('lookup')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  lookup(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(patientLookupQuerySchema)) query: PatientLookupQuery,
    @Req() req: Request,
  ) {
    return this.appointments.lookupPatient(actor, query.mobile, requestMeta(req));
  }
}
