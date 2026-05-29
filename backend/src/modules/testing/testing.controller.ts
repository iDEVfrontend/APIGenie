import { Body, Controller, Delete, Get, Header, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RequestUser } from '../../common/types/request-user.type';
import { RunTestDto } from './dto/run-test.dto';
import { TranslateApiContractDto } from './dto/translate-api-contract.dto';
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

  @Get('latest/:endpointId')
  latest(@CurrentUser() user: RequestUser, @Param('endpointId') endpointId: string) {
    return this.testingService.latest(endpointId, user.sub);
  }

  @Delete('results/:endpointId')
  clearResults(@CurrentUser() user: RequestUser, @Param('endpointId') endpointId: string) {
    return this.testingService.clearResults(endpointId, user.sub);
  }

  @Get('readiness/:endpointId')
  readiness(@CurrentUser() user: RequestUser, @Param('endpointId') endpointId: string) {
    return this.testingService.readiness(endpointId, user.sub);
  }

  @Post('business-rules/translate')
  translateBusinessRequirements(@CurrentUser() user: RequestUser, @Body() dto: TranslateBusinessRequirementsDto) {
    return this.testingService.translateBusinessRequirements(dto.endpointId, user.sub, dto.requirements);
  }

  @Post('api-contract/translate')
  translateApiContract(@CurrentUser() user: RequestUser, @Body() dto: TranslateApiContractDto) {
    return this.testingService.translateApiContract(dto.endpointId, user.sub, dto.contractText);
  }

  @Get('business-rules/ai-status')
  @Header('Cache-Control', 'no-store')
  businessRuleAiStatus() {
    return this.testingService.businessRuleAiStatus();
  }
}
