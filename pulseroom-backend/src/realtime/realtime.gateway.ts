import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
  WsException,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { RedisService } from '../infra/redis/redis.service';
import { RoomService } from '../room/room.service';

interface AuthSocket extends Socket {
  userId: string;
  email: string;
}

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3001',
    credentials: true,
  },
  namespace: '/',
})
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  // In-memory metrics (for /metrics endpoint)
  private eventCount = 0;
  private driftCorrections = 0;

  constructor(
    private readonly jwtService: JwtService,
    private readonly redis: RedisService,
    private readonly roomService: RoomService,
  ) {}

  afterInit() {
    this.logger.log('WebSocket gateway initialized');
  }

  // ─── Connection Lifecycle ──────────────────────────────────────────────────

  async handleConnection(client: AuthSocket) {
    const token =
      client.handshake.auth?.token ||
      client.handshake.headers?.authorization?.replace('Bearer ', '');

    if (!token) {
      this.logger.warn(`Unauthorized WS connection attempt: ${client.id}`);
      client.emit('error', { message: 'Authentication required' });
      client.disconnect();
      return;
    }

    try {
      const payload = this.jwtService.verify(token, {
        secret: process.env.JWT_ACCESS_SECRET!,
      }) as { sub: string; email: string };

      client.userId = payload.sub;
      client.email = payload.email;
      this.logger.log(`Client connected: ${client.id} (user: ${payload.email})`);
    } catch {
      this.logger.warn(`Invalid JWT on WS connect: ${client.id}`);
      client.emit('error', { message: 'Invalid token' });
      client.disconnect();
    }
  }

  async handleDisconnect(client: AuthSocket) {
    this.logger.log(`Client disconnected: ${client.id} (user: ${client.userId})`);
    await this.handleUserLeaveAllRooms(client);
  }

  // ─── Room Events ────────────────────────────────────────────────────────────

  @SubscribeMessage('JOIN_ROOM')
  async handleJoinRoom(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { roomId: string },
  ) {
    const { roomId } = data;

    try {
      const room = await this.roomService.findById(roomId);

      // Join the socket room
      await client.join(roomId);

      // Track participant in Redis
      await this.redis.sadd(`participants:${roomId}`, client.userId);

      this.logger.log(`User ${client.userId} joined room ${roomId}`);

      // Send canonical state to the joining client
      client.emit('ROOM_STATE', {
        hostId: room.hostId,
        videoId: room.videoId,
        isPlaying: room.isPlaying,
        currentTime: room.currentTime,
        version: room.version,
        participants: await this.redis.smembers(`participants:${roomId}`),
      });

      // Notify room of new participant
      client.to(roomId).emit('PARTICIPANT_JOINED', { userId: client.userId });
    } catch {
      client.emit('error', { message: 'Room not found' });
    }
  }

  // ─── Playback Events (host-only) ────────────────────────────────────────────

  @SubscribeMessage('PLAY')
  async handlePlay(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { roomId: string; timestamp: number },
  ) {
    await this.handlePlaybackEvent(client, data.roomId, 'PLAY', data.timestamp, true);
  }

  @SubscribeMessage('PAUSE')
  async handlePause(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { roomId: string; timestamp: number },
  ) {
    await this.handlePlaybackEvent(client, data.roomId, 'PAUSE', data.timestamp, false);
  }

  @SubscribeMessage('SEEK')
  async handleSeek(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { roomId: string; timestamp: number },
  ) {
    await this.handlePlaybackEvent(client, data.roomId, 'SEEK', data.timestamp, null);
  }

  // ─── Drift Correction ──────────────────────────────────────────────────────

  @SubscribeMessage('SYNC_CHECK')
  async handleSyncCheck(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { roomId: string; currentTime: number },
  ) {
    this.eventCount++;
    const { roomId, currentTime } = data;

    try {
      const cached = await this.redis.get(`room:${roomId}`);
      if (!cached) return;

      const state = JSON.parse(cached);

      // Only drift-correct if playing
      if (!state.isPlaying) return;

      const serverTime = state.currentTime + (Date.now() - state.lastUpdated) / 1000;
      const drift = Math.abs(serverTime - currentTime);

      if (drift > 0.7) {
        this.driftCorrections++;
        this.logger.log(`Drift correction for user ${client.userId}: ${drift.toFixed(2)}s`);
        client.emit('SYNC_CORRECTION', { currentTime: serverTime });
      }
    } catch (err) {
      this.logger.error('SYNC_CHECK error', err);
    }
  }

  // ─── Chat ─────────────────────────────────────────────────────────────────

  @SubscribeMessage('CHAT_MESSAGE')
  async handleChat(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() data: { roomId: string; text: string },
  ) {
    this.eventCount++;
    const { roomId, text } = data;

    // Rate limit: max 20 messages per user per 30 seconds
    const rateLimitKey = `rate:chat:${client.userId}:${roomId}`;
    const allowed = await this.redis.checkRateLimit(rateLimitKey, 20, 30);
    if (!allowed) {
      client.emit('error', { message: 'Slow down! Too many messages.' });
      return;
    }

    const sanitized = text.trim().slice(0, 500); // max 500 chars
    if (!sanitized) return;

    // Broadcast to everyone in the room (including sender so they see their own message)
    this.server.to(roomId).emit('CHAT_BROADCAST', {
      userId: client.userId,
      text: sanitized,
      timestamp: new Date().toISOString(),
    });
  }

  // ─── Metrics accessor ──────────────────────────────────────────────────────

  getMetrics() {
    return {
      eventCount: this.eventCount,
      driftCorrections: this.driftCorrections,
      connectedSockets: (this.server?.engine as any)?.clientsCount ?? 0,
    };
  }

  // ─── Private helpers ────────────────────────────────────────────────────────

  private async handlePlaybackEvent(
    client: AuthSocket,
    roomId: string,
    type: 'PLAY' | 'PAUSE' | 'SEEK',
    timestamp: number,
    isPlaying: boolean | null,
  ) {
    this.eventCount++;

    // Verify host
    const cached = await this.redis.get(`room:${roomId}`);
    if (!cached) return;
    const state = JSON.parse(cached);

    if (state.hostId !== client.userId) {
      client.emit('error', { message: 'Only the host can control playback' });
      return;
    }

    const update: { isPlaying?: boolean; currentTime: number } = { currentTime: timestamp };
    if (isPlaying !== null) update.isPlaying = isPlaying;

    const newVersion = await this.roomService.updatePlaybackState(roomId, update);
    if (newVersion === -1) return; // Lock not acquired

    // Update lastUpdated in cache for drift calc
    const updatedState = JSON.parse((await this.redis.get(`room:${roomId}`)) || '{}');
    updatedState.lastUpdated = Date.now();
    await this.redis.set(`room:${roomId}`, JSON.stringify(updatedState), 3600);

    // Broadcast to all in room (including sender)
    this.server.to(roomId).emit('PLAYBACK_EVENT', {
      type,
      timestamp,
      version: newVersion,
    });
  }

  private async handleUserLeaveAllRooms(client: AuthSocket) {
    const rooms = Array.from(client.rooms).filter((r) => r !== client.id);

    for (const roomId of rooms) {
      await this.redis.srem(`participants:${roomId}`, client.userId);
      client.to(roomId).emit('PARTICIPANT_LEFT', { userId: client.userId });

      // Check if the disconnected user was the host
      const cached = await this.redis.get(`room:${roomId}`);
      if (!cached) continue;

      const state = JSON.parse(cached);
      if (state.hostId === client.userId) {
        // Transfer host to next participant
        const remaining = await this.redis.smembers(`participants:${roomId}`);
        if (remaining.length > 0) {
          const newHostId = remaining[0];
          await this.roomService.transferHost(roomId, newHostId);
          this.server.to(roomId).emit('HOST_TRANSFER', { newHostId });
          this.logger.log(`Host transferred in room ${roomId}: ${client.userId} → ${newHostId}`);
        }
      }
    }
  }
}
