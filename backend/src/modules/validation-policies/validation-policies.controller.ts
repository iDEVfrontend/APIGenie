import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RequestUser } from '../../common/types/request-user.type';
import { UpsertValidationPolicyDto } from './dto/upsert-validation-policy.dto';
import { ValidationPoliciesService } from './validation-policies.service';

@Controller('validation-policies')
@UseGuards(JwtAuthGuard)
export class ValidationPoliciesController {
  constructor(private readonly service: ValidationPoliciesService) {}

  @Post()
  upsert(@CurrentUser() user: RequestUser, @Body() dto: UpsertValidationPolicyDto) {
    return this.service.upsert(user.sub, dto);
  }

  @Get()
  findByProject(@CurrentUser() user: RequestUser, @Query('projectId') projectId: string) {
    return this.service.findByProject(user.sub, projectId);
  }

  @Delete(':id')
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.service.remove(user.sub, id);
  }
}
