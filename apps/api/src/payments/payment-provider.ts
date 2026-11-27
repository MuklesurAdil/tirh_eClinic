/** Online payments sit behind this interface. The mock captures immediately. A gateway plugs in later. */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export type ChargeInput = {
  invoiceId: string;
  amountPaise: number;
  patientId: string;
};

export type ChargeResult = {
  providerRef: string;
  status: 'CAPTURED';
};

export interface PaymentProvider {
  readonly driver: string;
  charge(input: ChargeInput): Promise<ChargeResult>;
}
