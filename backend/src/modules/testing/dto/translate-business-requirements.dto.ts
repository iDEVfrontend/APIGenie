import { IsString, MaxLength, MinLength } from 'class-validator';

export class TranslateBusinessRequirementsDto {
  @IsString()
  endpointId: string;

  @IsString()
  @MinLength(10)
  @MaxLength(6000)
  requirements: string;
}
