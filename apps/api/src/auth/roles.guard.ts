import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RoleName } from '@eclinic/shared';
import type { Request } from 'express';
import { ROLES_KEY } from '../common/auth.decorators';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<RoleName[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.user || !roles.includes(request.user.role)) {
      throw new ForbiddenException({ message: 'You do not have access to this resource', code: 'ROLE_FORBIDDEN' });
    }
    return true;
  }
}
