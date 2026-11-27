import { Module } from '@nestjs/common';
import { env } from '../config/env';
import { LocalStorageController } from './local-storage.controller';
import { LocalStorageProvider } from './local-storage.provider';
import { S3StorageProvider } from './s3-storage.provider';
import { STORAGE_PROVIDER } from './storage-provider';

@Module({
  controllers: [LocalStorageController],
  providers: [
    LocalStorageProvider,
    {
      provide: STORAGE_PROVIDER,
      useFactory: (local: LocalStorageProvider) => (env.STORAGE_DRIVER === 's3' ? new S3StorageProvider() : local),
      inject: [LocalStorageProvider],
    },
  ],
  exports: [STORAGE_PROVIDER, LocalStorageProvider],
})
export class StorageModule {}
