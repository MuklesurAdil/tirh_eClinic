import { expect, test, type Page } from '@playwright/test';

const doctorEmail = 'anita.sen@tirh.local';
const doctorPassword = 'DoctorLive!234';
const patientMobile = '9810099901';
const patientPassword = 'Playwright!234';
let bookedOn = '';

test.describe.configure({ mode: 'serial' });

function istDay(offsetDays: number): string {
  const shifted = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(shifted);
}

async function chooseSelect(page: Page, label: string, option: string) {
  const select = page.getByLabel(label);
  const value = await select.locator('option', { hasText: option }).evaluate((element) => (element as HTMLOptionElement).value);
  await select.selectOption(value);
  await expect(select).toHaveValue(value);
}

async function signIn(page: Page, identifier: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(identifier);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function codeFromPage(page: Page): Promise<string> {
  const text = await page.getByText(/Development code:/).textContent();
  const code = text?.match(/\d{6}/)?.[0];
  expect(code).toBeTruthy();
  return code as string;
}

test('clinic onboarding replaces the temporary password and saves the profile', async ({ page }) => {
  await signIn(page, doctorEmail, 'DoctorTemp!234');
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.getByLabel('New password').fill(doctorPassword);
  await page.getByLabel('Confirm password').fill(doctorPassword);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: /Welcome, Dr Anita Sen/ })).toBeVisible();

  await page.getByRole('link', { name: 'Clinics' }).click();
  await page.getByRole('listitem').filter({ hasText: 'TIRH Kolkata' }).getByRole('link', { name: 'Open settings' }).click();
  await expect(page.getByLabel('Address')).toHaveValue(/Kolkata/);
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved.')).toBeVisible();

  await page.getByRole('link', { name: 'Account' }).click();
  await page.getByLabel('Registration number').fill('CCH/WB/100');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Registration number saved.')).toBeVisible();
});

test('a patient registers and signs in with a one-time code', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Mobile number').fill(patientMobile);
  await page.getByRole('button', { name: 'Send code' }).click();
  const code = await codeFromPage(page);
  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: 'Verify code' }).click();
  await page.getByLabel('Full name').fill('Play Patient');
  await page.getByLabel('Date of birth').fill('1990-04-12');
  await page.getByLabel('Password', { exact: true }).fill(patientPassword);
  await page.getByLabel('Confirm password').fill(patientPassword);
  await page.getByRole('checkbox', { name: /consent statement/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: /Welcome, Play Patient/ })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.goto('/login/otp');
  await page.getByLabel('Mobile number').fill(patientMobile);
  await page.getByRole('button', { name: 'Send code' }).click();
  const loginCode = await codeFromPage(page);
  await page.getByLabel('6-digit code').fill(loginCode);
  await page.getByRole('button', { name: 'Verify and sign in' }).click();
  await expect(page.getByRole('heading', { name: /Welcome, Play Patient/ })).toBeVisible();
});

test('the patient books a slot', async ({ page }) => {
  await signIn(page, patientMobile, patientPassword);
  await expect(page.getByRole('heading', { name: /Welcome, Play Patient/ })).toBeVisible();
  await page.getByRole('link', { name: 'Appointments' }).click();
  await chooseSelect(page, 'Clinic', 'TIRH Kolkata');
  const date = page.getByLabel('Date');
  for (let extra = 1; extra <= 6; extra += 1) {
    const day = istDay(extra);
    await date.fill(day);
    const slot = page.getByRole('button', { name: /am|pm/i }).first();
    const empty = page.getByText('No times on this day.');
    await expect(slot.or(empty)).toBeVisible();
    if (await slot.isVisible()) {
      bookedOn = day;
      await slot.click();
      break;
    }
  }
  expect(bookedOn).not.toBe('');
  await expect(page.getByText('Appointment booked.')).toBeVisible();
});

test('consult, prescription, and billing', async ({ browser }) => {
  const patientContext = await browser.newContext();
  const doctorContext = await browser.newContext();
  const patient = await patientContext.newPage();
  const doctor = await doctorContext.newPage();

  await signIn(patient, patientMobile, patientPassword);
  await patient.getByRole('link', { name: 'Appointments' }).click();
  await patient.getByRole('button', { name: 'Join video' }).click();
  await expect(patient.getByText('You are in the waiting room.')).toBeVisible();

  await signIn(doctor, doctorEmail, doctorPassword);
  await doctor.getByRole('link', { name: 'Consult' }).click();
  await expect(doctor.getByText('Play Patient')).toBeVisible();
  await doctor.getByRole('button', { name: 'Admit' }).click();
  await doctor.getByLabel('Write a message').fill('The pain is on the left');
  await doctor.getByRole('button', { name: 'Send' }).click();
  await expect(doctor.getByText('The pain is on the left')).toBeVisible();
  await expect(patient.getByText('The pain is on the left')).toBeVisible();
  await doctor.getByRole('link', { name: 'Open visit notes' }).click();
  await doctor.getByRole('textbox', { name: 'Medicine', exact: true }).fill('Arnica');
  await doctor.getByLabel('Dose').fill('4 pills');
  await doctor.getByRole('button', { name: 'Issue prescription' }).click();
  await expect(doctor.getByText('Prescription issued.')).toBeVisible();

  await doctor.getByRole('link', { name: 'Billing' }).click();
  await chooseSelect(doctor, 'Clinic', 'TIRH Kolkata');
  await doctor.getByLabel('Collection date').fill(bookedOn);
  await doctor.getByRole('button', { name: 'Create invoice' }).click();
  await doctor.getByLabel('Amount (rupees)').fill('500');
  await doctor.getByRole('button', { name: 'Record payment' }).click();
  await expect(doctor.getByText('Paid').first()).toBeVisible();

  await patientContext.close();
  await doctorContext.close();
});
