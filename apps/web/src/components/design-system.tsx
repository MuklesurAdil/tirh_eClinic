'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, FileUpload, OtpField, RadioGroup, Switch } from '@/components/ui/controls';
import {
  DateField,
  FormFooter,
  PasswordField,
  PhoneField,
  SelectField,
  TextArea,
  TextField,
} from '@/components/ui/fields';
import { ConfirmDialog, DataTable, Drawer, Stepper, Tabs } from '@/components/ui/kit';
import { PageShell, type PageTone } from '@/components/ui/page-shell';
import { Badge, Card, EmptyState, Notice, PageHeader } from '@/components/ui/surface';
import { toastError, toastInfo, toastSuccess } from '@/lib/toast';

const TONES: { id: PageTone; label: string }[] = [
  { id: 'public', label: 'Public / error' },
  { id: 'patient', label: 'Patient' },
  { id: 'doctor', label: 'Doctor' },
  { id: 'staff', label: 'Staff' },
  { id: 'admin', label: 'Admin' },
];

export function DesignSystem() {
  const [tone, setTone] = useState<PageTone>('public');
  const [open, setOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [otp, setOtp] = useState('');
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState('one');
  const [choice, setChoice] = useState('FEMALE');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  return (
    <PageShell tone={tone} withHeaderStrip>
      <main id="main" tabIndex={-1} className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <PageHeader
          title="Design system"
          intro="Shared fields, buttons, and role backgrounds. Development only."
          action={
            <SelectField label="Background" value={tone} onChange={(event) => setTone(event.target.value as PageTone)}>
              {TONES.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </SelectField>
          }
        />

        <Card>
          <h2 className="text-lg font-semibold">Buttons</h2>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="button" size="sm">Small</Button>
            <Button type="button" size="md">Medium</Button>
            <Button type="button" size="lg">Large</Button>
            <Button type="button" variant="secondary">Secondary</Button>
            <Button type="button" variant="outline">Outline</Button>
            <Button type="button" variant="ghost">Ghost</Button>
            <Button type="button" variant="danger">Danger</Button>
            <Button type="button" loading>Loading</Button>
          </div>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Fields — default</h2>
          <div className="grid gap-5 md:grid-cols-2">
            <TextField label="Full name" required hint="As it should appear on the record." />
            <TextField label="Email" optional defaultValue="" />
            <PhoneField label="Mobile number" value={phone} onChange={(event) => setPhone(event.target.value)} required />
            <DateField label="Date of birth" />
            <PasswordField label="Password" value={password} onChange={(event) => setPassword(event.target.value)} showStrength required />
            <SelectField label="Clinic" required>
              <option>TIRH Kolkata</option>
              <option>TIRH Howrah</option>
            </SelectField>
            <div className="md:col-span-2">
              <OtpField label="Verification code" value={otp} onChange={setOtp} onResend={() => toastSuccess('Code sent.')} />
            </div>
            <div className="md:col-span-2">
              <TextArea label="Notes" optional />
            </div>
            <Checkbox label="I have read and agree to the consent statement" />
            <Switch label="Sample switch" checked={on} onCheckedChange={setOn} />
            <div className="md:col-span-2">
              <FileUpload label="Attachment" onFile={(file) => toastSuccess(`${file.name} selected`)} />
            </div>
            <RadioGroup
              label="Gender"
              name="sample-gender"
              value={choice}
              onChange={setChoice}
              options={[
                { value: 'FEMALE', label: 'Female' },
                { value: 'MALE', label: 'Male' },
              ]}
            />
          </div>
          <FormFooter onCancel={() => toastInfo('Cancelled.')} saveLabel="Save" />
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Fields — error / disabled / read-only</h2>
          <div className="grid gap-5 md:grid-cols-2">
            <TextField label="Email" error="Enter a valid email address." defaultValue="not-an-email" />
            <PhoneField label="Mobile number" error="Enter a valid 10-digit mobile number." value="12" onChange={() => undefined} />
            <TextField label="Locked" value="Cannot edit" disabled />
            <TextField label="Read only" value="Selectable text" readOnly />
          </div>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Feedback</h2>
          <div className="space-y-3">
            <Notice>Form-level info sits in an alert.</Notice>
            <Notice tone="danger">Form-level errors also show as a toast popup.</Notice>
            <Notice tone="success">Saved.</Notice>
            <div className="flex flex-wrap gap-2">
              <Badge>Neutral</Badge>
              <Badge tone="success">Paid</Badge>
              <Badge tone="warning">Waiting</Badge>
              <Badge tone="danger">Cancelled</Badge>
              <Badge tone="info">Online</Badge>
            </div>
            <EmptyState title="No appointments yet" body="Book a time when you are ready." action={<Button type="button">Book appointment</Button>} />
            <Stepper steps={['Mobile number', 'Verification code', 'Your details']} current={1} />
            <Tabs label="Sample" value={tab} onChange={setTab} tabs={[{ id: 'one', label: 'Timeline' }, { id: 'two', label: 'Visits' }]} />
            <DataTable
              rows={[{ id: '1', name: 'Meera Ghosh' }]}
              empty="No people yet"
              columns={[{ key: 'name', header: 'Name', cell: (row) => row.name, sortValue: (row) => row.name }]}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(true)}>Confirm dialog</Button>
              <Button type="button" variant="outline" onClick={() => setDrawer(true)}>Open drawer</Button>
              <Button type="button" variant="ghost" onClick={() => toastSuccess('Saved.')}>Success toast</Button>
              <Button type="button" variant="ghost" onClick={() => toastError('Enter a valid 10-digit mobile number.')}>Error toast</Button>
            </div>
          </div>
        </Card>

        <ConfirmDialog open={open} title="Delete this appointment" body="Saturday, 10:00 am will be removed." confirmLabel="Delete" onClose={() => setOpen(false)} onConfirm={() => setOpen(false)} />
        <Drawer open={drawer} title="Filters" onClose={() => setDrawer(false)}>
          <TextField label="Search" />
        </Drawer>
      </main>
    </PageShell>
  );
}
