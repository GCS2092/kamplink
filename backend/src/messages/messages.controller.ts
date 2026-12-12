import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Query, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { MessagesService } from './messages.service';
import { VerifiedGuard } from '../common/guards/verified.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';
import { VoteMessageDto } from './dto/vote-message.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

// Toutes les routes exigent d'etre connecte (le garde de classe s'execute avant RolesGuard)
@ApiTags('Messages')
@ApiBearerAuth()
@Controller('messages')
export class MessagesController {
  constructor(private messagesService: MessagesService) {}

  @Get('canal/:id')
  @ApiOperation({ summary: "Récupérer les messages d'un canal" })
  @ApiParam({ name: 'id', description: 'ID du canal' })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Numéro de page',
    example: '1',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Messages par page (max 100)',
    example: '50',
  })
  @ApiResponse({ status: 200, description: 'Liste des messages paginée' })
  @ApiResponse({ status: 403, description: 'Canal privé' })
  @ApiResponse({ status: 404, description: 'Canal introuvable' })
  getMessagesByCanal(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) canalId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.messagesService.getMessagesByCanal(
      user,
      canalId,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 50,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Récupérer un message par ID' })
  @ApiParam({ name: 'id', description: 'ID du message' })
  @ApiResponse({ status: 200, description: 'Message trouvé' })
  @ApiResponse({ status: 404, description: 'Message introuvable' })
  getMessageById(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) messageId: string) {
    return this.messagesService.getMessageById(user, messageId);
  }

  @Get(':id/reponses')
  getReponses(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) messageId: string) {
    return this.messagesService.getReponses(user, messageId);
  }

  @Get('canal/:id/search')
  searchMessages(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) canalId: string,
    @Query('q') query: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.messagesService.searchMessages(
      user,
      canalId,
      query,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Post()
  @UseGuards(VerifiedGuard)
  @ApiOperation({ summary: 'Créer un nouveau message' })
  @ApiResponse({ status: 201, description: 'Message créé' })
  @ApiResponse({ status: 401, description: 'Non authentifié' })
  @ApiResponse({ status: 403, description: 'Accès interdit au canal' })
  createMessage(@CurrentUser() user: AuthUser, @Body() dto: CreateMessageDto) {
    return this.messagesService.createMessage(user, dto);
  }

  @Patch(':id')
  updateMessage(
    @Param('id', ParseUUIDPipe) messageId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateMessageDto,
  ) {
    return this.messagesService.updateMessage(user, messageId, dto);
  }

  @Delete(':id')
  deleteMessage(@Param('id', ParseUUIDPipe) messageId: string, @CurrentUser() user: AuthUser) {
    return this.messagesService.deleteMessage(user, messageId);
  }

  @Post(':id/vote')
  @UseGuards(VerifiedGuard)
  voteMessage(
    @Param('id', ParseUUIDPipe) messageId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: VoteMessageDto,
  ) {
    return this.messagesService.voteMessage(user, messageId, dto.vote);
  }

  // Droits verifies dans le service: admin global ou moderateur/admin du canal
  @Post(':id/epingle')
  toggleEpingle(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) messageId: string) {
    return this.messagesService.toggleEpingle(user, messageId);
  }
}
