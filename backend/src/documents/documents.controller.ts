import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Query, ParseUUIDPipe } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentsService } from './documents.service';
import { VerifiedGuard } from '../common/guards/verified.guard';
import { Throttle } from '../redis/redis-throttler.decorator';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { MoveDocumentDto } from '../document-dossiers/dto/dossier.dto';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';

// Toutes les routes exigent d'etre connecte. Les droits de moderation (canal) sont verifies dans le service.
@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(private documentsService: DocumentsService) {}

  // Tri: sort = recent (defaut) | titre | populaire | taille; filtres: categoryId, dossierId (ou "racine"), type
  @Get('canal/:id')
  getDocumentsByCanal(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) canalId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('categoryId') categoryId?: string,
    @Query('dossierId') dossierId?: string,
    @Query('type') type?: string,
    @Query('sort') sort?: string,
  ) {
    return this.documentsService.getDocumentsByCanal(
      user,
      canalId,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
      categoryId,
      { dossierId, type, sort },
    );
  }

  @Get('user/me')
  getMyDocuments(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.documentsService.getDocumentsByUser(
      user.id,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get('search/global')
  searchDocuments(
    @Query('q') query: string,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.documentsService.searchDocuments(
      query,
      type,
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  // Etape 1: televerser (multipart, champ "file", 25 Mo); renvoie la reference + suggestions
  @Post('upload')
  @UseGuards(VerifiedGuard)
  @Throttle({ ttl: 60, limit: 20, blockDuration: 300 })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024, files: 1 },
    }),
  )
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file: any) {
    return this.documentsService.televerser(user, file);
  }

  @Get(':id/fichier')
  async telecharger(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: any) {
    const f = await this.documentsService.telecharger(user, id);
    res.set({
      'Content-Type': f.mime,
      'Content-Length': String(f.buffer.length),
      'Content-Disposition': `attachment; filename="document.${f.ext}"; filename*=UTF-8''${encodeURIComponent(f.nom)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(f.buffer);
  }

  @Get(':id')
  getDocumentById(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) documentId: string) {
    return this.documentsService.getDocumentById(user, documentId);
  }

  // Etape 2: creer le document avec la reference du fichier
  @Post()
  @UseGuards(VerifiedGuard)
  createDocument(@CurrentUser() user: AuthUser, @Body() dto: CreateDocumentDto) {
    return this.documentsService.createDocument(user, dto);
  }

  @Patch(':id/deplacer')
  deplacer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) documentId: string,
    @Body() dto: MoveDocumentDto,
  ) {
    return this.documentsService.deplacerDocument(
      user,
      documentId,
      dto.dossierId,
    );
  }

  // Renommer (titre), decrire, rendre prive
  @Patch(':id')
  updateDocument(
    @Param('id', ParseUUIDPipe) documentId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.documentsService.updateDocument(user.id, documentId, dto);
  }

  @Delete(':id')
  deleteDocument(@Param('id', ParseUUIDPipe) documentId: string, @CurrentUser() user: AuthUser) {
    return this.documentsService.deleteDocument(user.id, documentId);
  }

  @Post(':id/hide')
  hideDocument(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) documentId: string) {
    return this.documentsService.hideDocument(user, documentId);
  }

  @Post(':id/unhide')
  unhideDocument(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) documentId: string) {
    return this.documentsService.unhideDocument(user, documentId);
  }
}
