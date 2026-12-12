import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  UseGuards,
  Query, ParseUUIDPipe } from '@nestjs/common';
import { SignalementsService } from './signalements.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateSignalementDto } from './dto/create-signalement.dto';
import { UpdateSignalementDto } from './dto/update-signalement.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('signalements')
@ApiBearerAuth()
@Controller('signalements')
export class SignalementsController {
  constructor(private signalementsService: SignalementsService) {}

  @Post()
  createSignalement(@CurrentUser() user: AuthUser, @Body() dto: CreateSignalementDto) {
    return this.signalementsService.createSignalement(user.id, dto);
  }

  @Get('me')
  getMySignalements(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.signalementsService.getMySignalements(
      user.id,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'delegate')
  getAllSignalements(
    @CurrentUser() user: AuthUser,
    @Query('statut') statut?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.signalementsService.getAllSignalements(
      user,
      statut,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get('stats')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  getStats() {
    return this.signalementsService.getStats();
  }

  @Get(':id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'delegate')
  getSignalementById(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) signalementId: string) {
    return this.signalementsService.getSignalementById(user, signalementId);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'delegate')
  updateSignalement(
    @Param('id', ParseUUIDPipe) signalementId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateSignalementDto,
  ) {
    return this.signalementsService.updateSignalement(
      signalementId,
      dto,
      user.id,
      user.role,
    );
  }
}
