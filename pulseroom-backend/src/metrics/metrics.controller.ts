import { Controller, Get, Inject, forwardRef } from '@nestjs/common';
import { RedisService } from '../infra/redis/redis.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly redis: RedisService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly gateway: RealtimeGateway,
  ) {}

  @Get()
  async getMetrics() {
    const wsMetrics = this.gateway.getMetrics();

    // Count active rooms from Redis
    const keys = await this.redis.getClient().keys('room:*');
    const activeRooms = keys.length;

    return {
      activeRooms,
      activeSockets: wsMetrics.connectedSockets,
      totalEvents: wsMetrics.eventCount,
      driftCorrections: wsMetrics.driftCorrections,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }
}
