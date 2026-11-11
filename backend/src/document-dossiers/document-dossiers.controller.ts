import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { DocumentDossiersService } from './document-dossiers.service';
import { AutoClasserDto, CreateDossierDto, UpdateDossierDto } from './dto/dossier.dto';

@UseGuards(AuthGuard)
@ApiTags('document-dossiers')
@ApiBearerAuth()
@Controller('document-dossiers')
export class DocumentDossiersController {
  constructor(private service: DocumentDossiersService) {}

  // Sans canalId: mes dossiers personnels. Avec canalId: dossiers de ce canal.
  @Get()
  list(@Request() req, @Query('canalId') canalId?: string) {
    return this.service.list(req.user, canalId);
  }

  @Post()
  create(@Request() req, @Body() dto: CreateDossierDto) {
    return this.service.create(req.user, dto);
  }

  @Post('auto-classer')
  autoClasser(@Request() req, @Body() dto: AutoClasserDto) {
    return this.service.autoClasser(req.user, dto.canalId);
  }

  @Patch(':id')
  update(@Request() req, @Param('id') id: string, @Body() dto: UpdateDossierDto) {
    return this.service.update(req.user, id, dto);
  }

  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.service.remove(req.user, id);
  }
}