'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox, FileUpload, OtpField, Switch } from '@/components/ui/controls';
import { PasswordField, PhoneField, SelectField, TextArea, TextField } from '@/components/ui/fields';
import { ConfirmDialog, DataTable, Drawer, RadioGroup, Stepper, Tabs } from '@/components/ui/kit';
import { Badge, Card, EmptyState, Notice, PageHeader } from '@/components/ui/surface';

export function DesignSystem() {
  const [open, setOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [otp, setOtp] = useState('');
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState('one');
  const [choice, setChoice] = useState('FEMALE');
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <PageHeader title="Design system" intro="Shared controls used across eClinic. This page is available in development only." />
      <Card>
        <h2 className="text-lg font-semibold">Buttons</h2>
        <div className="flex flex-wrap gap-2">
          <Button type="button">Save</Button>
          <Button type="button" variant="secondary">Create</Button>
          <Button type="button" variant="outline">Cancel</Button>
          <Button type="button" variant="ghost">Back</Button>
          <Button type="button" variant="danger">Delete</Button>
          <Button type="button" loading>Save</Button>
        </div>
      </Card>
      <Card>
        <h2 className="text-lg font-semibold">Fields</h2>
        <div className="grid gap-4">
          <TextField label="Full name" required hint="As it should appear on the record." />
          <TextField label="Email" error="Enter a valid email address." defaultValue="not-an-email" />
          <PasswordField label="Password" hint="Use at least 8 characters, with a letter and a number." />
          <PhoneField label="Mobile number" />
          <OtpField label="Verification code" value={otp} onChange={setOtp} />
          <SelectField label="Clinic"><option>TIRH Kolkata</option></SelectField>
          <TextArea label="Notes" />
          <Checkbox label="I have read and agree to the consent statement" />
          <Switch label="Dark mode sample" checked={on} onCheckedChange={setOn} />
          <FileUpload label="Attachment" onFile={(file) => toast.success(`${file.name} selected`)} />
        </div>
      </Card>
      <Card>
        <h2 className="text-lg font-semibold">Status</h2>
        <div className="flex flex-wrap gap-2">
          <Badge>Neutral</Badge>
          <Badge tone="success">Paid</Badge>
          <Badge tone="warning">Waiting</Badge>
          <Badge tone="danger">Cancelled</Badge>
          <Badge tone="info">Online</Badge>
        </div>
        <Notice>Saved.</Notice>
        <Notice tone="danger">That code is not correct. Check the SMS and try again.</Notice>
        <EmptyState title="No appointments yet" body="Book a time when you are ready." action={<Button type="button">Book appointment</Button>} />
        <Stepper steps={['Mobile number', 'Verification code', 'Your details']} current={1} />
        <Tabs label="Sample" value={tab} onChange={setTab} tabs={[{ id: 'one', label: 'Timeline' }, { id: 'two', label: 'Visits' }]} />
        <RadioGroup label="Gender" name="sample-gender" value={choice} onChange={setChoice} options={[{ value: 'FEMALE', label: 'Female' }, { value: 'MALE', label: 'Male' }]} />
        <DataTable
          rows={[{ id: '1', name: 'Meera Ghosh' }]}
          empty="No people yet"
          columns={[{ key: 'name', header: 'Name', cell: (row) => row.name, sortValue: (row) => row.name }]}
        />
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>Delete</Button>
        <Button type="button" variant="outline" onClick={() => setDrawer(true)}>Open drawer</Button>
        <Button type="button" variant="ghost" onClick={() => toast.success('Saved.')}>Show toast</Button>
      </Card>
      <ConfirmDialog open={open} title="Delete this appointment" body="Saturday, 10:00 am will be removed." confirmLabel="Delete" onClose={() => setOpen(false)} onConfirm={() => setOpen(false)} />
      <Drawer open={drawer} title="Filters" onClose={() => setDrawer(false)}>
        <TextField label="Search" />
      </Drawer>
    </main>
  );
}
