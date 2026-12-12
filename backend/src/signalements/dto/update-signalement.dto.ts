import { IsString, IsOptional, IsIn, IsBoolean } from 'class-validator';

export class UpdateSignalementDto {
  @IsOptional()
  @IsIn(['ouvert', 'en_cours', 'resolu', 'classe'])
  statut?: 'ouvert' | 'en_cours' | 'resolu' | 'classe';

  // true: masque aussi le message, le document ou l'offre signale
  @IsOptional()
  @IsBoolean()
  masquerContenu?: boolean;
}