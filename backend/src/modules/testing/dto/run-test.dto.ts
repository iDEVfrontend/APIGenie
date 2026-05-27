import { IsUUID } from 'class-validator';

export class RunTestDto {
  @IsUUID()
  endpointId: string;
}
