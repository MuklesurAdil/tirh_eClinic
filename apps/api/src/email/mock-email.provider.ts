import { Injectable } from '@nestjs/common';
import type { EmailMessage, EmailProvider } from './email-provider';

/** Keeps messages in memory. A real mailbox plugs in behind EmailProvider later. */
@Injectable()
export class MockEmailProvider implements EmailProvider {
  readonly messages: EmailMessage[] = [];

  async send(input: EmailMessage): Promise<void> {
    this.messages.push(input);
  }

  clear(): void {
    this.messages.length = 0;
  }
}
