import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
  Query,
} from '@nestjs/common';
import { EspacesService } from './espaces.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateEspaceDto } from './dto/create-espace.dto';
import { UpdateEspaceDto } from './dto/update-espace.dto';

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
  getMyEspaces(@Request() req) {
    return this.espacesService.getMyEspaces(req.user.id);
  }

  @Post(':id/join')
  joinEspace(@Param('id') espaceId: string, @Request() req) {
    return this.espacesService.joinEspace(req.user, espaceId);
  }

  @Post(':id/leave')
  leaveEspace(@Param('id') espaceId: string, @Request() req) {
    return this.espacesService.leaveEspace(req.user.id, espaceId);
  }

  // ─────────────────────────────────────────
  // ROUTES ADMIN / DELEGATE
  // ─────────────────────────────────────────

  @Post()
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  createEspace(@Request() req, @Body() dto: CreateEspaceDto) {
    return this.espacesService.createEspace(req.user.id, dto);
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
