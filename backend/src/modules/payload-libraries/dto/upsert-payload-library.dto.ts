import { IsArray, IsBoolean, IsOptional, IsString, IsUUID } from 'class-validator';

export class UpsertPayloadLibraryDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  name: string;

  @IsString()
  category: string;

  @IsArray()
  payloads: unknown[];

  @IsOptional()
  @IsString()
  version?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
