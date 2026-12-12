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
import { EspacesService } from './espaces.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateEspaceDto } from './dto/create-espace.dto';
import { UpdateEspaceDto } from './dto/update-espace.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('espaces')
@ApiBearerAuth()
@Controller('espaces')
export class EspacesController {
  constructor(private espacesService: EspacesService) {}

  // ─────────────────────────────────────────
  // ROUTES PUBLIQUES
  // ─────────────────────────────────────────

  @Get()
  getAllEspaces(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.espacesService.getAllEspaces(
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 50,
    );
  }

  @Get('me/list')
  getMyEspaces(@CurrentUser() user: AuthUser) {
    return this.espacesService.getMyEspaces(user.id);
  }

  @Get(':id')
  getEspaceById(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.espacesService.getEspaceById(id, {
      id: user.id,
      role: user.role,
    });
  }

  // ─────────────────────────────────────────
  // ROUTES PROTÉGÉES
  // ─────────────────────────────────────────

  @Post(':id/join')
  joinEspace(@Param('id', ParseUUIDPipe) espaceId: string, @CurrentUser() user: AuthUser) {
    return this.espacesService.joinEspace(user, espaceId);
  }

  @Post(':id/leave')
  leaveEspace(@Param('id', ParseUUIDPipe) espaceId: string, @CurrentUser() user: AuthUser) {
    return this.espacesService.leaveEspace(user.id, espaceId);
  }

  // ─────────────────────────────────────────
  // ROUTES ADMIN / DELEGATE
  // ─────────────────────────────────────────

  @Post()
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  createEspace(@CurrentUser() user: AuthUser, @Body() dto: CreateEspaceDto) {
    return this.espacesService.createEspace(user.id, dto);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  updateEspace(@Param('id', ParseUUIDPipe) espaceId: string, @Body() dto: UpdateEspaceDto) {
    return this.espacesService.updateEspace(espaceId, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  deleteEspace(@Param('id', ParseUUIDPipe) espaceId: string) {
    return this.espacesService.deleteEspace(espaceId);
  }

  @Get(':id/membres')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  getEspaceMembers(@Param('id', ParseUUIDPipe) espaceId: string) {
    return this.espacesService.getEspaceMembers(espaceId);
  }
}
