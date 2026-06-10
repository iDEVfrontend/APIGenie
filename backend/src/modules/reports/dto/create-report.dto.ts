import { IsArray, IsIn, IsOptional, IsUUID } from 'class-validator';

export class CreateReportDto {
  @IsUUID()
  projectId: string;

  @IsOptional()
  @IsUUID()
  testRunId?: string;

  @IsIn(['html', 'pdf'])
  format: 'html' | 'pdf';

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  excludedEndpointIds?: string[];
}
