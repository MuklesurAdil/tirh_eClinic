import { Global, Module } from '@nestjs/common';
import { env } from '../config/env';
import { LocalVideoProvider } from './local-video.provider';
import { MockVideoProvider } from './mock-video.provider';
import { VIDEO_PROVIDER } from './video-provider';

const driver = process.env.NODE_ENV === 'test' ? 'mock' : env.VIDEO_DRIVER;

@Global()
@Module({
  providers: [
    LocalVideoProvider,
    MockVideoProvider,
    {
      provide: VIDEO_PROVIDER,
      useExisting: driver === 'mock' ? MockVideoProvider : LocalVideoProvider,
    },
  ],
  exports: [VIDEO_PROVIDER, LocalVideoProvider, MockVideoProvider],
})
export class VideoModule {}
