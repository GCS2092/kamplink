import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Query, ParseUUIDPipe } from '@nestjs/common';
import { OpportunitesService } from './opportunites.service';
import { VerifiedGuard } from '../common/guards/verified.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateOpportuniteDto } from './dto/create-opportunite.dto';
import { UpdateOpportuniteDto } from './dto/update-opportunite.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('opportunites')
@ApiBearerAuth()
@Controller('opportunites')
export class OpportunitesController {
  constructor(private opportunitesService: OpportunitesService) {}

  // ─────────────────────────────────────────
  // LECTURE (authentification requise)
  // ─────────────────────────────────────────

  @Get()
  getAllOpportunites(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('type') type?: string,
    @Query('domaine') domaine?: string,
    @Query('niveau') niveau?: string,
    @Query('active') active?: string,
  ) {
    return this.opportunitesService.getAllOpportunites(
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
      {
        typeOffre: type,
        domaine,
        niveauRequis: niveau,
        estExpiree: active === 'true' ? false : undefined,
      },
    );
  }

  @Get('search/global')
  searchOpportunites(
    @Query('q') query: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.opportunitesService.searchOpportunites(
      query,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get('me/list')
  getMyOpportunites(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.opportunitesService.getMyOpportunites(
      user.id,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get(':id')
  getOpportuniteById(
    @Param('id', ParseUUIDPipe) opportuniteId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.opportunitesService.getOpportuniteById(opportuniteId, true, {
      id: user.id,
      role: user.role,
    });
  }

  // ─────────────────────────────────────────
  // ROUTES PROTÉGÉES
  // ─────────────────────────────────────────

  @Post()
  @UseGuards(VerifiedGuard)
  createOpportunite(@CurrentUser() user: AuthUser, @Body() dto: CreateOpportuniteDto) {
    return this.opportunitesService.createOpportunite(user.id, dto, user.role);
  }

  @Patch(':id')
  updateOpportunite(
    @Param('id', ParseUUIDPipe) opportuniteId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateOpportuniteDto,
  ) {
    return this.opportunitesService.updateOpportunite(
      user.id,
      opportuniteId,
      dto,
    );
  }

  @Delete(':id')
  deleteOpportunite(@Param('id', ParseUUIDPipe) opportuniteId: string, @CurrentUser() user: AuthUser) {
    return this.opportunitesService.deleteOpportunite(
      user.id,
      opportuniteId,
    );
  }

  // ─────────────────────────────────────────
  // ADMIN / MODÉRATION
  // ─────────────────────────────────────────

  @Post(':id/approve')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'content_admin')
  approveOpportunite(@Param('id', ParseUUIDPipe) opportuniteId: string) {
    return this.opportunitesService.approveOpportunite(opportuniteId);
  }

  @Post(':id/reject')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'content_admin')
  rejectOpportunite(@Param('id', ParseUUIDPipe) opportuniteId: string) {
    return this.opportunitesService.rejectOpportunite(opportuniteId);
  }

  @Post(':id/expire')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'content_admin')
  markAsExpired(@Param('id', ParseUUIDPipe) opportuniteId: string) {
    return this.opportunitesService.markAsExpired(opportuniteId);
  }
}
