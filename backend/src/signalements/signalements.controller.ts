import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Request,
  UseGuards,
  Query,
} from '@nestjs/common';
import { SignalementsService } from './signalements.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateSignalementDto } from './dto/create-signalement.dto';
import { UpdateSignalementDto } from './dto/update-signalement.dto';

@ApiTags('signalements')
@ApiBearerAuth()
@Controller('signalements')
export class SignalementsController {
  constructor(private signalementsService: SignalementsService) {}

  @Post()
  createSignalement(@Request() req, @Body() dto: CreateSignalementDto) {
    return this.signalementsService.createSignalement(req.user.id, dto);
  }

  @Get('me')
  getMySignalements(
    @Request() req,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.signalementsService.getMySignalements(
      req.user.id,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
    );
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'delegate')
  getAllSignalements(
    @Request() req,
    @Query('statut') statut?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.signalementsService.getAllSignalements(
      req.user,
      statut,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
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
  getSignalementById(@Request() req, @Param('id') signalementId: string) {
    return this.signalementsService.getSignalementById(req.user, signalementId);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'delegate')
  updateSignalement(
    @Param('id') signalementId: string,
    @Request() req,
    @Body() dto: UpdateSignalementDto,
  ) {
    return this.signalementsService.updateSignalement(
      signalementId,
      dto,
      req.user.id,
      req.user.role,
    );
  }
}
