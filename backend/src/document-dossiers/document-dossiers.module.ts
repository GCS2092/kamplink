import { Module } from '@nestjs/common';
import { DocumentDossiersController } from './document-dossiers.controller';
import { DocumentDossiersService } from './document-dossiers.service';

@Module({
  controllers: [DocumentDossiersController],
  providers: [DocumentDossiersService],
  exports: [DocumentDossiersService],
})
export class DocumentDossiersModule {}
