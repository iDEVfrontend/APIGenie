import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { CurlParserService } from '../testing/scenario/curl-parser.service';
import { ParameterClassifierService } from '../testing/scenario/parameter-classifier.service';
import { ScenarioBuilderService } from '../testing/scenario/scenario-builder.service';
import { EndpointsController } from './endpoints.controller';
import { EndpointsService } from './endpoints.service';

@Module({
  imports: [AuthModule, ProjectsModule],
  controllers: [EndpointsController],
  providers: [EndpointsService, CurlParserService, ParameterClassifierService, ScenarioBuilderService, JwtAuthGuard],
  exports: [EndpointsService],
})
export class EndpointsModule {}
