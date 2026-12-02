import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ListeEtudiantsService } from './liste-etudiants.service';
import { ImportListeDto } from './dto/liste.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

// Donnees personnelles: administrateurs uniquement
@UseGuards(RolesGuard)
@Roles('admin', 'superadmin')
@ApiTags('liste-etudiants')
@ApiBearerAuth()
@Controller('admin/liste-etudiants')
export class ListeEtudiantsController {
  constructor(private service: ListeEtudiantsService) {}

  @Post(':universiteId')
  importer(
    @CurrentUser() user: AuthUser,
    @Param('universiteId') universiteId: string,
    @Body() dto: ImportListeDto,
  ) {
    return this.service.importer(user.id, universiteId, dto.rows);
  }

  @Get(':universiteId/count')
  compter(@Param('universiteId') universiteId: string) {
    return this.service.compter(universiteId);
  }
}
