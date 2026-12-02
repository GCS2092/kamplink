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
  Query,
} from '@nestjs/common';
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
  getAllEspaces() {
    return this.espacesService.getAllEspaces();
  }

  @Get(':id')
  getEspaceById(@Param('id') id: string) {
    return this.espacesService.getEspaceById(id);
  }

  // ─────────────────────────────────────────
  // ROUTES PROTÉGÉES
  // ─────────────────────────────────────────

  @Get('me/list')
  getMyEspaces(@CurrentUser() user: AuthUser) {
    return this.espacesService.getMyEspaces(user.id);
  }

  @Post(':id/join')
  joinEspace(@Param('id') espaceId: string, @CurrentUser() user: AuthUser) {
    return this.espacesService.joinEspace(user, espaceId);
  }

  @Post(':id/leave')
  leaveEspace(@Param('id') espaceId: string, @CurrentUser() user: AuthUser) {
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
  updateEspace(@Param('id') espaceId: string, @Body() dto: UpdateEspaceDto) {
    return this.espacesService.updateEspace(espaceId, dto);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  deleteEspace(@Param('id') espaceId: string) {
    return this.espacesService.deleteEspace(espaceId);
  }

  @Get(':id/membres')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  getEspaceMembers(@Param('id') espaceId: string) {
    return this.espacesService.getEspaceMembers(espaceId);
  }
}
