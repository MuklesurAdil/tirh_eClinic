import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  collectionQuerySchema,
  createInvoiceSchema,
  listInvoicesQuerySchema,
  onlinePaymentSchema,
  recordPaymentSchema,
  type CollectionQuery,
  type CreateInvoiceInput,
  type ListInvoicesQuery,
  type OnlinePaymentInput,
  type RecordPaymentInput,
} from '@eclinic/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { BillingService } from './billing.service';

@ApiTags('billing')
@ApiBearerAuth()
@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('invoices')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(listInvoicesQuerySchema)) query: ListInvoicesQuery,
    @Req() req: Request,
  ) {
    return this.billing.list(actor, query, requestMeta(req));
  }

  @Post('invoices')
  @Roles('DOCTOR', 'STAFF')
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createInvoiceSchema)) body: CreateInvoiceInput,
    @Req() req: Request,
  ) {
    return this.billing.create(actor, body, requestMeta(req));
  }

  @Get('invoices/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  get(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.billing.get(actor, id, requestMeta(req));
  }

  @Post('invoices/:id/payments')
  @Roles('DOCTOR', 'STAFF')
  pay(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(recordPaymentSchema)) body: RecordPaymentInput,
    @Req() req: Request,
  ) {
    return this.billing.recordPayment(actor, id, body, requestMeta(req));
  }

  @Post('invoices/:id/pay-online')
  @Roles('PATIENT')
  payOnline(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(onlinePaymentSchema)) body: OnlinePaymentInput,
    @Req() req: Request,
  ) {
    return this.billing.payOnline(actor, id, body, requestMeta(req));
  }

  @Get('invoices/:id/receipt')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF', 'PATIENT')
  receipt(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Req() req: Request) {
    return this.billing.receipt(actor, id, requestMeta(req));
  }

  @Get('billing/collections')
  @Roles('SUPER_ADMIN', 'ADMIN', 'DOCTOR', 'STAFF')
  collections(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(collectionQuerySchema)) query: CollectionQuery,
    @Req() req: Request,
  ) {
    return this.billing.collections(actor, query, requestMeta(req));
  }
}
