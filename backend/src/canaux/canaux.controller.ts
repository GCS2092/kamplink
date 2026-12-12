import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { CanauxService } from './canaux.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateCanalDto } from './dto/create-canal.dto';
import { UpdateCanalDto } from './dto/update-canal.dto';
import { SetCanalMemberRoleDto } from './dto/set-member-role.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

// Les droits fins (moderateur/admin de canal) sont verifies dans le service
@ApiTags('canaux')
@ApiBearerAuth()
@Controller('canaux')
export class CanauxController {
  constructor(private canauxService: CanauxService) {}

  @Get('espace/:id')
  getCanauxByEspace(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) espaceId: string) {
    return this.canauxService.getCanauxByEspace(user, espaceId);
  }

  @Get(':id/membres')
  getCanalMembers(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) canalId: string) {
    return this.canauxService.getCanalMembers(user, canalId);
  }

  @Get(':id')
  getCanalById(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) canalId: string) {
    return this.canauxService.getCanalById(user, canalId);
  }

  @Post(':id/join')
  joinCanal(@Param('id', ParseUUIDPipe) canalId: string, @CurrentUser() user: AuthUser) {
    return this.canauxService.joinCanal(user.id, canalId);
  }

  @Post(':id/leave')
  leaveCanal(@Param('id', ParseUUIDPipe) canalId: string, @CurrentUser() user: AuthUser) {
    return this.canauxService.leaveCanal(user.id, canalId);
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin', 'delegate')
  createCanal(@CurrentUser() user: AuthUser, @Body() dto: CreateCanalDto) {
    return this.canauxService.createCanal(user, dto);
  }

  @Patch(':id/membres/:userId/role')
  setMemberRole(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) canalId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: SetCanalMemberRoleDto,
  ) {
    return this.canauxService.setMemberRole(
      user,
      canalId,
      userId,
      dto.role,
    );
  }

  @Patch(':id')
  updateCanal(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) canalId: string,
    @Body() dto: UpdateCanalDto,
  ) {
    return this.canauxService.updateCanal(user, canalId, dto);
  }

  @Delete(':id')
  deleteCanal(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) canalId: string) {
    return this.canauxService.deleteCanal(user, canalId);
  }
}
