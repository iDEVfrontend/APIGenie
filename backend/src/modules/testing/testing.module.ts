import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EndpointsModule } from '../endpoints/endpoints.module';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { HttpExecutorService } from './execution/http-executor.service';
import { SafetyPolicyService } from './execution/safety-policy.service';
import { PayloadLibraryService } from './payloads/payload-library.service';
import { PolicyResolverService } from './policies/policy-resolver.service';
import { CurlParserService } from './scenario/curl-parser.service';
import { ParameterClassifierService } from './scenario/parameter-classifier.service';
import { ScenarioBuilderService } from './scenario/scenario-builder.service';
import { TestingController } from './testing.controller';
import { TestingService } from './testing.service';
import { AuthenticationValidator } from './validators/authentication.validator';
import { AuthorizationValidator } from './validators/authorization.validator';
import { BaselineValidator } from './validators/baseline.validator';
import { DataProtectionValidator } from './validators/data-protection.validator';
import { InjectionValidator } from './validators/injection.validator';
import { InputValidationValidator } from './validators/input-validation.validator';
import { MethodValidator } from './validators/method.validator';
import { SecurityHeaderValidator } from './validators/security-header.validator';
import { RateLimitValidator } from './validators/rate-limit.validator';
import { FunctionalResponseValidator } from './validators/functional-response.validator';
import { JwtHardeningValidator } from './validators/jwt-hardening.validator';
import { RequiredFieldsValidator } from './validators/required-fields.validator';
import { CorsPreflightValidator } from './validators/cors-preflight.validator';
import { ContentNegotiationValidator } from './validators/content-negotiation.validator';
import { PerformanceStabilityValidator } from './validators/performance-stability.validator';
import { AbuseProbesValidator } from './validators/abuse-probes.validator';
import { SessionSecurityValidator } from './validators/session-security.validator';
import { TransportSecurityValidator } from './validators/transport-security.validator';
import { GraphqlValidator } from './validators/graphql.validator';
import { ResourceConsumptionValidator } from './validators/resource-consumption.validator';
import { PromptInjectionValidator } from './validators/prompt-injection.validator';
import { BusinessRuleValidator } from './validators/business-rule.validator';
import { PaginationValidator } from './validators/pagination.validator';
import { PerformanceBudgetValidator } from './validators/performance-budget.validator';
import { PerformanceConcurrencyValidator } from './validators/performance-concurrency.validator';

@Module({
  imports: [AuthModule, EndpointsModule, AiModule],
  controllers: [TestingController],
  providers: [
    TestingService,
    CurlParserService,
    ParameterClassifierService,
    ScenarioBuilderService,
    PayloadLibraryService,
    PolicyResolverService,
    HttpExecutorService,
    SafetyPolicyService,
    BaselineValidator,
    AuthenticationValidator,
    AuthorizationValidator,
    InputValidationValidator,
    MethodValidator,
    SecurityHeaderValidator,
    RateLimitValidator,
    FunctionalResponseValidator,
    JwtHardeningValidator,
    RequiredFieldsValidator,
    CorsPreflightValidator,
    ContentNegotiationValidator,
    PerformanceStabilityValidator,
    AbuseProbesValidator,
    SessionSecurityValidator,
    TransportSecurityValidator,
    GraphqlValidator,
    ResourceConsumptionValidator,
    PromptInjectionValidator,
    BusinessRuleValidator,
    PaginationValidator,
    PerformanceBudgetValidator,
    PerformanceConcurrencyValidator,
    InjectionValidator,
    DataProtectionValidator,
    JwtAuthGuard,
  ],
  exports: [TestingService],
})
export class TestingModule {}
