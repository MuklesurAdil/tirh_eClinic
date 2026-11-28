import { Gender, Prisma } from '@prisma/client';
import {
  PATIENT_REGISTRATION_CONSENT,
  STARTER_CASE_FORM,
  STARTER_CASE_FORM_NAME,
  STARTER_MEDICINES,
} from '@eclinic/shared';
import { encryptString, hashPassword } from './common/crypto';
import { PrismaService } from './prisma/prisma.service';

const PASSWORDS = {
  superAdmin: 'Super@123',
  admin: 'Admin@123',
  doctor: 'DoctorTemp!234',
  staff: 'StaffTemp!234',
  patient: 'PatientPass!234',
};

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW !== 'true') {
    throw new Error('Refusing to seed production. Set SEED_ALLOW=true to override.');
  }
  const prisma = new PrismaService();
  await prisma.onModuleInit();

  const roles = Object.fromEntries(
    (await prisma.role.findMany()).map((role) => [role.name, role.id]),
  ) as Record<string, string>;
  const permission = await prisma.permission.findUniqueOrThrow({ where: { key: 'CAN_CREATE_STAFF' } });

  const superAdmin = await upsertManagedAccount(prisma, {
    roleId: roles.SUPER_ADMIN,
    name: 'Platform Super Admin',
    email: 'super.admin@gmail.com',
    previousEmails: ['superadmin@tirh.local'],
    mobile: '+919800000001',
    password: PASSWORDS.superAdmin,
    mustChangePassword: false,
  });
  const admin = await upsertManagedAccount(prisma, {
    roleId: roles.ADMIN,
    name: 'Platform Admin',
    email: 'admin@gmail.com',
    previousEmails: ['admin@tirh.local'],
    mobile: '+919800000002',
    password: PASSWORDS.admin,
    mustChangePassword: false,
    createdById: superAdmin.id,
  });
  const anita = await upsertUser(prisma, {
    roleId: roles.DOCTOR,
    name: 'Dr Anita Sen',
    email: 'anita.sen@tirh.local',
    mobile: '+919830000001',
    password: PASSWORDS.doctor,
    mustChangePassword: true,
    createdById: admin.id,
  });
  const rahul = await upsertUser(prisma, {
    roleId: roles.DOCTOR,
    name: 'Dr Rahul Das',
    email: 'rahul.das@tirh.local',
    mobile: '+919830000002',
    password: PASSWORDS.doctor,
    mustChangePassword: true,
    createdById: superAdmin.id,
  });
  await grantStaffPermission(prisma, anita.id, superAdmin.id, permission.id);
  await prisma.user.update({ where: { id: anita.id }, data: { registrationNumber: 'CCH/WB/12345' } });
  await prisma.user.update({ where: { id: rahul.id }, data: { registrationNumber: 'CCH/DL/67890' } });
  await seedMedicineCatalog(prisma);

  const realHomoeopathy = await prisma.clinicType.findUniqueOrThrow({ where: { name: 'Real Homoeopathy' } });
  const kolkata = await upsertClinic(prisma, 'TIRH Kolkata', anita.id, superAdmin.id, realHomoeopathy.id);
  const howrah = await upsertClinic(prisma, 'TIRH Howrah', anita.id, admin.id, realHomoeopathy.id);
  const delhi = await upsertClinic(prisma, 'TIRH Delhi', rahul.id, admin.id, realHomoeopathy.id);
  await seedClinicSetup(prisma, kolkata, '12 Park Street, Kolkata', 50000);
  await seedClinicSetup(prisma, howrah, '8 Station Road, Howrah', 40000);
  await seedClinicSetup(prisma, delhi, '21 Connaught Place, New Delhi', 60000);
  for (const clinic of [kolkata, howrah, delhi]) await seedStarterCaseForm(prisma, clinic);

  const riya = await upsertUser(prisma, {
    roleId: roles.STAFF,
    name: 'Riya Nandi',
    email: 'riya.nandi@tirh.local',
    mobile: '+919830000003',
    password: PASSWORDS.staff,
    mustChangePassword: true,
    createdById: anita.id,
  });
  await prisma.clinicMember.upsert({
    where: { userId: riya.id },
    update: { clinicId: kolkata.id },
    create: { userId: riya.id, clinicId: kolkata.id },
  });
  const billing = await prisma.permission.findUniqueOrThrow({ where: { key: 'BILLING' } });
  await grantStaffPermission(prisma, riya.id, anita.id, billing.id);

  await upsertPatient(prisma, roles.PATIENT, {
    name: 'Meera Ghosh',
    mobile: '+919810000001',
    email: 'meera.ghosh@example.com',
    dateOfBirth: new Date('1990-04-12'),
    gender: Gender.FEMALE,
    address: '12 Lake Road, Kolkata',
  });
  await upsertPatient(prisma, roles.PATIENT, {
    name: 'Imran Ali',
    mobile: '+919810000002',
    ageYears: 34,
    gender: Gender.MALE,
  });
  await upsertPatient(prisma, roles.PATIENT, {
    name: 'Kabita Roy',
    mobile: '+919810000003',
    dateOfBirth: new Date('1985-01-20'),
    gender: Gender.FEMALE,
    address: '8 Station Road, Howrah',
  });

  console.log('Seed complete. Local accounts are documented in the README.');
  await prisma.onModuleDestroy();
}

