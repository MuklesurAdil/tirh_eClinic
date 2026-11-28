import { PERMISSIONS, decideAccountCreation, normalizeIndianMobile } from '@eclinic/shared';

describe('account creation policy', () => {
  it('lets a super admin create admins and doctors, and nobody create a super admin or patient', () => {
    expect(decideAccountCreation('SUPER_ADMIN', 'ADMIN', []).allowed).toBe(true);
    expect(decideAccountCreation('SUPER_ADMIN', 'DOCTOR', []).allowed).toBe(true);
    expect(decideAccountCreation('SUPER_ADMIN', 'SUPER_ADMIN', []).allowed).toBe(false);
    expect(decideAccountCreation('ADMIN', 'PATIENT', []).allowed).toBe(false);
  });

  it('lets an admin create doctors but not admins', () => {
    expect(decideAccountCreation('ADMIN', 'DOCTOR', []).allowed).toBe(true);
    expect(decideAccountCreation('ADMIN', 'ADMIN', []).allowed).toBe(false);
  });

  it('lets a doctor create staff only with the grant', () => {
    expect(decideAccountCreation('DOCTOR', 'STAFF', []).allowed).toBe(false);
    expect(decideAccountCreation('DOCTOR', 'STAFF', [PERMISSIONS.CAN_CREATE_STAFF]).allowed).toBe(true);
    expect(decideAccountCreation('DOCTOR', 'DOCTOR', [PERMISSIONS.CAN_CREATE_STAFF]).allowed).toBe(false);
    expect(decideAccountCreation('STAFF', 'STAFF', [PERMISSIONS.CAN_CREATE_STAFF]).allowed).toBe(false);
    expect(decideAccountCreation('STAFF', 'DOCTOR', [], { isClinicManager: true }).allowed).toBe(true);
    expect(decideAccountCreation('STAFF', 'STAFF', [], { isClinicManager: true }).allowed).toBe(true);
    expect(decideAccountCreation('STAFF', 'DOCTOR', []).allowed).toBe(false);
  });
});

describe('Indian mobile numbers', () => {
  it('normalises local and country-code forms', () => {
    expect(normalizeIndianMobile('9830012345')).toBe('+919830012345');
    expect(normalizeIndianMobile('+91 98300 12345')).toBe('+919830012345');
    expect(normalizeIndianMobile('09830012345')).toBe('+919830012345');
    expect(normalizeIndianMobile('12345')).toBeNull();
    expect(normalizeIndianMobile('5830012345')).toBeNull();
  });
});
