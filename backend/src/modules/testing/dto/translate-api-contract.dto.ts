import { IsString, MaxLength, MinLength } from 'class-validator';

export class TranslateApiContractDto {
  @IsString()
  endpointId: string;

  @IsString()
  @MinLength(20)
  @MaxLength(30000)
  contractText: string;
}
