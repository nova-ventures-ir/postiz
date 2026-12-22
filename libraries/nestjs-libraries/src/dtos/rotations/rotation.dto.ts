import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class RotationIntegrationDto {
  @IsString()
  @IsDefined()
  id: string;
}

export class RotationItemDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  sourcePostId?: string;
}

export class RotationDto {
  @IsString()
  @IsDefined()
  @MinLength(1)
  name: string;

  @IsBoolean()
  @IsDefined()
  active: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  days: number[];

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, { each: true })
  times: string[];

  @IsOptional()
  @IsString()
  timezoneName?: string;

  @IsArray()
  @ArrayMinSize(1)
  @Type(() => RotationIntegrationDto)
  @ValidateNested({ each: true })
  integrations: RotationIntegrationDto[];

  @IsArray()
  @ArrayMinSize(1)
  @Type(() => RotationItemDto)
  @ValidateNested({ each: true })
  items: RotationItemDto[];
}

export class RotationOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  ids: string[];
}

export class RotationUpcomingQueryDto {
  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsString()
  customer?: string;
}

export class RotationPostsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  cursor?: number;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsString()
  exclude?: string;
}
