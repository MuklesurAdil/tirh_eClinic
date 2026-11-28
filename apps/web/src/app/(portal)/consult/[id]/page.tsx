'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ConsultChat } from '@/components/consult-chat';
import { Notice, PageTitle, PrimaryButton } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { cardClass } from '@/components/ui/surface';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/datetime';
import { t } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { reportFormError } from '@/lib/toast';
import { startLocalCall } from '@/lib/webrtc';

type VideoJoin = {
  roomId: string;
  driver: 'mock' | 'local';
  token: string;
  iceServers: RTCIceServer[];
};

type Consultation = {
  id: string;
  status: 'WAITING' | 'IN_PROGRESS' | 'ENDED' | 'CANCELLED';
  clinicName: string;
  patientName: string;
  recordName: string | null;
  doctorName: string;
  visitId: string | null;
  appointmentStartsAt: string;
  video: VideoJoin | null;
};

export default function ConsultRoomPage() {
  const { user } = useSession();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [consult, setConsult] = useState<Consultation | null>(null);
  const [state, setState] = useState('');
  const [error, setError] = useState('');
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!user || (user.role !== 'DOCTOR' && user.role !== 'PATIENT' && user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN')) return;
    let active = true;
    const tick = async () => {
      try {
        const loaded = await api<Consultation>(`/consultations/${id}`);
        if (!active) return;
        setConsult(loaded);
      } catch (caught) {
        if (active) reportFormError(setError, caught);
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id, user]);

  useEffect(() => {
    if (!consult || !user || !consult.video || consult.status !== 'IN_PROGRESS') return;
    if (user.role !== 'DOCTOR' && user.role !== 'PATIENT') return;
    if (consult.video.driver === 'mock') {
      setState(t('consult.connected'));
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (!localRef.current || !remoteRef.current) return;
        stopRef.current = await startLocalCall({
          consultationId: consult.id,
          role: user.role === 'DOCTOR' ? 'doctor' : 'patient',
          iceServers: consult.video!.iceServers,
          localVideo: localRef.current,
          remoteVideo: remoteRef.current,
          onState: setState,
        });
        if (cancelled) stopRef.current?.();
      } catch {
        setError(t('consult.cameraError'));
      }
    })();
    return () => {
      cancelled = true;
      stopRef.current?.();
      stopRef.current = null;
    };
    // Polling replaces the consultation object. Restarting the call on that change would drop the video.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consult?.id, consult?.status, consult?.video?.roomId, user?.role]);

  if (!user) return null;
  if (user.role === 'STAFF') {
    return (
      <div className="space-y-4">
        <PageTitle title={t('consult.title')} />
        <Notice tone="danger">{t('common.denied')}</Notice>
      </div>
    );
  }

  async function end() {
    setError('');
    try {
      stopRef.current?.();
      const ended = await api<Consultation>(`/consultations/${id}/end`, { method: 'POST' });
      setConsult(ended);
    } catch (caught) {
      reportFormError(setError, caught);
    }
  }

  const canVideo = user.role === 'DOCTOR' || user.role === 'PATIENT';

  return (
    <div className="space-y-6">
      <PageTitle
        title={t('consult.title')}
        intro={consult ? `${consult.recordName ?? consult.patientName} · ${consult.clinicName} · ${formatDateTime(consult.appointmentStartsAt)}` : undefined}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {!canVideo ? <Notice>{t('consult.readOnly')}</Notice> : null}

      {consult?.status === 'WAITING' ? (
        <>
          <Notice>{t('consult.waitingForDoctor')}</Notice>
          <p className="text-sm text-muted">{t('consult.chatWaiting')}</p>
        </>
      ) : null}
      {consult?.status === 'ENDED' || consult?.status === 'CANCELLED' ? <Notice>{t('consult.ended')}</Notice> : null}
      {consult?.status === 'IN_PROGRESS' ? <Notice>{state || t('consult.connecting')}</Notice> : null}

      {canVideo && consult?.status === 'IN_PROGRESS' && consult.video?.driver === 'local' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-line bg-black">
            <video ref={localRef} muted playsInline className="aspect-video w-full object-cover" />
            <p className="bg-white px-3 py-2 text-sm">{t('consult.local')}</p>
          </div>
          <div className="overflow-hidden rounded-2xl border border-line bg-black">
            <video ref={remoteRef} playsInline className="aspect-video w-full object-cover" />
            <p className="bg-white px-3 py-2 text-sm">{t('consult.remote')}</p>
          </div>
        </div>
      ) : null}

      {canVideo && consult?.status === 'IN_PROGRESS' && consult.video?.driver === 'mock' ? (
        <p className={cn(cardClass, 'text-sm text-muted')}>{t('consult.connected')} (mock)</p>
      ) : null}

      {consult && (consult.status === 'IN_PROGRESS' || consult.status === 'ENDED') ? (
        <ConsultChat
          consultationId={consult.id}
          live={consult.status === 'IN_PROGRESS'}
          canWrite={canVideo && consult.status === 'IN_PROGRESS'}
        />
      ) : null}

      <div className="flex flex-wrap gap-2">
        {canVideo && consult && consult.status !== 'ENDED' && consult.status !== 'CANCELLED' ? (
          <PrimaryButton onClick={end}>{t('consult.end')}</PrimaryButton>
        ) : null}
        {consult?.visitId && user.role === 'DOCTOR' ? (
          <Button type="button" variant="outline" asChild>
            <Link href={`/visits/${consult.visitId}`}>{t('consult.openVisit')}</Link>
          </Button>
        ) : null}
        {user.role === 'DOCTOR' ? (
          <Button type="button" variant="outline" asChild>
            <Link href="/consult">{t('consult.waiting')}</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
