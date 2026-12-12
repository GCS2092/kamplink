import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { VerifiedGuard } from '../common/guards/verified.guard';
import { CandidaturesService } from './candidatures.service';
import { ApplyDto, SetStatutCandidatureDto } from './dto/candidature.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('candidatures')
@ApiBearerAuth()
@Controller()
export class CandidaturesController {
  constructor(private candidaturesService: CandidaturesService) {}

  @Post('opportunites/:id/candidatures')
  @UseGuards(VerifiedGuard)
  apply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) opportuniteId: string,
    @Body() dto: ApplyDto,
  ) {
    return this.candidaturesService.apply(user, opportuniteId, dto);
  }

  @Get('opportunites/:id/candidatures')
  listForOpportunite(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) opportuniteId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.candidaturesService.listForOpportunite(
      user,
      opportuniteId,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get('candidatures/me')
  mine(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.candidaturesService.mine(
      user,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Patch('candidatures/:id/statut')
  setStatut(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetStatutCandidatureDto,
  ) {
    return this.candidaturesService.setStatut(user, id, dto.statut);
  }

  @Delete('candidatures/:id')
  withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.candidaturesService.withdraw(user, id);
  }
}
