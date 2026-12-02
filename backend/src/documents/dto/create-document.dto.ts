import {
  IsString,
  IsOptional,
  IsUUID,
  IsIn,
  IsBoolean,
  IsArray,
  IsNotEmpty,
  ArrayMaxSize,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateDocumentDto {
  @IsOptional()
  @IsUUID()
  canalId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  titre!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  // Si absent, le type est deduit du titre
  @IsOptional()
  @IsIn(['cours', 'exam', 'resume', 'exercice', 'autre'])
  typeFichier?: 'cours' | 'exam' | 'resume' | 'exercice' | 'autre';

  // Reference rendue par POST /documents/upload (pas d'URL libre)
  @IsString()
  @Matches(
    /^private:documents\/[0-9a-f-]{36}_[0-9a-f-]{36}\.(pdf|docx|pptx|xlsx|doc|ppt|xls|txt|jpg|png|webp)$/,
    {
      message:
        "Fichier invalide : téléversez-le d'abord via POST /documents/upload",
    },
  )
  fichier!: string;

  @IsOptional()
  @IsBoolean()
  estPublic?: boolean;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  subcategoryId?: string;

  @IsOptional()
  @IsUUID()
  dossierId?: string;

  // true: range le document dans un dossier par type et devine la categorie si absente
  @IsOptional()
  @IsBoolean()
  autoClasser?: boolean;

  @IsOptional()
  @IsIn(['public', 'restricted'])
  accessScope?: 'public' | 'restricted';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsIn(['L1', 'L2', 'L3', 'M1', 'M2'], { each: true })
  allowedNiveaux?: ('L1' | 'L2' | 'L3' | 'M1' | 'M2')[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  allowedFiliereIds?: string[];
}
