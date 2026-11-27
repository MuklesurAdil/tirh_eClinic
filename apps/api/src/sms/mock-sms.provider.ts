import { Injectable } from '@nestjs/common';
import type { SmsMessage, SmsProvider } from './sms-provider';

@Injectable()
export class MockSmsProvider implements SmsProvider {
  readonly messages: SmsMessage[] = [];

  async send(input: SmsMessage): Promise<void> {
    this.messages.push(input);
  }

  lastCodeFor(mobile: string): string | undefined {
    const message = [...this.messages].reverse().find((item) => item.to === mobile && /\b\d{6}\b/.test(item.message));
    return message?.message.match(/\b(\d{6})\b/)?.[1];
  }

  clear(): void {
    this.messages.length = 0;
  }
}
