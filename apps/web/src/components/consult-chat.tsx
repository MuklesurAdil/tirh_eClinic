'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Notice, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/controls';
import { TextArea } from '@/components/ui/fields';
import { cardClass } from '@/components/ui/surface';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES } from '@/lib/records';
import { reportFormError } from '@/lib/toast';

type Upload = { url: string; method: 'PUT'; headers: Record<string, string> };
type ChatFile = { id: string; fileName: string; contentType: string; sizeBytes: number };
type ChatMessage = { id: string; senderId: string; senderName: string; body: string; createdAt: string; attachment: ChatFile | null };

export function ConsultChat({ consultationId, live, canWrite }: { consultationId: string; live: boolean; canWrite: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileKey, setFileKey] = useState(0);

  const load = useCallback(async () => {
    try {
      setMessages(await api<ChatMessage[]>(`/consultations/${consultationId}/messages`));
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }, [consultationId]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [load]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    setError('');
    try {
      const created = await api<ChatMessage>(`/consultations/${consultationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: text }),
      });
      setBody('');
      setMessages((current) => (current.some((row) => row.id === created.id) ? current : [...current, created]));
    } catch (caught) {
      reportFormError(setError, caught);
    } finally {
      setBusy(false);
    }
  }

  async function share(file: File) {
    setError('');
    if (file.size > MAX_UPLOAD_BYTES) return setError(t('records.files.tooBig'));
    if (!(ALLOWED_UPLOAD_TYPES as readonly string[]).includes(file.type)) return setError(t('records.files.badType'));
    setBusy(true);
    try {
      const created = await api<{ attachment: { id: string }; upload: Upload }>(`/consultations/${consultationId}/files`, {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, contentType: file.type, sizeBytes: file.size }),
      });
      const put = await fetch(created.upload.url, { method: 'PUT', headers: created.upload.headers, body: file });
      if (!put.ok) throw new Error('upload failed');
      const message = await api<ChatMessage>(`/consultations/${consultationId}/files/${created.attachment.id}/complete`, { method: 'POST' });
      setMessages((current) => (current.some((row) => row.id === message.id) ? current : [...current, message]));
      setFileKey((current) => current + 1);
    } catch (caught) {
      reportFormError(
        setError,
        caught instanceof Error && !('code' in caught) ? t('records.files.sendFailed') : caught,
      );
    } finally {
      setBusy(false);
    }
  }

  async function download(attachmentId: string) {
    setError('');
    try {
      const signed = await api<{ url: string }>(`/attachments/${attachmentId}/download`);
      window.location.assign(signed.url);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  return (
    <section className={cn(cardClass, 'space-y-3')}>
      <h2 className="text-lg font-semibold">{t('consult.chatTitle')}</h2>
      <p className="text-sm text-muted">{live ? t('consult.chatHint') : t('consult.chatClosed')}</p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {messages.length === 0 ? <p className="text-sm text-muted">{t('consult.chatEmpty')}</p> : null}
      <ul aria-live="polite" className="max-h-80 space-y-3 overflow-y-auto">
        {messages.map((message) => (
          <li key={message.id} className="rounded-lg bg-canvas px-3 py-2">
            <p className="text-sm font-medium">{message.senderName}</p>
            {message.body ? <p>{message.body}</p> : null}
            {message.attachment ? (
              <Button type="button" variant="secondary" onClick={() => download(message.attachment!.id)}>
                {t('consult.chatDownload', { name: message.attachment.fileName })}
              </Button>
            ) : null}
            <p className="text-xs text-muted">{formatDateTime(message.createdAt)}</p>
          </li>
        ))}
      </ul>
      {canWrite ? (
        <form className="space-y-3" onSubmit={send}>
          <TextArea label={t('consult.chatPlaceholder')} rows={3} value={body} maxLength={2000} onChange={(event) => setBody(event.target.value)} />
          <div className="flex flex-wrap items-end gap-3">
            <PrimaryButton type="submit" disabled={busy || !body.trim()}>{t('consult.chatSend')}</PrimaryButton>
            <div className="min-w-48 flex-1">
              <FileUpload
                key={fileKey}
                label={t('consult.chatFile')}
                accept="application/pdf,image/jpeg,image/png,image/webp"
                maxBytes={MAX_UPLOAD_BYTES}
                onFile={(chosen) => {
                  void share(chosen);
                }}
              />
            </div>
          </div>
        </form>
      ) : null}
    </section>
  );
}
