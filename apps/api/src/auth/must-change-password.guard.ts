import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';

const ALLOWED_WHILE_PASSWORD_CHANGE = new Set([
  'POST /auth/first-login/password',
  'POST /auth/change-password',
  'POST /auth/logout',
  'GET /users/me',
]);

@Injectable()
export class MustChangePasswordGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.user?.mustChangePassword) return true;
    if (ALLOWED_WHILE_PASSWORD_CHANGE.has(`${request.method} ${request.path}`)) return true;
    throw new ForbiddenException({
      message: 'Change the temporary password before continuing',
      code: 'MUST_CHANGE_PASSWORD',
    });
  }
}
