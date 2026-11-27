import { api } from './api';

type Signal = { id: number; fromUserId: string; type: string; payload: Record<string, unknown> };

/**
 * Browser WebRTC for the local VideoProvider. The doctor creates the offer;
 * the patient answers. ICE candidates and SDP travel through the API.
 */
export async function startLocalCall(input: {
  consultationId: string;
  role: 'doctor' | 'patient';
  iceServers: RTCIceServer[];
  localVideo: HTMLVideoElement;
  remoteVideo: HTMLVideoElement;
  onState: (label: string) => void;
}): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
  input.localVideo.srcObject = stream;
  await input.localVideo.play().catch(() => undefined);

  const pc = new RTCPeerConnection({ iceServers: input.iceServers });
  stream.getTracks().forEach((track) => pc.addTrack(track, stream));
  pc.ontrack = (event) => {
    input.remoteVideo.srcObject = event.streams[0] ?? new MediaStream([event.track]);
    void input.remoteVideo.play().catch(() => undefined);
  };
  pc.onconnectionstatechange = () => input.onState(pc.connectionState);

  let afterIce = 0;
  let afterSdp = 0;
  let stopped = false;

  pc.onicecandidate = (event) => {
    if (!event.candidate || stopped) return;
    void api(`/consultations/${input.consultationId}/signal`, {
      method: 'POST',
      body: JSON.stringify({ type: 'ice', payload: event.candidate.toJSON() as unknown as Record<string, unknown> }),
    });
  };

  if (input.role === 'doctor') {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await api(`/consultations/${input.consultationId}/signal`, {
      method: 'POST',
      body: JSON.stringify({ type: 'offer', payload: { type: offer.type, sdp: offer.sdp } }),
    });
  }

  const poll = async () => {
    if (stopped) return;
    try {
      if (input.role === 'patient' && !pc.currentRemoteDescription) {
        const offers = await api<{ signals: Signal[] }>(
          `/consultations/${input.consultationId}/signal?type=offer&after=${afterSdp}`,
        );
        const offer = offers.signals[offers.signals.length - 1];
        if (offer) {
          afterSdp = offer.id;
          await pc.setRemoteDescription(offer.payload as unknown as RTCSessionDescriptionInit);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await api(`/consultations/${input.consultationId}/signal`, {
            method: 'POST',
            body: JSON.stringify({ type: 'answer', payload: { type: answer.type, sdp: answer.sdp } }),
          });
        }
      }
      if (input.role === 'doctor' && pc.signalingState !== 'stable') {
        const answers = await api<{ signals: Signal[] }>(
          `/consultations/${input.consultationId}/signal?type=answer&after=${afterSdp}`,
        );
        const answer = answers.signals[answers.signals.length - 1];
        if (answer) {
          afterSdp = answer.id;
          await pc.setRemoteDescription(answer.payload as unknown as RTCSessionDescriptionInit);
        }
      }
      const ice = await api<{ signals: Signal[] }>(
        `/consultations/${input.consultationId}/signal?type=ice&after=${afterIce}`,
      );
      for (const item of ice.signals) {
        afterIce = Math.max(afterIce, item.id);
        try {
          await pc.addIceCandidate(item.payload as unknown as RTCIceCandidateInit);
        } catch {
          // Late candidates after close are ignored.
        }
      }
    } catch {
      // Polling failures are transient while the other side is joining.
    }
    if (!stopped) window.setTimeout(() => void poll(), 800);
  };
  void poll();

  return () => {
    stopped = true;
    stream.getTracks().forEach((track) => track.stop());
    pc.close();
  };
}
