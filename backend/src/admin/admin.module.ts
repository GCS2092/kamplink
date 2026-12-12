import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { AdminReferentielController } from './admin-referentiel.controller';
import { AdminReferentielService } from './admin-referentiel.service';

@Module({
  imports: [PrismaModule],
  controllers: [AdminUsersController, AdminReferentielController],
  providers: [AdminUsersService, AdminReferentielService],
})
export class AdminModule {}