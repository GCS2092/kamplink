import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  UseGuards, ParseUUIDPipe, Query } from '@nestjs/common';
import { UsersService } from './users.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CreateProfileDto } from './dto/create-profile.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SubmitVerificationDto } from './dto/submit-verification.dto';
import { RejectVerificationDto } from './dto/reject-verification.dto';
import { BanUserDto } from './dto/ban-user.dto';
import { SetRoleDto } from './dto/set-role.dto';
import { Public } from '../common/decorators/public.decorator';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

// ─────────────────────────────────────────
// ROUTES PUBLIQUES (pas besoin d'être connecté)
// ─────────────────────────────────────────
@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  // Liste des universités — pour le formulaire d'inscription mobile
  @Public()
  @Get('universites')
  getUniversites() {
    return this.usersService.getUniversites();
  }

  // Filières d'une université — pour le formulaire d'inscription
  @Public()
  @Get('universites/:id/filieres')
  getFilieres(@Param('id') universiteId: string) {
    return this.usersService.getFilieresByUniversite(universiteId);
  }

  // Profil public d'un utilisateur (visible par tous)
  @Get(':id/public')
  getPublicProfile(@Param('id', ParseUUIDPipe) userId: string) {
    return this.usersService.getPublicProfile(userId);
  }

  // ─────────────────────────────────────────
  // ROUTES PROTÉGÉES (connecté requis)
  // ─────────────────────────────────────────

  // Mon profil complet
  @Get('me')
  getMyProfile(@CurrentUser() user: AuthUser) {
    return this.usersService.getProfile(user.id);
  }

  // Créer mon profil académique (après première connexion)
  @Post('me/profile')
  createProfile(@CurrentUser() user: AuthUser, @Body() dto: CreateProfileDto) {
    return this.usersService.createProfile(user.id, dto);
  }

  // Modifier mon profil
  @Patch('me/profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(user.id, dto);
  }

  // Soumettre ma carte étudiante pour vérification (UC-03)
  @Post('me/verification')
  submitVerification(@CurrentUser() user: AuthUser, @Body() dto: SubmitVerificationDto) {
    return this.usersService.submitVerification(user.id, dto);
  }

  // Voir le statut de ma vérification
  @Get('me/verification')
  getVerificationStatus(@CurrentUser() user: AuthUser) {
    return this.usersService.getVerificationStatus(user.id);
  }

  // ─────────────────────────────────────────
  // ROUTES ADMIN (role admin ou superadmin requis)
  // ─────────────────────────────────────────

  // Liste des demandes de vérification en attente (UC-23)
  @Get('admin/verifications')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  getPendingVerifications(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.usersService.getPendingVerifications(
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  // Approuver une vérification
  @Patch('admin/verifications/:id/approve')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  approveVerification(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.usersService.approveVerification(id, user.id);
  }

  // Rejeter une vérification avec motif
  @Patch('admin/verifications/:id/reject')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  rejectVerification(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: RejectVerificationDto,
  ) {
    return this.usersService.rejectVerification(
      id,
      user.id,
      dto.motifRejet,
    );
  }

  // Bannir un utilisateur (UC-24)
  @Patch('admin/:id/ban')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  banUser(
    @Param('id', ParseUUIDPipe) userId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BanUserDto,
  ) {
    return this.usersService.banUser(userId, user, dto.raison);
  }

  // Attribuer un rôle (superadmin uniquement)
  @Patch('admin/:id/role')
  @UseGuards(RolesGuard)
  @Roles('superadmin')
  setRole(
    @Param('id', ParseUUIDPipe) userId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SetRoleDto,
  ) {
    return this.usersService.setRole(userId, dto.role, user);
  }

  // Débannir un utilisateur
  @Patch('admin/:id/unban')
  @UseGuards(RolesGuard)
  @Roles('admin', 'superadmin')
  unbanUser(@Param('id', ParseUUIDPipe) userId: string, @CurrentUser() user: AuthUser) {
    return this.usersService.unbanUser(userId, user);
  }
}
