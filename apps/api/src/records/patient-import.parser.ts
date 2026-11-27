import { isValidIsoDate, normalizeIndianMobile, todayInIst } from '@eclinic/shared';

const HEADER_ALIASES: Record<string, string> = {
  name: 'name',
  'patient name': 'name',
  'full name': 'name',
  mobile: 'mobile',
  'mobile number': 'mobile',
  phone: 'mobile',
  'phone number': 'mobile',
  dob: 'dateOfBirth',
  'date of birth': 'dateOfBirth',
  dateofbirth: 'dateOfBirth',
  'birth date': 'dateOfBirth',
  age: 'age',
  'age years': 'age',
  ageyears: 'age',
  gender: 'gender',
  sex: 'gender',
  email: 'email',
  'email address': 'email',
  address: 'address',
};

const GENDERS: Record<string, 'MALE' | 'FEMALE' | 'OTHER'> = {
  m: 'MALE',
  male: 'MALE',
  f: 'FEMALE',
  female: 'FEMALE',
  o: 'OTHER',
  other: 'OTHER',
};

export type ParsedImportRow = {
  rowNumber: number;
  name: string;
  mobile: string;
  dateOfBirth: string | null;
  ageYears: number | null;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null;
  email: string | null;
  address: string | null;
  errors: string[];
};

export type ParsedSheet = {
  fileErrors: string[];
  rows: ParsedImportRow[];
};

function headerKey(value: unknown): string {
  return cellText(value).toLowerCase().replace(/\s+/g, ' ');
}

function cellText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return '';
  if (typeof value === 'object') {
    const record = value as { text?: unknown; result?: unknown };
    if (typeof record.text === 'string') return record.text.trim();
    if (record.result != null) return cellText(record.result);
  }
  return '';
}

function excelSerialToIso(serial: number): string | null {
  if (!Number.isFinite(serial)) return null;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000);
  const iso = date.toISOString().slice(0, 10);
  return isValidIsoDate(iso) ? iso : null;
}

function parseDate(value: unknown): string | null | 'invalid' {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const utcMidnight = value.getUTCHours() === 0 && value.getUTCMinutes() === 0 && value.getUTCSeconds() === 0;
    const year = utcMidnight ? value.getUTCFullYear() : value.getFullYear();
    const month = (utcMidnight ? value.getUTCMonth() : value.getMonth()) + 1;
    const day = utcMidnight ? value.getUTCDate() : value.getDate();
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isValidIsoDate(iso) ? iso : 'invalid';
  }
  if (typeof value === 'number') {
    const iso = excelSerialToIso(value);
    return iso ?? 'invalid';
  }
  const text = cellText(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return isValidIsoDate(text) ? text : 'invalid';
  const parts = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!parts) return 'invalid';
  const iso = `${parts[3]}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
  return isValidIsoDate(iso) ? iso : 'invalid';
}

/** Turns the first worksheet into accepted and rejected rows. Blank rows are skipped. */
export function parsePatientSheet(matrix: Array<{ rowNumber: number; values: unknown[] }>, maxRows: number): ParsedSheet {
  const header = matrix[0]?.values ?? [];
  const columns = new Map<string, number>();
  header.forEach((cell, index) => {
    const key = HEADER_ALIASES[headerKey(cell)];
    if (key && !columns.has(key)) columns.set(key, index);
  });
  if (!columns.has('name') || !columns.has('mobile')) {
    return { fileErrors: ['MISSING_COLUMNS'], rows: [] };
  }

  const data = matrix.slice(1).filter((row) => row.values.some((cell) => cellText(cell) !== '' || cell instanceof Date || typeof cell === 'number'));
  if (data.length === 0) return { fileErrors: ['IMPORT_EMPTY'], rows: [] };
  if (data.length > maxRows) return { fileErrors: ['TOO_MANY_ROWS'], rows: [] };

  const seen = new Set<string>();
  const today = todayInIst();
  const rows: ParsedImportRow[] = data.map((row) => {
    const read = (key: string) => {
      const at = columns.get(key);
      return at == null ? undefined : row.values[at];
    };
    const errors: string[] = [];
    const name = cellText(read('name'));
    if (name.length < 2 || name.length > 120) errors.push('MISSING_NAME');

    const mobileRaw = cellText(read('mobile'));
    const mobile = normalizeIndianMobile(mobileRaw);
    if (!mobile) errors.push('INVALID_MOBILE');
    else if (seen.has(mobile)) errors.push('DUPLICATE_IN_FILE');
    else seen.add(mobile);

    const date = parseDate(read('dateOfBirth'));
    const ageText = cellText(read('age'));
    let ageYears: number | null = null;
    if (ageText) {
      if (!/^\d{1,3}$/.test(ageText) || Number(ageText) > 120) errors.push('INVALID_AGE');
      else ageYears = Number(ageText);
    }
    if (date === 'invalid') errors.push('INVALID_DATE');
    else if (date && date > today) errors.push('INVALID_DATE');
    if (date && date !== 'invalid' && ageYears != null) errors.push('DATE_OR_AGE');

    const genderText = cellText(read('gender')).toLowerCase();
    const gender = genderText ? GENDERS[genderText] ?? null : null;
    if (genderText && !gender) errors.push('INVALID_GENDER');

    const email = cellText(read('email'));
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('INVALID_EMAIL');
    if (email.length > 160) errors.push('INVALID_EMAIL');

    const address = cellText(read('address'));
    if (address.length > 300) errors.push('ADDRESS_TOO_LONG');

    return {
      rowNumber: row.rowNumber,
      name,
      mobile: mobile ?? '',
      dateOfBirth: date && date !== 'invalid' ? date : null,
      ageYears: date && date !== 'invalid' ? null : ageYears,
      gender,
      email: email || null,
      address: address || null,
      errors,
    };
  });

  return { fileErrors: [], rows };
}

/** A small CSV reader for clinics that save the spreadsheet as comma-separated text. */
export function parseCsv(text: string): Array<{ rowNumber: number; values: string[] }> {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows
    .filter((item) => item.some((value) => value.length > 0))
    .map((values, index) => ({ rowNumber: index + 1, values }));
}
