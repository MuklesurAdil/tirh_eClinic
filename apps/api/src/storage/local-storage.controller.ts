import { Controller, Get, HttpCode, NotFoundException, Param, Put, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../common/auth.decorators';
import { requestMeta } from '../common/request-meta';
import { env } from '../config/env';
import { LocalStorageProvider } from './local-storage.provider';
import { attachmentDisposition } from './storage-provider';

/**
 * Serves the local driver's signed URLs. The token in the path is the
 * credential, so these routes are public and never audited by path.
 */
@ApiExcludeController()
@Controller('storage/local')
export class LocalStorageController {
  constructor(private readonly local: LocalStorageProvider) {}

  @Public()
  @Put(':token')
  @HttpCode(200)
  async upload(@Param('token') token: string, @Req() req: Request) {
    this.requireLocalDriver();
    requestMeta(req).hint.skip = true;
    const payload = this.local.verify(token, 'put');
    await this.local.save(payload, req.headers['content-type'], req);
    return {};
  }

  @Public()
  @Get(':token')
  async download(@Param('token') token: string, @Req() req: Request, @Res() res: Response) {
    this.requireLocalDriver();
    requestMeta(req).hint.skip = true;
    const payload = this.local.verify(token, 'get');
    const { stream, sizeBytes } = await this.local.open(payload);
    res.setHeader('Content-Type', payload.ct);
    res.setHeader('Content-Length', String(sizeBytes));
    res.setHeader('Content-Disposition', attachmentDisposition(payload.name ?? 'download'));
    res.setHeader('Cache-Control', 'private, no-store');
    stream.pipe(res);
  }

  private requireLocalDriver() {
    if (env.STORAGE_DRIVER !== 'local') throw new NotFoundException();
  }
}
