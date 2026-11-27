import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { ChargeInput, ChargeResult, PaymentProvider } from './payment-provider';

/** Captures every charge. Used until a payment gateway is chosen. */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly driver = 'mock';

  async charge(input: ChargeInput): Promise<ChargeResult> {
    if (input.amountPaise <= 0) throw new Error('Amount must be positive');
    return { providerRef: `mock_${randomUUID()}`, status: 'CAPTURED' };
  }
}
