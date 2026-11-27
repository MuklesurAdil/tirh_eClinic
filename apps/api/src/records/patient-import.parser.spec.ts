import { MAX_PATIENT_IMPORT_ROWS } from '@eclinic/shared';
import { parseCsv, parsePatientSheet } from './patient-import.parser';

const header = ['name', 'mobile', 'dateOfBirth', 'age', 'gender', 'email', 'address'];

function sheet(rows: unknown[][]) {
  return parsePatientSheet(
    rows.map((values, index) => ({ rowNumber: index + 1, values })),
    MAX_PATIENT_IMPORT_ROWS,
  );
}

describe('patient import parser', () => {
  it('accepts a valid row and rejects bad mobiles, both age and date, and repeats', () => {
    const parsed = sheet([
      header,
      ['Meera Ghosh', '9810000001', '1990-04-12', '', 'female', 'meera@example.com', '12 Lake Road'],
      ['No Number', '12345', '', '30', 'male', '', ''],
      ['Both', '9810000002', '12/04/1991', '34', 'other', '', ''],
      ['Meera Again', '+91 98100 00001', '', '', '', '', ''],
    ]);
    expect(parsed.fileErrors).toEqual([]);
    expect(parsed.rows[0]).toMatchObject({ errors: [], mobile: '+919810000001', gender: 'FEMALE', dateOfBirth: '1990-04-12' });
    expect(parsed.rows[1].errors).toContain('INVALID_MOBILE');
    expect(parsed.rows[2].errors).toEqual(expect.arrayContaining(['DATE_OR_AGE']));
    expect(parsed.rows[2].dateOfBirth).toBe('1991-04-12');
    expect(parsed.rows[3].errors).toContain('DUPLICATE_IN_FILE');
  });

  it('rejects a sheet that has no name or mobile column', () => {
    expect(sheet([['notes'], ['hello']]).fileErrors).toEqual(['MISSING_COLUMNS']);
  });

  it('reads a quoted csv', () => {
    const rows = parseCsv('name,mobile,address\n"Ghosh, Meera",9810000009,"12, Lake Road"\n');
    expect(rows[1]).toEqual({ rowNumber: 2, values: ['Ghosh, Meera', '9810000009', '12, Lake Road'] });
  });
});
