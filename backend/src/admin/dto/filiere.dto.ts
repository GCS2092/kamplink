import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateFiliereDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  nom!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  code?: string;
}

export class UpdateFiliereDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  nom?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  code?: string;

  @IsOptional()
  @IsBoolean()
  estActif?: boolean;
}