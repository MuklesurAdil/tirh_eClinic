import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable } from '@nestjs/common';
import { env } from '../config/env';
import type { VideoJoin, VideoProvider, VideoRoom } from './video-provider';

const TOKEN_TTL_SECONDS = 2 * 60 * 60;

type SignalEntry = { id: number; fromUserId: string; type: string; payload: Record<string, unknown>; at: number };

/**
 * Browser WebRTC with STUN and signalling stored in memory on this process.
 * Suitable for local development. Production should use a real VideoProvider.
 */
@Injectable()
export class LocalVideoProvider implements VideoProvider {
  private readonly rooms = new Set<string>();
  private readonly signals = new Map<string, SignalEntry[]>();
  private nextSignalId = 1;

  async createRoom(input: { consultationId: string }): Promise<VideoRoom> {
    const roomId = `local-${input.consultationId}`;
    this.rooms.add(roomId);
    this.signals.set(roomId, []);
    return { roomId };
  }

  async createJoinToken(input: {
    roomId: string;
    consultationId: string;
    userId: string;
    role: 'doctor' | 'patient';
    displayName: string;
  }): Promise<VideoJoin> {
    if (!this.rooms.has(input.roomId)) this.rooms.add(input.roomId);
    return {
      roomId: input.roomId,
      driver: 'local',
      token: this.signToken(input),
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      expiresInSeconds: TOKEN_TTL_SECONDS,
    };
  }

  async closeRoom(roomId: string): Promise<void> {
    this.rooms.delete(roomId);
    this.signals.delete(roomId);
  }

  verifyToken(token: string, consultationId: string, userId: string): boolean {
    try {
      const [payload, signature] = token.split('.');
      if (!payload || !signature) return false;
      const expected = createHmac('sha256', env.JWT_ACCESS_SECRET).update(payload).digest('base64url');
      const a = Buffer.from(signature);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        consultationId: string;
        userId: string;
        exp: number;
      };
      return data.consultationId === consultationId && data.userId === userId && data.exp > Date.now() / 1000;
    } catch {
      return false;
    }
  }

  pushSignal(roomId: string, fromUserId: string, type: string, payload: Record<string, unknown>): SignalEntry {
    const list = this.signals.get(roomId) ?? [];
    const entry: SignalEntry = { id: this.nextSignalId++, fromUserId, type, payload, at: Date.now() };
    list.push(entry);
    // Keep the last few minutes of signals only.
    const trimmed = list.filter((item) => item.at > Date.now() - 10 * 60_000).slice(-200);
    this.signals.set(roomId, trimmed);
    return entry;
  }

  listSignals(roomId: string, after = 0, excludeUserId?: string): SignalEntry[] {
    return (this.signals.get(roomId) ?? []).filter(
      (item) => item.id > after && (!excludeUserId || item.fromUserId !== excludeUserId),
    );
  }

  private signToken(input: { roomId: string; consultationId: string; userId: string; role: string; displayName: string }) {
    const payload = Buffer.from(
      JSON.stringify({
        roomId: input.roomId,
        consultationId: input.consultationId,
        userId: input.userId,
        role: input.role,
        displayName: input.displayName,
        exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
      }),
      'utf8',
    ).toString('base64url');
    const signature = createHmac('sha256', env.JWT_ACCESS_SECRET).update(payload).digest('base64url');
    return `${payload}.${signature}`;
  }
}