/** Keeps the seeded Super Admin and Admin sign-in in sync, including a renamed email. */
async function upsertManagedAccount(
  prisma: PrismaService,
  input: {
    roleId: string;
    name: string;
    email: string;
    previousEmails: string[];
    mobile: string;
    password: string;
    mustChangePassword: boolean;
    createdById?: string;
  },
) {
  const existing =
    (await prisma.user.findUnique({ where: { email: input.email } })) ??
    (await prisma.user.findFirst({ where: { email: { in: input.previousEmails } } })) ??
    (await prisma.user.findFirst({ where: { roleId: input.roleId, name: input.name } }));
  if (!existing) {
    return prisma.user.create({
      data: {
        roleId: input.roleId,
        name: input.name,
        email: input.email,
        mobile: input.mobile,
        passwordHash: await hashPassword(input.password),
        mustChangePassword: input.mustChangePassword,
        createdById: input.createdById,
      },
    });
  }
  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: {
      email: input.email,
      passwordHash: await hashPassword(input.password),
      mustChangePassword: input.mustChangePassword,
      failedLoginAttempts: 0,
      lockedUntil: null,
      isActive: true,
    },
  });
  await prisma.session.updateMany({
    where: { userId: existing.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return updated;
}

async function upsertUser(
  prisma: PrismaService,
  input: {
    roleId: string;
    name: string;
    email: string;
    mobile: string;
    password: string;
    mustChangePassword: boolean;
    createdById?: string;
  },
) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      roleId: input.roleId,
      name: input.name,
      email: input.email,
      mobile: input.mobile,
      passwordHash: await hashPassword(input.password),
      mustChangePassword: input.mustChangePassword,
      createdById: input.createdById,
    },
  });
}

async function grantStaffPermission(prisma: PrismaService, doctorId: string, grantedById: string, permissionId: string) {
  const existing = await prisma.userPermission.findFirst({
    where: { userId: doctorId, permissionId, revokedAt: null },
  });
  if (existing) return existing;
  return prisma.userPermission.create({ data: { userId: doctorId, permissionId, grantedById } });
}

async function upsertClinic(
  prisma: PrismaService,
  name: string,
  ownerId: string,
  createdById: string,
  clinicTypeId: string,
) {
  const existing = await prisma.clinic.findFirst({ where: { name, ownerId } });
  if (existing) return { ...existing, ownerId };
  return prisma.clinic.create({ data: { name, ownerId, createdById, clinicTypeId } });
}

