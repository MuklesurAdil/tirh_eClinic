import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  PATIENT_REGISTRATION_CONSENT,
  changePasswordSchema,
  firstLoginPasswordSchema,
  loginSchema,
  otpRequestSchema,
  otpVerifySchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  type ChangePasswordInput,
  type FirstLoginPasswordInput,
  type LoginInput,
  type OtpRequestInput,
  type OtpVerifyInput,
  type RegisterInput,
  type ResetPasswordInput,
} from '@eclinic/shared';
import type { Request, Response } from 'express';
import { env } from '../config/env';
import { CurrentUser, Public } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import type { AuthenticatedUser } from './auth.types';
import { AuthService } from './auth.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Get('consent')
  consent() {
    return PATIENT_REGISTRATION_CONSENT;
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('login')
  async login(
    @Body(new ZodValidationPipe(loginSchema)) dto: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(dto, requestMeta(req));
    this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return result;
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('otp/request')
  requestOtp(@Body(new ZodValidationPipe(otpRequestSchema)) dto: OtpRequestInput, @Req() req: Request) {
    return this.auth.requestOtp(dto, requestMeta(req));
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('otp/verify')
  async verifyOtp(
    @Body(new ZodValidationPipe(otpVerifySchema)) dto: OtpVerifyInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyOtp(dto, requestMeta(req));
    if ('refreshToken' in result) this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) dto: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.register(dto, requestMeta(req));
    this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return result;
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  resetPassword(@Body(new ZodValidationPipe(resetPasswordSchema)) dto: ResetPasswordInput, @Req() req: Request) {
    return this.auth.resetPassword(dto, requestMeta(req));
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('refresh')
  async refresh(
    @Body(new ZodValidationPipe(refreshSchema)) dto: { refreshToken?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken || req.cookies?.eclinic_refresh;
    const result = await this.auth.refresh(token, requestMeta(req));
    this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return result;
  }

  @HttpCode(200)
  @Post('logout')
  async logout(@CurrentUser() actor: AuthenticatedUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.logout(actor.id, actor.sessionId, requestMeta(req));
    res.clearCookie('eclinic_refresh', { path: '/' });
    return result;
  }

  @HttpCode(200)
  @Post('change-password')
  changePassword(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) dto: ChangePasswordInput,
    @Req() req: Request,
  ) {
    return this.auth.changePassword(actor.id, actor.sessionId, dto, requestMeta(req));
  }

  @HttpCode(200)
  @Post('first-login/password')
  completeFirstLogin(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(firstLoginPasswordSchema)) dto: FirstLoginPasswordInput,
    @Req() req: Request,
  ) {
    return this.auth.completeFirstLogin(actor.id, actor.sessionId, dto, requestMeta(req));
  }

  private setRefreshCookie(res: Response, refreshToken: string, refreshExpiresAt: string) {
    res.cookie('eclinic_refresh', refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
      expires: new Date(refreshExpiresAt),
    });
  }
}
