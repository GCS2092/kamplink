import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { AdminReferentielService } from './admin-referentiel.service';
import { CreateUniversiteDto, UpdateUniversiteDto } from './dto/universite.dto';
import { CreateFiliereDto, UpdateFiliereDto } from './dto/filiere.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminReferentielController {
  constructor(private service: AdminReferentielService) {}

  @Get('universites')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  listUniversites() {
    return this.service.listUniversites();
  }

  @Post('universites')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  createUniversite(@CurrentUser() user: AuthUser, @Body() dto: CreateUniversiteDto) {
    return this.service.createUniversite(user.id, dto);
  }

  @Patch('universites/:id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  updateUniversite(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUniversiteDto,
  ) {
    return this.service.updateUniversite(user.id, id, dto);
  }

  @Get('universites/:id/filieres')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  listFilieres(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.listFilieres(id);
  }

  @Post('universites/:id/filieres')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  createFiliere(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateFiliereDto,
  ) {
    return this.service.createFiliere(user.id, id, dto);
  }

  @Patch('filieres/:id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  updateFiliere(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFiliereDto,
  ) {
    return this.service.updateFiliere(user.id, id, dto);
  }
}