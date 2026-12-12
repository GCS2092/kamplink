import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateUniversiteDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  nom!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  ville!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  pays?: string;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string;
}

export class UpdateUniversiteDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  nom?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  ville?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  pays?: string;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string;

  @IsOptional()
  @IsBoolean()
  estActif?: boolean;
}