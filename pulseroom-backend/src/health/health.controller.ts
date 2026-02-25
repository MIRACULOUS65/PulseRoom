import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../infra/prisma/prisma.service';
import { RedisService } from '../infra/redis/redis.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check() {
    const result: { db: string; redis: string; uptime: number } = {
      db: 'unknown',
      redis: 'unknown',
      uptime: process.uptime(),
    };

    // Check DB
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      result.db = 'ok';
    } catch {
      result.db = 'error';
    }

    // Check Redis
    try {
      await this.redis.getClient().ping();
      result.redis = 'ok';
    } catch {
      result.redis = 'error';
    }

    return result;
  }
}
