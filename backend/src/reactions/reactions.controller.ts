import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Controller, Get, Post, Body, Param, Request, ParseUUIDPipe } from '@nestjs/common';
import { ReactionsService } from './reactions.service';
import { ToggleReactionDto } from './dto/reaction.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('reactions')
@ApiBearerAuth()
@Controller('messages/:id/reactions')
export class ReactionsController {
  constructor(private reactionsService: ReactionsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) messageId: string) {
    return this.reactionsService.list(user, messageId);
  }

  @Post()
  toggle(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) messageId: string,
    @Body() dto: ToggleReactionDto,
  ) {
    return this.reactionsService.toggle(user, messageId, dto.emoji);
  }
}
