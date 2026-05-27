import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class CreateReportDto {
  @IsUUID()
  projectId: string;

  @IsOptional()
  @IsUUID()
  testRunId?: string;

  @IsIn(['markdown', 'html', 'json'])
  format: 'markdown' | 'html' | 'json';
}
