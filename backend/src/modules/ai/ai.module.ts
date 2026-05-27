import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { RedactionService } from './redaction.service';

@Module({
  providers: [AiService, RedactionService],
  exports: [AiService, RedactionService],
})
export class AiModule {}
