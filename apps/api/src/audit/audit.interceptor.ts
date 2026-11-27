import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, catchError, from, mergeMap, of, throwError } from 'rxjs';
import type { Request } from 'express';
import { clientIp } from '../common/request-meta';
import { AuditService } from './audit.service';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<Request>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      // Reads are logged only when the handler opts in through auditHint.read.
      return next.handle().pipe(
        mergeMap((data) =>
          request.auditHint?.read
            ? from(this.safeWrite(request, 'SUCCESS')).pipe(mergeMap(() => of(data)))
            : of(data),
        ),
      );
    }

    return next.handle().pipe(
      mergeMap((data) => from(this.safeWrite(request, 'SUCCESS')).pipe(mergeMap(() => of(data)))),
      catchError((error: unknown) =>
        from(this.safeWrite(request, 'FAILURE')).pipe(mergeMap(() => throwError(() => error))),
      ),
    );
  }

  private async safeWrite(request: Request, outcome: 'SUCCESS' | 'FAILURE'): Promise<void> {
    try {
      const hint = request.auditHint ?? {};
      if (hint.skip) return;
      await this.audit.append({
        actorId: hint.actorId ?? request.user?.id ?? null,
        action: hint.action ?? `${request.method} ${request.path}`,
        entityType: hint.entityType ?? null,
        entityId: hint.entityId ?? null,
        clinicId: hint.clinicId ?? null,
        ip: clientIp(request),
        metadata: { outcome, method: request.method, path: request.path },
      });
    } catch {
      this.logger.error('Audit log write failed');
    }
  }
}
