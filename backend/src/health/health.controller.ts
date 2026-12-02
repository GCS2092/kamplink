import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private prismaService: PrismaService) {}

  @Public()
  @Get()
  async check() {
    try {
      await this.prismaService.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        timestamp: new Date().toISOString(),
        checks: { database: { status: 'up' } },
      };
    } catch (error) {
      throw new ServiceUnavailableException('Base de données indisponible');
    }
  }
}
