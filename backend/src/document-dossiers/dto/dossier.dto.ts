import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateDossierDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nom!: string;

  @IsOptional()
  @IsUUID()
  parentId?: string;

  // Absent = dossier personnel; present = dossier du canal (moderateurs du canal)
  @IsOptional()
  @IsUUID()
  canalId?: string;
}

export class UpdateDossierDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nom?: string;

  // null = deplacer a la racine
  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}

export class MoveDocumentDto {
  // null = sortir du dossier (racine)
  @IsOptional()
  @IsUUID()
  dossierId?: string | null;
}

export class AutoClasserDto {
  @IsOptional()
  @IsUUID()
  canalId?: string;
}
