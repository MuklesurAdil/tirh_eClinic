import { createHmac, timingSafeEqual } from 'crypto';
import { createReadStream, createWriteStream } from 'fs';
import { mkdir, rename, rm, stat, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';
import { Transform } from 'stream';
import { pipeline } from 'stream/promises';
import type { Readable } from 'stream';
import { ForbiddenException, Injectable, PayloadTooLargeException, BadRequestException } from '@nestjs/common';
import { env } from '../config/env';
import {
  DOWNLOAD_URL_TTL_SECONDS,
  UPLOAD_URL_TTL_SECONDS,
  type SignedDownload,
  type SignedUpload,
  type StorageProvider,
} from './storage-provider';

export type LocalTokenPayload = {
  op: 'put' | 'get';
  key: string;
  /** Expiry as Unix seconds. */
  exp: number;
  ct: string;
  size?: number;
  name?: string;
};

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/_-]*$/;

/** Writes to disk and signs its own URLs with HMAC. For development and tests only. */
@Injectable()
export class LocalStorageProvider implements StorageProvider {
  private readonly root = resolve(process.cwd(), env.STORAGE_LOCAL_DIR);

  private secret(): Buffer {
    return createHmac('sha256', Buffer.from(env.ENCRYPTION_KEY, 'hex')).update('local-storage-urls').digest();
  }

  private baseUrl(): string {
    return (env.API_PUBLIC_URL ?? `http://localhost:${env.PORT}`).replace(/\/$/, '');
  }

  private sign(payload: LocalTokenPayload): string {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = createHmac('sha256', this.secret()).update(body).digest('base64url');
    return `${body}.${signature}`;
  }

  verify(token: string, op: LocalTokenPayload['op']): LocalTokenPayload {
    const [body, signature] = token.split('.');
    const denied = () => new ForbiddenException({ message: 'This link is not valid', code: 'INVALID_STORAGE_LINK' });
    if (!body || !signature) throw denied();
    const expected = createHmac('sha256', this.secret()).update(body).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw denied();
    let payload: LocalTokenPayload;
    try {
      payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as LocalTokenPayload;
    } catch {
      throw denied();
    }
    if (payload.op !== op || payload.exp * 1000 < Date.now() || !KEY_PATTERN.test(payload.key)) throw denied();
    return payload;
  }

  private pathFor(key: string): string {
    if (!KEY_PATTERN.test(key) || key.includes('..')) throw new Error('Invalid storage key');
    return join(this.root, key);
  }

  async createUploadUrl(input: { key: string; contentType: string; sizeBytes: number }): Promise<SignedUpload> {
    const token = this.sign({
      op: 'put',
      key: input.key,
      exp: Math.floor(Date.now() / 1000) + UPLOAD_URL_TTL_SECONDS,
      ct: input.contentType,
      size: input.sizeBytes,
    });
    return {
      url: `${this.baseUrl()}/storage/local/${token}`,
      method: 'PUT',
      headers: { 'Content-Type': input.contentType },
      expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
    };
  }

  async putObject(input: { key: string; contentType: string; body: Buffer }): Promise<void> {
    const target = this.pathFor(input.key);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, input.body);
  }

  async createDownloadUrl(input: { key: string; fileName: string; contentType: string }): Promise<SignedDownload> {
    const token = this.sign({
      op: 'get',
      key: input.key,
      exp: Math.floor(Date.now() / 1000) + DOWNLOAD_URL_TTL_SECONDS,
      ct: input.contentType,
      name: input.fileName,
    });
    return { url: `${this.baseUrl()}/storage/local/${token}`, expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS };
  }

  async stat(key: string): Promise<{ sizeBytes: number } | null> {
    try {
      const info = await stat(this.pathFor(key));
      return info.isFile() ? { sizeBytes: info.size } : null;
    } catch {
      return null;
    }
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  /** Streams an upload to disk. The exact size and content type were fixed when the URL was signed. */
  async save(payload: LocalTokenPayload, contentType: string | undefined, source: Readable): Promise<void> {
    if (contentType?.split(';')[0].trim() !== payload.ct) {
      throw new BadRequestException({ message: 'The file type does not match', code: 'CONTENT_TYPE_MISMATCH' });
    }
    const limit = payload.size ?? 0;
    const target = this.pathFor(payload.key);
    const partial = `${target}.part`;
    await mkdir(dirname(target), { recursive: true });

    let received = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        received += chunk.length;
        if (received > limit) callback(new PayloadTooLargeException({ message: 'The file is larger than declared', code: 'UPLOAD_TOO_LARGE' }));
        else callback(null, chunk);
      },
    });

    try {
      await pipeline(source, counter, createWriteStream(partial));
      if (received !== limit) {
        throw new BadRequestException({ message: 'The file is smaller than declared', code: 'UPLOAD_SIZE_MISMATCH' });
      }
      await rename(partial, target);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }

  async open(payload: LocalTokenPayload): Promise<{ stream: Readable; sizeBytes: number }> {
    const info = await this.stat(payload.key);
    if (!info) throw new BadRequestException({ message: 'File not found', code: 'FILE_NOT_FOUND' });
    return { stream: createReadStream(this.pathFor(payload.key)), sizeBytes: info.sizeBytes };
  }
}
