/** Spreadsheet import of people the clinic already knows. This does not create a login. */
export const MAX_PATIENT_IMPORT_ROWS = 500;
export const MAX_PATIENT_IMPORT_BYTES = 2 * 1024 * 1024;

export const PATIENT_IMPORT_COLUMNS = ['name', 'mobile', 'dateOfBirth', 'age', 'gender', 'email', 'address'] as const;