/** Profile, fee, and a Monday to Saturday schedule. Skipped when the clinic already has availability. */
async function seedClinicSetup(
  prisma: PrismaService,
  clinic: { id: string; ownerId: string | null },
  address: string,
  feePaise: number,
) {
  const ownerId = clinic.ownerId;
  if (!ownerId) return;
  if (await prisma.doctorAvailability.findFirst({ where: { clinicId: clinic.id } })) return;
  await prisma.clinic.update({
    where: { id: clinic.id },
    data: {
      address,
      specialities: ['Homoeopathy', 'Chronic disease', 'Paediatrics'],
      timings: [1, 2, 3, 4, 5, 6].flatMap((weekday) => [
        { weekday, open: '10:00', close: '13:00' },
        { weekday, open: '17:00', close: '20:00' },
      ]),
      consultationFeePaise: feePaise,
    },
  });
  const windows = [1, 2, 3, 4, 5, 6].flatMap((weekday) => [
    { weekday, startMinute: 10 * 60, endMinute: 13 * 60 },
    { weekday, startMinute: 17 * 60, endMinute: 20 * 60 },
  ]);
  await prisma.doctorAvailability.createMany({
    data: windows.map((window) => ({ ...window, clinicId: clinic.id, doctorId: ownerId, slotMinutes: 15 })),
  });
}

async function seedMedicineCatalog(prisma: PrismaService) {
  for (const name of STARTER_MEDICINES) {
    await prisma.medicineCatalog.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  const types = await prisma.clinicType.findMany({
    where: { name: { in: ['Homoeopathy', 'Real Homoeopathy'] } },
  });
  for (const type of types) {
    for (const name of STARTER_MEDICINES) {
      await prisma.typeMedicine.upsert({
        where: { clinicTypeId_name_potency: { clinicTypeId: type.id, name, potency: '' } },
        update: {},
        create: { clinicTypeId: type.id, name, potency: '', isActive: true },
      });
    }
  }
}

/** Every clinic starts with the classical homoeopathy case-taking form, version 1. */
async function seedStarterCaseForm(prisma: PrismaService, clinic: { id: string; ownerId: string | null }) {
  const ownerId = clinic.ownerId;
  if (!ownerId) return;
  const existing = await prisma.caseFormTemplate.findFirst({
    where: { clinicId: clinic.id, name: STARTER_CASE_FORM_NAME },
  });
  if (existing) return;
  const template = await prisma.caseFormTemplate.create({
    data: {
      clinicId: clinic.id,
      name: STARTER_CASE_FORM_NAME,
      description: 'Presenting complaints, mental and physical generals, history, and assessment.',
      createdById: ownerId,
    },
  });
  await prisma.caseFormTemplateVersion.create({
    data: {
      templateId: template.id,
      version: 1,
      schema: STARTER_CASE_FORM as unknown as Prisma.InputJsonValue,
      createdById: ownerId,
    },
  });
}

async function upsertPatient(
  prisma: PrismaService,
  roleId: string,
  input: {
    name: string;
    mobile: string;
    email?: string;
    dateOfBirth?: Date;
    ageYears?: number;
    gender: Gender;
    address?: string;
  },
) {
  const existing = await prisma.user.findUnique({ where: { mobile: input.mobile } });
  if (existing) return existing;
  const user = await prisma.user.create({
    data: {
      roleId,
      name: input.name,
      email: input.email,
      mobile: input.mobile,
      passwordHash: await hashPassword(PASSWORDS.patient),
      dateOfBirth: input.dateOfBirth,
      ageYears: input.ageYears ?? null,
      gender: input.gender,
      addressEncrypted: input.address ? encryptString(input.address) : null,
      mustChangePassword: false,
    },
  });
  await prisma.consent.create({
    data: {
      userId: user.id,
      purpose: PATIENT_REGISTRATION_CONSENT.purpose,
      version: PATIENT_REGISTRATION_CONSENT.version,
      statement: PATIENT_REGISTRATION_CONSENT.statement,
      accepted: true,
    },
  });
  return user;
}

void main();
