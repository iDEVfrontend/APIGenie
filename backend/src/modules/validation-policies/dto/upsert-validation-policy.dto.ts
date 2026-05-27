import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

export class UpsertValidationPolicyDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsUUID()
  endpointId?: string;

  @IsString()
  name: string;

  @IsIn(['system', 'project', 'endpoint'])
  scope: string;

  @IsObject()
  rules: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
