import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { ValidationPoliciesController } from './validation-policies.controller';
import { ValidationPoliciesService } from './validation-policies.service';

@Module({
  imports: [AuthModule, ProjectsModule],
  controllers: [ValidationPoliciesController],
  providers: [ValidationPoliciesService, JwtAuthGuard],
})
export class ValidationPoliciesModule {}
