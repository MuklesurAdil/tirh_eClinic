import ExcelJS from 'exceljs';
import { MEDICINE_IMPORT_COLUMNS, MAX_MEDICINE_IMPORT_ROWS } from '@eclinic/shared';

export type ParsedMedicineRow = {
  rowNumber: number;
  name: string;
  potency: string;
  dosage: string | null;
  notes: string | null;
  errors: string[];
};

export async function parseMedicineWorkbook(buffer: Buffer): Promise<{
  fileErrors: string[];
  rows: ParsedMedicineRow[];
}> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return { fileErrors: ['IMPORT_EMPTY'], rows: [] };

  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    matrix.push(
      (row.values as Array<string | number | null | undefined>).slice(1).map((cell) => String(cell ?? '').trim()),
    );
  });
  if (matrix.length < 2) return { fileErrors: ['IMPORT_EMPTY'], rows: [] };

  const header = matrix[0].map((cell) => cell.toLowerCase());
  const missing = MEDICINE_IMPORT_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) return { fileErrors: ['IMPORT_BAD_HEADER'], rows: [] };

  const index = Object.fromEntries(MEDICINE_IMPORT_COLUMNS.map((column) => [column, header.indexOf(column)])) as Record<
    (typeof MEDICINE_IMPORT_COLUMNS)[number],
    number
  >;

  const rows: ParsedMedicineRow[] = [];
  for (let i = 1; i < matrix.length && rows.length < MAX_MEDICINE_IMPORT_ROWS; i += 1) {
    const line = matrix[i];
    const name = (line[index.name] ?? '').trim();
    const potency = (line[index.potency] ?? '').trim();
    const dosage = blank((line[index.dosage] ?? '').trim());
    const notes = blank((line[index.notes] ?? '').trim());
    const errors: string[] = [];
    if (!name) errors.push('NAME_REQUIRED');
    if (name.length > 120) errors.push('NAME_TOO_LONG');
    if (potency.length > 40) errors.push('POTENCY_TOO_LONG');
    rows.push({ rowNumber: i + 1, name, potency, dosage, notes, errors });
  }
  return { fileErrors: [], rows };
}

export async function medicineTemplateBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Medicines');
  sheet.addRow([...MEDICINE_IMPORT_COLUMNS]);
  sheet.getRow(1).font = { bold: true };
  sheet.addRow(['Arnica montana', '30C', '3 pills', '']);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function blank(value: string): string | null {
  return value ? value : null;
}
