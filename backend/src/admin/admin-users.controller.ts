import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AdminUsersService } from './admin-users.service';

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/utilisateurs')
export class AdminUsersController {
  constructor(private service: AdminUsersService) {}

  // Recherche d'un compte pour agir dessus (ban, role). Telephone masque, pas d'email ni de firebaseUid.
  @Get()
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  list(
    @Query('q') q?: string,
    @Query('role') role?: string,
    @Query('banni') banni?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list({
      q,
      role,
      banni,
      page: page ? Number.parseInt(page, 10) : 1,
      limit: limit ? Number.parseInt(limit, 10) : 20,
    });
  }
}