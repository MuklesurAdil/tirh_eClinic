import { Global, Module } from '@nestjs/common';
import { EMAIL_PROVIDER } from './email-provider';
import { MockEmailProvider } from './mock-email.provider';

@Global()
@Module({
  providers: [MockEmailProvider, { provide: EMAIL_PROVIDER, useExisting: MockEmailProvider }],
  exports: [EMAIL_PROVIDER, MockEmailProvider],
})
export class EmailModule {}
