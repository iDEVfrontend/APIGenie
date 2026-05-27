import { Body, Controller, Get, Header, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RequestUser } from '../../common/types/request-user.type';
import { RunTestDto } from './dto/run-test.dto';
import { TranslateBusinessRequirementsDto } from './dto/translate-business-requirements.dto';
import { TestingService } from './testing.service';

@Controller('testing')
@UseGuards(JwtAuthGuard)
export class TestingController {
  constructor(private readonly testingService: TestingService) {}

  @Post('run')
  run(@CurrentUser() user: RequestUser, @Body() dto: RunTestDto) {
    return this.testingService.run(dto.endpointId, user.sub);
  }

  @Get('readiness/:endpointId')
  readiness(@CurrentUser() user: RequestUser, @Param('endpointId') endpointId: string) {
    return this.testingService.readiness(endpointId, user.sub);
  }

  @Post('business-rules/translate')
  translateBusinessRequirements(@CurrentUser() user: RequestUser, @Body() dto: TranslateBusinessRequirementsDto) {
    return this.testingService.translateBusinessRequirements(dto.endpointId, user.sub, dto.requirements);
  }

  @Get('business-rules/ai-status')
  @Header('Cache-Control', 'no-store')
  businessRuleAiStatus() {
    return this.testingService.businessRuleAiStatus();
  }
}
