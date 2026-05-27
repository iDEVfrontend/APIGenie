import { IsOptional, IsString, IsUrl } from 'class-validator';

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  environment?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  baseUrl?: string;
}
