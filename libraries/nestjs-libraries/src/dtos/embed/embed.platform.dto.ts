import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateEmbedOrganizationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @Matches(/^[a-zA-Z0-9:_-]+$/)
  novaOrganizationId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsBoolean()
  active: boolean;
}

export class CreateEmbedUserDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @Matches(/^[a-zA-Z0-9:_-]+$/)
  novaUserId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsBoolean()
  superAdmin?: boolean;
}

export class SetEmbedSuperAdminDto {
  @IsBoolean()
  superAdmin: boolean;
}

export class UpsertEmbedMemberDto {
  @IsUUID()
  userId: string;

  @IsIn(['SUPERADMIN', 'USER'])
  role: 'SUPERADMIN' | 'USER';
}

export class RemoveEmbedMemberDto {
  @IsUUID()
  userId: string;
}

export class ConsumeEmbedDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{20,200}$/)
  token: string;

  @IsUUID()
  organizationId: string;
}
