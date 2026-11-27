import { existsSync } from 'fs';
import { resolve } from 'path';
import { config } from 'dotenv';
import { z } from 'zod';

for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
  if (existsSync(candidate)) config({ path: candidate });
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(16),
  OTP_PEPPER: z.string().min(16),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  OTP_DEBUG: z
    .string()
    .optional()
    .transform((value) => value === 'true'),
  OTP_TTL_SECONDS: z.coerce.number().default(300),
  IDLE_TIMEOUT_MS: z.coerce.number().default(15 * 60 * 1000),
  /** `local` writes to disk and is for development and tests. `s3` uses any S3-compatible service. */
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('.storage'),
  /** Public base URL of this API. Local signed URLs point here. */
  API_PUBLIC_URL: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((value) => value !== 'false'),
  /** `local` is browser WebRTC with signalling through this API. `mock` is for tests. */
  VIDEO_DRIVER: z.enum(['local', 'mock']).default('local'),
  /** Public web origin used in SMS links (prescription download, etc.). Defaults to the first CORS origin. */
  WEB_PUBLIC_URL: z.string().optional(),
});

export const env = schema.parse(process.env);

export function webPublicUrl(): string {
  return (env.WEB_PUBLIC_URL || env.CORS_ORIGIN.split(',')[0] || 'http://localhost:3000').replace(/\/$/, '');
}

if (env.STORAGE_DRIVER === 's3' && !(env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY)) {
  throw new Error('STORAGE_DRIVER=s3 needs S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY');
}

if (env.NODE_ENV === 'production') {
  if (env.STORAGE_DRIVER === 'local') throw new Error('Set STORAGE_DRIVER=s3 in production');
  if (env.OTP_DEBUG) throw new Error('OTP_DEBUG cannot be enabled in production');
  if (env.JWT_ACCESS_SECRET.includes('dev-only') || env.OTP_PEPPER.includes('dev-only')) {
    throw new Error('Replace development secrets before production');
  }
  if (env.ENCRYPTION_KEY.toLowerCase().startsWith('0123456789abcdef')) {
    throw new Error('Replace ENCRYPTION_KEY before production');
  }
}

export function otpTtlSeconds(): number {
  const value = Number(process.env.OTP_TTL_SECONDS ?? env.OTP_TTL_SECONDS);
  return Number.isFinite(value) && value > 0 ? value : 300;
}

export function idleTimeoutMs(): number {
  const value = Number(process.env.IDLE_TIMEOUT_MS ?? env.IDLE_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0 ? value : 15 * 60 * 1000;
}
