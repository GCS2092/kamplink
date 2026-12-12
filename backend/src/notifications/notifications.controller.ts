import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query, ParseUUIDPipe } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import {
  RegisterDeviceTokenDto,
  UnregisterDeviceTokenDto,
} from './dto/device-token.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private notificationsService: NotificationsService) {}

  @Get()
  getMyNotifications(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.notificationsService.getMyNotifications(
      user.id,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get('unread-count')
  getUnreadCount(@CurrentUser() user: AuthUser) {
    return this.notificationsService.getUnreadCount(user.id);
  }

  // Enregistrer l'appareil pour recevoir les notifications push
  @Post('device-token')
  registerDeviceToken(@CurrentUser() user: AuthUser, @Body() dto: RegisterDeviceTokenDto) {
    return this.notificationsService.registerDeviceToken(
      user.id,
      dto.token,
      dto.plateforme,
    );
  }

  // A declarer AVANT @Delete(':id'), sinon "device-token" serait pris pour un id
  @Delete('device-token')
  unregisterDeviceToken(@CurrentUser() user: AuthUser, @Body() dto: UnregisterDeviceTokenDto) {
    return this.notificationsService.unregisterDeviceToken(
      user.id,
      dto.token,
    );
  }

  @Post('read-all')
  markAllAsRead(@CurrentUser() user: AuthUser) {
    return this.notificationsService.markAllAsRead(user.id);
  }

  @Post(':id/read')
  markAsRead(@Param('id', ParseUUIDPipe) notificationId: string, @CurrentUser() user: AuthUser) {
    return this.notificationsService.markAsRead(user.id, notificationId);
  }

  @Delete(':id')
  deleteNotification(@Param('id', ParseUUIDPipe) notificationId: string, @CurrentUser() user: AuthUser) {
    return this.notificationsService.deleteNotification(
      user.id,
      notificationId,
    );
  }

  @Delete()
  deleteAllNotifications(@CurrentUser() user: AuthUser) {
    return this.notificationsService.deleteAllNotifications(user.id);
  }
}
