/**
 * File storage sits behind this interface. The S3-compatible driver is the
 * real one; the local driver writes to disk for development and tests.
 * Files move between the browser and storage on short-lived signed URLs, so
 * the API never proxies the bytes in production.
 */
export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export const UPLOAD_URL_TTL_SECONDS = 600;
export const DOWNLOAD_URL_TTL_SECONDS = 300;

export type SignedUpload = {
  url: string;
  method: 'PUT';
  /** Headers the client must send with the upload. */
  headers: Record<string, string>;
  expiresInSeconds: number;
};

export type SignedDownload = {
  url: string;
  expiresInSeconds: number;
};

export interface StorageProvider {
  createUploadUrl(input: { key: string; contentType: string; sizeBytes: number }): Promise<SignedUpload>;
  createDownloadUrl(input: { key: string; fileName: string; contentType: string }): Promise<SignedDownload>;
  /** Server-side write (for generated PDFs and similar). */
  putObject(input: { key: string; contentType: string; body: Buffer }): Promise<void>;
  /** Returns null when the object does not exist. */
  stat(key: string): Promise<{ sizeBytes: number } | null>;
  remove(key: string): Promise<void>;
}

/** A download header that keeps the original name and forces a save instead of inline display. */
export function attachmentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
