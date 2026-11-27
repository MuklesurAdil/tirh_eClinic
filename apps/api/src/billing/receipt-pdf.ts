import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export type ReceiptLine = {
  mode: string;
  amountPaise: number;
  reference: string | null;
  at: Date;
};

export type ReceiptInput = {
  clinicName: string;
  clinicAddress: string | null;
  invoiceId: string;
  issuedAt: Date;
  patientName: string;
  feePaise: number;
  payments: ReceiptLine[];
};

function rupees(paise: number): string {
  return `INR ${(paise / 100).toFixed(2)}`;
}

/** A receipt showing the consultation fee, each payment, and the balance still due. */
export async function buildReceiptPdf(input: ReceiptInput): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const green = rgb(0.1, 0.3, 0.23);
  const ink = rgb(0.1, 0.1, 0.1);
  const muted = rgb(0.35, 0.35, 0.35);
  const safe = (text: string) => text.replace(/[^\x20-\x7E]/g, ' ');
  let y = 800;

  page.drawText(safe(input.clinicName), { x: 48, y, size: 18, font: bold, color: green });
  y -= 18;
  if (input.clinicAddress) {
    page.drawText(safe(input.clinicAddress), { x: 48, y, size: 10, font: regular, color: muted });
    y -= 14;
  }
  page.drawText('The Institute of Real Homoeopathy', { x: 48, y, size: 10, font: regular, color: muted });
  y -= 28;
  page.drawText('Receipt', { x: 48, y, size: 14, font: bold, color: ink });
  y -= 18;
  page.drawText(`Invoice ${input.invoiceId}`, { x: 48, y, size: 10, font: regular, color: muted });
  y -= 14;
  page.drawText(input.issuedAt.toISOString().slice(0, 10), { x: 48, y, size: 10, font: regular, color: muted });
  y -= 22;
  page.drawText(`Patient: ${safe(input.patientName)}`, { x: 48, y, size: 12, font: regular, color: ink });
  y -= 22;
  page.drawText(`Consultation fee  ${rupees(input.feePaise)}`, { x: 48, y, size: 12, font: bold, color: ink });
  y -= 24;
  page.drawText('Payments', { x: 48, y, size: 12, font: bold, color: ink });
  y -= 16;
  for (const line of input.payments) {
    const ref = line.reference ? ` (${safe(line.reference)})` : '';
    page.drawText(`${line.mode}${ref}  ${rupees(line.amountPaise)}`, { x: 48, y, size: 11, font: regular, color: ink });
    y -= 16;
  }
  const paid = input.payments.reduce((sum, line) => sum + line.amountPaise, 0);
  const due = Math.max(0, input.feePaise - paid);
  y -= 8;
  page.drawText(`Paid  ${rupees(paid)}`, { x: 48, y, size: 12, font: bold, color: ink });
  y -= 16;
  page.drawText(`Due  ${rupees(due)}`, { x: 48, y, size: 12, font: bold, color: due === 0 ? green : ink });

  return Buffer.from(await doc.save());
}
