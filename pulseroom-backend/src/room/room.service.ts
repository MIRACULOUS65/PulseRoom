import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../infra/prisma/prisma.service';
import { RedisService } from '../infra/redis/redis.service';
import { CreateRoomDto } from './dto/create-room.dto';

@Injectable()
export class RoomService {
  private readonly logger = new Logger(RoomService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  extractVideoId(url: string): string {
    // youtu.be short links
    const shortMatch = url.match(/youtu\.be\/([\.\w-]{11})/);
    if (shortMatch) return shortMatch[1];

    // youtube.com/shorts/ID
    const shortsMatch = url.match(/youtube\.com\/shorts\/([\w-]{11})/);
    if (shortsMatch) return shortsMatch[1];

    // youtube.com/embed/ID
    const embedMatch = url.match(/youtube\.com\/embed\/([\w-]{11})/);
    if (embedMatch) return embedMatch[1];

    // youtube.com/watch?v=ID (handles extra params like &t= &list= etc)
    try {
      const parsed = new URL(url.startsWith('http') ? url : 'https://' + url);
      const v = parsed.searchParams.get('v');
      if (v && /^[\w-]{11}$/.test(v)) return v;
    } catch {}

    throw new BadRequestException('Cannot extract YouTube video ID from URL');
  }

  async create(dto: CreateRoomDto, hostId: string) {
    const videoId = this.extractVideoId(dto.youtubeUrl);

    const room = await this.prisma.room.create({
      data: { hostId, videoId },
    });

    // Cache room state in Redis
    await this.cacheRoom(room.id, {
      hostId: room.hostId,
      videoId: room.videoId,
      isPlaying: room.isPlaying,
      currentTime: room.currentTime,
      version: room.version,
    });

    this.logger.log(`Room created: ${room.id} by user: ${hostId}`);
    return room;
  }

  async findById(roomId: string) {
    // Try Redis cache first
    const cached = await this.redis.get(`room:${roomId}`);
    if (cached) {
      return { id: roomId, ...JSON.parse(cached) };
    }

    const room = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException('Room not found');

    // Re-cache
    await this.cacheRoom(room.id, {
      hostId: room.hostId,
      videoId: room.videoId,
      isPlaying: room.isPlaying,
      currentTime: room.currentTime,
      version: room.version,
    });

    return room;
  }

  async updatePlaybackState(
    roomId: string,
    update: { isPlaying?: boolean; currentTime?: number; hostId?: string },
  ): Promise<number> {
    // Acquire distributed lock to prevent race conditions
    const lockKey = `lock:${roomId}`;
    const acquired = await this.redis.acquireLock(lockKey, 5000);
    if (!acquired) {
      this.logger.warn(`Could not acquire lock for room ${roomId}`);
      return -1;
    }

    try {
      const room = await this.prisma.room.update({
        where: { id: roomId },
        data: {
          ...update,
          version: { increment: 1 },
        },
      });

      await this.cacheRoom(room.id, {
        hostId: room.hostId,
        videoId: room.videoId,
        isPlaying: room.isPlaying,
        currentTime: room.currentTime,
        version: room.version,
      });

      return room.version;
    } finally {
      await this.redis.releaseLock(lockKey);
    }
  }

  async transferHost(roomId: string, newHostId: string): Promise<void> {
    await this.prisma.room.update({
      where: { id: roomId },
      data: { hostId: newHostId },
    });

    const cached = await this.redis.get(`room:${roomId}`);
    if (cached) {
      const state = JSON.parse(cached);
      state.hostId = newHostId;
      await this.redis.set(`room:${roomId}`, JSON.stringify(state), 3600);
    }
  }

  private async cacheRoom(roomId: string, state: object): Promise<void> {
    await this.redis.set(`room:${roomId}`, JSON.stringify(state), 3600); // 1hr TTL
  }
}
