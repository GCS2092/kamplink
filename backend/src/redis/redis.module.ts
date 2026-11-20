import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RedisService } from './redis.service';
import { RedisThrottlerGuard } from './redis-throttler.guard';
import { SecurityModule } from '../security/security.module';

@Global()
@Module({
  imports: [ConfigModule, SecurityModule],
  providers: [RedisService, RedisThrottlerGuard],
  exports: [RedisService, RedisThrottlerGuard],
})
export class RedisModule {}
