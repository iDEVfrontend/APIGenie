import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './modules/auth/auth.module';
import { DatabaseModule } from './database/prisma.module';
import { EndpointsModule } from './modules/endpoints/endpoints.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ReportsModule } from './modules/reports/reports.module';
import { TestingModule } from './modules/testing/testing.module';
import { UsersModule } from './modules/users/users.module';
import { AppController } from './app.controller';
import { ValidationPoliciesModule } from './modules/validation-policies/validation-policies.module';
import { PayloadLibrariesModule } from './modules/payload-libraries/payload-libraries.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AuthModule,
    UsersModule,
    ProjectsModule,
    EndpointsModule,
    TestingModule,
    ReportsModule,
    ValidationPoliciesModule,
    PayloadLibrariesModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
