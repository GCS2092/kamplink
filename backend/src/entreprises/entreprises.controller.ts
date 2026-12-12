import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { EntreprisesService } from './entreprises.service';
import {
  CreateEntrepriseDto,
  UpdateEntrepriseDto,
  EntrepriseDecisionDto,
} from './dto/entreprise.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

// L'ordre des routes compte: les chemins fixes (me, admin/...) avant ':id'
@ApiTags('entreprises')
@ApiBearerAuth()
@Controller('entreprises')
export class EntreprisesController {
  constructor(private service: EntreprisesService) {}

  @Get()
  list(
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listActives(
      q,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.service.me(user);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateEntrepriseDto) {
    return this.service.create(user, dto);
  }

  @Patch('me')
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateEntrepriseDto) {
    return this.service.updateMe(user, dto);
  }

  @Get('admin/list')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  adminList(
    @Query('statut') statut?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.adminList(
      statut,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Patch('admin/:id/approve')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  approve(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.decide(id, user, 'approve');
  }

  @Patch('admin/:id/reject')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EntrepriseDecisionDto,
  ) {
    return this.service.decide(id, user, 'reject', dto.commentaireAdmin);
  }

  @Patch('admin/:id/suspend')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  suspend(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EntrepriseDecisionDto,
  ) {
    return this.service.decide(id, user, 'suspend', dto.commentaireAdmin);
  }

  @Get(':id')
  getOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getActive(id);
  }
}
