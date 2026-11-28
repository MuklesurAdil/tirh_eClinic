import { buildPrescriptionPdf } from './prescription-pdf';

const clinic = {
  name: 'TIRH Howrah',
  address: '12 Station Road',
  specialities: ['Homoeopathy'],
  email: 'howrah@tirh.test',
  phone: '+919830011001',
};

const rx = {
  id: 'rx_test_1',
  issuedAt: new Date('2026-01-15T10:00:00.000Z'),
  doctorName: 'Anita Sen',
  doctorRegistrationNumber: 'WB-HOMO-123',
  patientName: 'Test Patient',
  patientAge: 'Age 30',
  patientGender: 'FEMALE',
  notes: 'Rest well',
  headerText: 'Institute letterhead',
  footerText: 'Follow up in 7 days',
  items: [
    {
      medicineName: 'Arnica montana',
      potency: '30C',
      dosage: '3 pills',
      frequency: 'Twice daily',
      duration: '5 days',
      instructions: 'After food',
    },
  ],
};

describe('buildPrescriptionPdf', () => {
  it.each(['CLASSIC', 'COMPACT', 'LETTERHEAD'] as const)('renders %s format', async (format) => {
    const pdf = await buildPrescriptionPdf(clinic, { ...rx, format });
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.length).toBeGreaterThan(500);
  });
});
