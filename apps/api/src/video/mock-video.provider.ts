import { Injectable } from '@nestjs/common';
import type { VideoJoin, VideoProvider, VideoRoom } from './video-provider';

@Injectable()
export class MockVideoProvider implements VideoProvider {
  readonly rooms = new Set<string>();

  async createRoom(input: { consultationId: string }): Promise<VideoRoom> {
    const roomId = `mock-${input.consultationId}`;
    this.rooms.add(roomId);
    return { roomId };
  }

  async createJoinToken(input: {
    roomId: string;
    consultationId: string;
    userId: string;
    role: 'doctor' | 'patient';
    displayName: string;
  }): Promise<VideoJoin> {
    return {
      roomId: input.roomId,
      driver: 'mock',
      token: `mock-token:${input.userId}:${input.role}`,
      iceServers: [],
      expiresInSeconds: 3600,
    };
  }

  async closeRoom(roomId: string): Promise<void> {
    this.rooms.delete(roomId);
  }
}
