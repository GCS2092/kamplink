import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query, ParseUUIDPipe } from '@nestjs/common';
import { DocumentDossiersService } from './document-dossiers.service';
import {
  AutoClasserDto,
  CreateDossierDto,
  UpdateDossierDto,
} from './dto/dossier.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('document-dossiers')
@ApiBearerAuth()
@Controller('document-dossiers')
export class DocumentDossiersController {
  constructor(private service: DocumentDossiersService) {}

  // Sans canalId: mes dossiers personnels. Avec canalId: dossiers de ce canal.
  @Get()
  list(@CurrentUser() user: AuthUser, @Query('canalId') canalId?: string) {
    return this.service.list(user, canalId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDossierDto) {
    return this.service.create(user, dto);
  }

  @Post('auto-classer')
  autoClasser(@CurrentUser() user: AuthUser, @Body() dto: AutoClasserDto) {
    return this.service.autoClasser(user, dto.canalId);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDossierDto,
  ) {
    return this.service.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(user, id);
  }
}
