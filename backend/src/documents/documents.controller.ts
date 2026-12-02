import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Request,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Query,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentsService } from './documents.service';
import { VerifiedGuard } from '../common/guards/verified.guard';
import { Throttle } from '../redis/redis-throttler.decorator';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { MoveDocumentDto } from '../document-dossiers/dto/dossier.dto';

// Toutes les routes exigent d'etre connecte. Les droits de moderation (canal) sont verifies dans le service.
@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(private documentsService: DocumentsService) {}

  // Tri: sort = recent (defaut) | titre | populaire | taille; filtres: categoryId, dossierId (ou "racine"), type
  @Get('canal/:id')
  getDocumentsByCanal(
    @Request() req,
    @Param('id') canalId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('categoryId') categoryId?: string,
    @Query('dossierId') dossierId?: string,
    @Query('type') type?: string,
    @Query('sort') sort?: string,
  ) {
    return this.documentsService.getDocumentsByCanal(
      req.user,
      canalId,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
      categoryId,
      { dossierId, type, sort },
    );
  }

  @Get('user/me')
  getMyDocuments(
    @Request() req,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.documentsService.getDocumentsByUser(
      req.user.id,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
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
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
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
  upload(@Request() req, @UploadedFile() file: any) {
    return this.documentsService.televerser(req.user, file);
  }

  @Get(':id/fichier')
  async telecharger(@Request() req, @Param('id') id: string, @Res() res: any) {
    const f = await this.documentsService.telecharger(req.user, id);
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
  getDocumentById(@Request() req, @Param('id') documentId: string) {
    return this.documentsService.getDocumentById(req.user, documentId);
  }

  // Etape 2: creer le document avec la reference du fichier
  @Post()
  @UseGuards(VerifiedGuard)
  createDocument(@Request() req, @Body() dto: CreateDocumentDto) {
    return this.documentsService.createDocument(req.user, dto);
  }

  @Patch(':id/deplacer')
  deplacer(
    @Request() req,
    @Param('id') documentId: string,
    @Body() dto: MoveDocumentDto,
  ) {
    return this.documentsService.deplacerDocument(
      req.user,
      documentId,
      dto.dossierId,
    );
  }

  // Renommer (titre), decrire, rendre prive
  @Patch(':id')
  updateDocument(
    @Param('id') documentId: string,
    @Request() req,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.documentsService.updateDocument(req.user.id, documentId, dto);
  }

  @Delete(':id')
  deleteDocument(@Param('id') documentId: string, @Request() req) {
    return this.documentsService.deleteDocument(req.user.id, documentId);
  }

  @Post(':id/hide')
  hideDocument(@Request() req, @Param('id') documentId: string) {
    return this.documentsService.hideDocument(req.user, documentId);
  }

  @Post(':id/unhide')
  unhideDocument(@Request() req, @Param('id') documentId: string) {
    return this.documentsService.unhideDocument(req.user, documentId);
  }
}
