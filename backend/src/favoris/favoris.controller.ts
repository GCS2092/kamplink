import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query, ParseUUIDPipe } from '@nestjs/common';
import { FavorisService } from './favoris.service';
import { AddFavoriDto } from './dto/favori.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('favoris')
@ApiBearerAuth()
@Controller('favoris')
export class FavorisController {
  constructor(private favorisService: FavorisService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.favorisService.list(
      user,
      type,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Post()
  add(@CurrentUser() user: AuthUser, @Body() dto: AddFavoriDto) {
    return this.favorisService.add(user, dto);
  }

  @Delete(':type/:ressourceId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('type') type: string,
    @Param('ressourceId', ParseUUIDPipe) ressourceId: string,
  ) {
    return this.favorisService.remove(user.id, type, ressourceId);
  }
}
