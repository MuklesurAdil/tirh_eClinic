/**
 * Video sits behind this interface so a vendor (Daily, Twilio, etc.) can be
 * plugged in later. The local driver is a WebRTC room with signalling through
 * this API; the mock driver is for tests.
 */
export const VIDEO_PROVIDER = Symbol('VIDEO_PROVIDER');

export type VideoParticipantRole = 'doctor' | 'patient';

export type VideoRoom = {
  roomId: string;
};

export type VideoJoin = {
  roomId: string;
  /** Driver name so the web client knows how to connect. */
  driver: 'mock' | 'local';
  /** Opaque token the client presents when posting signals (local) or joining a vendor room. */
  token: string;
  iceServers: { urls: string | string[]; username?: string; credential?: string }[];
  expiresInSeconds: number;
};

export interface VideoProvider {
  createRoom(input: { consultationId: string }): Promise<VideoRoom>;
  createJoinToken(input: {
    roomId: string;
    consultationId: string;
    userId: string;
    role: VideoParticipantRole;
    displayName: string;
  }): Promise<VideoJoin>;
  closeRoom(roomId: string): Promise<void>;
}
