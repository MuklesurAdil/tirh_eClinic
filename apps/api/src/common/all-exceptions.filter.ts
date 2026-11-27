import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        response.status(status).json({ statusCode: status, message: body, code: 'REQUEST_FAILED' });
        return;
      }
      const record = body as Record<string, unknown>;
      const rawMessage = record.message;
      const message = Array.isArray(rawMessage)
        ? rawMessage.map(String).join(', ')
        : String(rawMessage ?? 'Request failed');
      response.status(status).json({
        statusCode: status,
        message,
        code: typeof record.code === 'string' ? record.code : 'REQUEST_FAILED',
        errors: record.errors,
      });
      return;
    }

    if (exception instanceof Error && (exception as { code?: string }).code === 'LIMIT_FILE_SIZE') {
      response.status(HttpStatus.BAD_REQUEST).json({
        statusCode: 400,
        message: 'The spreadsheet is larger than 2 MB',
        code: 'IMPORT_TOO_LARGE',
      });
      return;
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2002') {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: 409,
        message: 'Email or mobile is already in use',
        code: 'DUPLICATE',
      });
      return;
    }

    const name = exception instanceof Error ? exception.name : 'Error';
    const detail = exception instanceof Error ? exception.message : String(exception);
    this.logger.error(`Unhandled ${name}: ${detail}`);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      message: 'Something went wrong',
      code: 'INTERNAL',
    });
  }
}
