import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Delete,
  Param,
  UseGuards,
} from '@nestjs/common';
import { SecurityService } from './security.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@ApiTags('security')
@ApiBearerAuth()
@Controller('security')
export class SecurityController {
  constructor(private securityService: SecurityService) {}

  // Liste des IPs actuellement bloquées (admin)
  @Get('ips-bloquees')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  listBlockedIps() {
    return this.securityService.listBlockedIps();
  }

  // Débloquer une IP (admin) — utile pour les faux positifs (NAT université)
  @Delete('ips-bloquees/:ip')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  async unblockIp(@Param('ip') ip: string) {
    await this.securityService.unblockIp(ip);
    return { message: `IP ${ip} débloquée`, ip };
  }
}
