import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AiService } from '../ai/ai.service';
import { EndpointsService } from '../endpoints/endpoints.service';
import { HttpExecutorService } from './execution/http-executor.service';
import { SafetyPolicyService } from './execution/safety-policy.service';
import { PolicyResolverService } from './policies/policy-resolver.service';
import { CurlParserService } from './scenario/curl-parser.service';
import { ScenarioBuilderService } from './scenario/scenario-builder.service';
import { ApiScenario, TestCase, TestExecutionResult, ValidationContext } from './types/testing.types';
import { AuthenticationValidator } from './validators/authentication.validator';
import { AuthorizationValidator } from './validators/authorization.validator';
import { BaselineValidator } from './validators/baseline.validator';
import { DataProtectionValidator } from './validators/data-protection.validator';
import { InjectionValidator } from './validators/injection.validator';
import { InputValidationValidator } from './validators/input-validation.validator';
import { MethodValidator } from './validators/method.validator';
import { SecurityHeaderValidator } from './validators/security-header.validator';
import { RateLimitValidator } from './validators/rate-limit.validator';
import { Validator } from './validators/validator.interface';
import { FunctionalResponseValidator } from './validators/functional-response.validator';
import { JwtHardeningValidator } from './validators/jwt-hardening.validator';
import { RequiredFieldsValidator } from './validators/required-fields.validator';
import { CorsPreflightValidator } from './validators/cors-preflight.validator';
import { ContentNegotiationValidator } from './validators/content-negotiation.validator';
import { PerformanceStabilityValidator } from './validators/performance-stability.validator';
import { AbuseProbesValidator } from './validators/abuse-probes.validator';
import { defaultValidationPolicy, EffectiveValidationPolicy } from '../../config/validation.config';
import { SessionSecurityValidator } from './validators/session-security.validator';
import { TransportSecurityValidator } from './validators/transport-security.validator';
import { GraphqlValidator } from './validators/graphql.validator';
import { ResourceConsumptionValidator } from './validators/resource-consumption.validator';
import { PromptInjectionValidator } from './validators/prompt-injection.validator';
import { BusinessRuleValidator } from './validators/business-rule.validator';
import { PaginationValidator } from './validators/pagination.validator';
import { PerformanceBudgetValidator } from './validators/performance-budget.validator';
import { PerformanceConcurrencyValidator } from './validators/performance-concurrency.validator';

@Injectable()
export class TestingService {
  private readonly generators: Validator[];
  private readonly analyzersByType: Map<string, Validator>;
  private readonly projectAuthCache = new Map<
    string,
    {
      token: string;
      header: string;
      prefix: string;
      expiresAtMs: number | null;
      setupKey: string;
    }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly endpointsService: EndpointsService,
    private readonly policyResolver: PolicyResolverService,
    private readonly safetyPolicy: SafetyPolicyService,
    private readonly executor: HttpExecutorService,
    private readonly aiService: AiService,
    private readonly curlParser: CurlParserService,
    private readonly scenarioBuilder: ScenarioBuilderService,
    baseline: BaselineValidator,
    authentication: AuthenticationValidator,
    authorization: AuthorizationValidator,
    inputValidation: InputValidationValidator,
    method: MethodValidator,
    securityHeader: SecurityHeaderValidator,
    rateLimit: RateLimitValidator,
    functionalResponse: FunctionalResponseValidator,
    jwtHardening: JwtHardeningValidator,
    requiredFields: RequiredFieldsValidator,
    corsPreflight: CorsPreflightValidator,
    contentNegotiation: ContentNegotiationValidator,
    graphql: GraphqlValidator,
    promptInjection: PromptInjectionValidator,
    resourceConsumption: ResourceConsumptionValidator,
    businessRule: BusinessRuleValidator,
    pagination: PaginationValidator,
    performanceBudget: PerformanceBudgetValidator,
    performanceConcurrency: PerformanceConcurrencyValidator,
    performanceStability: PerformanceStabilityValidator,
    sessionSecurity: SessionSecurityValidator,
    transportSecurity: TransportSecurityValidator,
    abuseProbes: AbuseProbesValidator,
    injection: InjectionValidator,
    dataProtection: DataProtectionValidator,
  ) {
    this.generators = [
      baseline,
      authentication,
      jwtHardening,
      authorization,
      requiredFields,
      inputValidation,
      method,
      injection,
      abuseProbes,
      corsPreflight,
      contentNegotiation,
      graphql,
      promptInjection,
      resourceConsumption,
      businessRule,
      rateLimit,
      performanceConcurrency,
      performanceStability,
    ];
    this.analyzersByType = new Map(this.generators.map((validator) => [validator.name, validator]));
    this.securityHeader = securityHeader;
    this.dataProtection = dataProtection;
    this.rateLimit = rateLimit;
    this.functionalResponse = functionalResponse;
    this.performanceStability = performanceStability;
    this.performanceConcurrency = performanceConcurrency;
    this.sessionSecurity = sessionSecurity;
    this.transportSecurity = transportSecurity;
    this.businessRule = businessRule;
    this.pagination = pagination;
    this.performanceBudget = performanceBudget;
  }

  private readonly rateLimit: RateLimitValidator;
  private readonly securityHeader: SecurityHeaderValidator;
  private readonly dataProtection: DataProtectionValidator;
  private readonly functionalResponse: FunctionalResponseValidator;
  private readonly performanceStability: PerformanceStabilityValidator;
  private readonly performanceConcurrency: PerformanceConcurrencyValidator;
  private readonly sessionSecurity: SessionSecurityValidator;
  private readonly transportSecurity: TransportSecurityValidator;
  private readonly businessRule: BusinessRuleValidator;
  private readonly pagination: PaginationValidator;
  private readonly performanceBudget: PerformanceBudgetValidator;

  async run(endpointId: string, userId: string) {
    const endpoint = await this.endpointsService.findOwned(endpointId, userId);
    const request = await this.resolveEndpointRequest(endpoint);
    const policyRecord = await this.activePolicy(endpointId, endpoint.projectId);
    let policy = this.policyResolver.resolve(policyRecord?.rules);
    policy = this.applyEndpointProfile(policy, request.scenario);
    let authDecision = await this.applyAuthSetup(request.headers, policy, request.scenario, endpoint.projectId);
    request.headers = authDecision.headers;
    await this.safetyPolicy.assertTargetAllowed(request.url, policy);

    const context: ValidationContext = {
      endpointId,
      method: request.method,
      url: request.url,
      headers: request.headers,
      queryParams: request.queryParams,
      body: request.body,
      scenario: request.scenario,
      policy,
    };
    await this.detectOptionalBearerAuth(context, policy.requestTimeoutMs);
    const aiSuggestions = await this.withTimeout(
      this.aiService.suggestScenarioDefaults({
        method: request.method,
        url: request.url,
        scenario: request.scenario,
        policy,
      }),
      5000,
      null,
    );

    let generated = this.generators.flatMap((validator) => validator.generate(context));
    let testCases = this.withDecisionTrace(this.safetyPolicy.apply(generated, policy), policyRecord, authDecision.trace);
    let coverage = this.coverageSummary(generated, testCases, context, policy);
    const started = Date.now();
    let results = (await this.executeValidationPlan(testCases, policy.requestTimeoutMs, policy.executionConcurrency, policy)).map((result) =>
      this.businessRule.finalize(result),
    );
    if (this.shouldRetryWithFreshAuth(results, policy, request.scenario)) {
      authDecision = await this.applyAuthSetup(request.headers, policy, request.scenario, endpoint.projectId, true);
      request.headers = authDecision.headers;
      context.headers = request.headers;
      generated = this.generators.flatMap((validator) => validator.generate(context));
      testCases = this.withDecisionTrace(this.safetyPolicy.apply(generated, policy), policyRecord, authDecision.trace);
      coverage = this.coverageSummary(generated, testCases, context, policy);
      results = (await this.executeValidationPlan(testCases, policy.requestTimeoutMs, policy.executionConcurrency, policy)).map((result) =>
        this.businessRule.finalize(result),
      );
    }

    const testRun = await this.prisma.testRun.create({
      data: {
        endpointId,
        status: 'running',
        totalTests: testCases.length,
        startedAt: new Date(),
        effectivePolicy: policy as unknown as Prisma.InputJsonValue,
        aiSuggestions: {
          scenarioDefaults: aiSuggestions,
          coverage,
          explainability: this.runExplainability(policyRecord, authDecision.trace, testCases),
        } as Prisma.InputJsonValue,
      },
    });

    const createdResults = [];
    for (const result of results) {
      createdResults.push(
        await this.prisma.testResult.create({
          data: {
            testRunId: testRun.id,
            testType: result.testCase.type,
            scenario: result.testCase.scenario,
            status: result.status,
            responseCode: result.responseCode,
            responseTime: result.responseTime,
            evidence: result.evidence,
            requestSnapshot: this.sanitizeRequest(result.testCase) as Prisma.InputJsonValue,
            responseSnapshot: this.sanitizeResponse(result.responseSnapshot) as Prisma.InputJsonValue,
          },
        }),
      );
    }

    const findingKeys = new Set<string>();
    for (const [index, result] of results.entries()) {
      if (result.status === 'blocked') continue;
      const owningValidator = this.analyzersByType.get(result.testCase.type);
      const findingDrafts = [
        ...(owningValidator?.validate(result) ?? []),
        ...this.functionalResponse.validate(result),
        ...this.pagination.validate(result),
        ...this.dataProtection.validate(result),
      ];
      for (const finding of findingDrafts) {
        const calibratedFinding = this.calibrateFindingSeverity(finding, result);
        const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
        if (findingKeys.has(key)) continue;
        findingKeys.add(key);
        await this.prisma.finding.create({
          data: {
            testRunId: testRun.id,
            testResultId: createdResults[index].id,
            issue: calibratedFinding.issue,
            severity: calibratedFinding.severity,
            evidence: calibratedFinding.evidence,
            impact: calibratedFinding.impact,
            recommendation: calibratedFinding.recommendation,
            details: this.findingDetails(calibratedFinding, result) as Prisma.InputJsonValue,
            affectedEndpoint: request.url,
            scenario: calibratedFinding.scenario,
          },
        });
      }
    }
    for (const finding of await this.schemaFindings(endpointId, testRun.id, results, policy)) {
      const calibratedFinding = this.calibrateFindingSeverity(finding.finding, finding.result);
      const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
      if (findingKeys.has(key)) continue;
      findingKeys.add(key);
      await this.prisma.finding.create({
        data: {
          testRunId: testRun.id,
          testResultId: createdResults[finding.resultIndex]?.id,
          issue: calibratedFinding.issue,
          severity: calibratedFinding.severity,
          evidence: calibratedFinding.evidence,
          impact: calibratedFinding.impact,
          recommendation: calibratedFinding.recommendation,
          details: this.findingDetails(calibratedFinding, finding.result) as Prisma.InputJsonValue,
          affectedEndpoint: request.url,
          scenario: calibratedFinding.scenario,
        },
      });
    }
    for (const finding of this.securityHeader.summarize(results)) {
      const calibratedFinding = this.calibrateFindingSeverity(finding);
      const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
      if (findingKeys.has(key)) continue;
      findingKeys.add(key);
      await this.prisma.finding.create({
        data: {
          testRunId: testRun.id,
          issue: calibratedFinding.issue,
          severity: calibratedFinding.severity,
          evidence: calibratedFinding.evidence,
          impact: calibratedFinding.impact,
          recommendation: calibratedFinding.recommendation,
          details: this.findingDetails(calibratedFinding) as Prisma.InputJsonValue,
          affectedEndpoint: request.url,
          scenario: calibratedFinding.scenario,
        },
      });
    }
    for (const finding of this.functionalResponse.summarize(results, policy.responseTimeThresholdMs)) {
      const calibratedFinding = this.calibrateFindingSeverity(finding);
      const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
      if (findingKeys.has(key)) continue;
      findingKeys.add(key);
      await this.prisma.finding.create({
        data: {
          testRunId: testRun.id,
          issue: calibratedFinding.issue,
          severity: calibratedFinding.severity,
          evidence: calibratedFinding.evidence,
          impact: calibratedFinding.impact,
          recommendation: calibratedFinding.recommendation,
          details: this.findingDetails(calibratedFinding) as Prisma.InputJsonValue,
          affectedEndpoint: request.url,
          scenario: calibratedFinding.scenario,
        },
      });
    }
    for (const finding of this.rateLimit.summarize(results)) {
      const calibratedFinding = this.calibrateFindingSeverity(finding);
      const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
      if (findingKeys.has(key)) continue;
      findingKeys.add(key);
      await this.prisma.finding.create({
        data: {
          testRunId: testRun.id,
          issue: calibratedFinding.issue,
          severity: calibratedFinding.severity,
          evidence: calibratedFinding.evidence,
          impact: calibratedFinding.impact,
          recommendation: calibratedFinding.recommendation,
          details: this.findingDetails(calibratedFinding) as Prisma.InputJsonValue,
          affectedEndpoint: request.url,
          scenario: calibratedFinding.scenario,
        },
      });
    }
    for (const finding of this.performanceStability.summarize(results, policy.responseTimeThresholdMs)) {
      const calibratedFinding = this.calibrateFindingSeverity(finding);
      const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
      if (findingKeys.has(key)) continue;
      findingKeys.add(key);
      await this.prisma.finding.create({
        data: {
          testRunId: testRun.id,
          issue: calibratedFinding.issue,
          severity: calibratedFinding.severity,
          evidence: calibratedFinding.evidence,
          impact: calibratedFinding.impact,
          recommendation: calibratedFinding.recommendation,
          details: this.findingDetails(calibratedFinding) as Prisma.InputJsonValue,
          affectedEndpoint: request.url,
          scenario: calibratedFinding.scenario,
        },
      });
    }
    for (const finding of this.performanceConcurrency.summarize(results, policy.responseTimeThresholdMs)) {
      const calibratedFinding = this.calibrateFindingSeverity(finding);
      const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
      if (findingKeys.has(key)) continue;
      findingKeys.add(key);
      await this.prisma.finding.create({
        data: {
          testRunId: testRun.id,
          issue: calibratedFinding.issue,
          severity: calibratedFinding.severity,
          evidence: calibratedFinding.evidence,
          impact: calibratedFinding.impact,
          recommendation: calibratedFinding.recommendation,
          details: this.findingDetails(calibratedFinding) as Prisma.InputJsonValue,
          affectedEndpoint: request.url,
          scenario: calibratedFinding.scenario,
        },
      });
    }
    for (const finding of this.performanceBudget.summarize(results, policy)) {
      const calibratedFinding = this.calibrateFindingSeverity(finding);
      const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
      if (findingKeys.has(key)) continue;
      findingKeys.add(key);
      await this.prisma.finding.create({
        data: {
          testRunId: testRun.id,
          issue: calibratedFinding.issue,
          severity: calibratedFinding.severity,
          evidence: calibratedFinding.evidence,
          impact: calibratedFinding.impact,
          recommendation: calibratedFinding.recommendation,
          details: this.findingDetails(calibratedFinding) as Prisma.InputJsonValue,
          affectedEndpoint: request.url,
          scenario: calibratedFinding.scenario,
        },
      });
    }
    for (const finding of [...this.sessionSecurity.summarize(results), ...this.transportSecurity.summarize(results)]) {
      const calibratedFinding = this.calibrateFindingSeverity(finding);
      const key = this.findingKey(calibratedFinding.issue, calibratedFinding.severity);
      if (findingKeys.has(key)) continue;
      findingKeys.add(key);
      await this.prisma.finding.create({
        data: {
          testRunId: testRun.id,
          issue: calibratedFinding.issue,
          severity: calibratedFinding.severity,
          evidence: calibratedFinding.evidence,
          impact: calibratedFinding.impact,
          recommendation: calibratedFinding.recommendation,
          details: this.findingDetails(calibratedFinding) as Prisma.InputJsonValue,
          affectedEndpoint: request.url,
          scenario: calibratedFinding.scenario,
        },
      });
    }

    await this.applyAiFindingReviews(testRun.id, request, results);

    const passed = results.filter((result) => result.status === 'passed').length;
    const failed = results.filter((result) => ['failed', 'error'].includes(result.status)).length;
    return this.prisma.testRun.update({
      where: { id: testRun.id },
      data: {
        status: failed > 0 ? 'completed_with_findings' : 'passed',
        passedTests: passed,
        failedTests: failed,
        durationMs: Date.now() - started,
        executedAt: new Date(),
      },
      include: { results: true, findings: true },
    });
  }

  async latest(endpointId: string, userId: string) {
    await this.endpointsService.findOwned(endpointId, userId);
    return this.prisma.testRun.findFirst({
      where: { endpointId },
      orderBy: [{ executedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        results: { orderBy: { createdAt: 'asc' } },
        findings: { orderBy: { createdAt: 'asc' } },
      },
    });
  }

  async clearResults(endpointId: string, userId: string) {
    await this.endpointsService.findOwned(endpointId, userId);
    const deleted = await this.prisma.testRun.deleteMany({ where: { endpointId } });
    return { endpointId, deleted: deleted.count };
  }

  async readiness(endpointId: string, userId: string) {
    const endpoint = await this.endpointsService.findOwned(endpointId, userId);
    const request = await this.resolveEndpointRequest(endpoint);
    const policyRecord = await this.activePolicy(endpointId, endpoint.projectId);
    let policy = this.policyResolver.resolve(policyRecord?.rules);
    policy = this.applyEndpointProfile(policy, request.scenario);
    let safety: { status: 'passed' | 'failed'; message: string };
    try {
      await this.safetyPolicy.assertTargetAllowed(request.url, policy);
      safety = { status: 'passed', message: 'Target is allowed by the active policy.' };
    } catch (caught) {
      safety = { status: 'failed', message: caught instanceof Error ? caught.message : 'Target safety check failed.' };
    }

    return {
      endpointId,
      method: request.method,
      url: request.url,
      authRequired: request.scenario.authRequired ?? null,
      authType: request.scenario.authType ?? null,
      endpointType: request.scenario.endpointType,
      endpointProfile: request.scenario.endpointProfile,
      contentType: request.scenario.contentType ?? null,
      parsedFields: request.scenario.parameters.map((parameter) => ({
        name: parameter.name,
        location: parameter.location,
        category: parameter.category,
        valueShape: parameter.valueShape,
      })),
      policy: {
        source: policyRecord ? 'active_policy' : 'default_policy',
        id: policyRecord?.id ?? null,
        expectedSuccessStatuses: policy.expectedSuccessStatuses,
        expectedAuthFailureStatuses: policy.expectedAuthFailureStatuses,
        expectedAuthorizationFailureStatuses: policy.expectedAuthorizationFailureStatuses,
        expectedValidationFailureStatuses: policy.expectedValidationFailureStatuses,
        maxRequestsPerRun: policy.maxRequestsPerRun,
        requestTimeoutMs: policy.requestTimeoutMs,
        destructiveMethodsAllowed: policy.destructiveMethodsAllowed,
        responseSchema: policy.responseSchema,
      },
      checks: [
        { name: 'cURL/request parsing', status: 'passed', message: 'Request parsed into method, URL, headers, body, and scenario model.' },
        safety,
        {
          name: 'baseline readiness',
          status: safety.status,
          message:
            safety.status === 'passed'
              ? 'Baseline can be attempted. Deeper tests will run only after baseline succeeds.'
              : 'Baseline will not run until target safety policy passes.',
        },
      ],
    };
  }

  private async activePolicy(endpointId: string, projectId: string) {
    const endpointPolicy = await this.prisma.validationPolicy.findFirst({
      where: { isActive: true, endpointId },
      orderBy: { updatedAt: 'desc' },
    });
    const projectPolicy = await this.prisma.validationPolicy.findFirst({
      where: { isActive: true, projectId, endpointId: null },
      orderBy: { updatedAt: 'desc' },
    });
    if (!endpointPolicy) {
      return projectPolicy
        ? {
            ...projectPolicy,
            policyTrace: {
              source: 'Project policy',
              projectPolicyApplied: true,
              requestPolicyApplied: false,
            },
          }
        : null;
    }
    if (!projectPolicy) {
      return {
        ...endpointPolicy,
        policyTrace: {
          source: 'Request policy',
          projectPolicyApplied: false,
          requestPolicyApplied: true,
        },
      };
    }

    return {
      ...endpointPolicy,
      rules: this.mergePolicyRules(projectPolicy.rules, endpointPolicy.rules),
      policyTrace: {
        source: 'Request policy merged with project policy',
        projectPolicyApplied: true,
        requestPolicyApplied: true,
      },
    };
  }

  private mergePolicyRules(projectRulesValue: Prisma.JsonValue | null, endpointRulesValue: Prisma.JsonValue | null): Prisma.JsonObject {
    const projectRules = this.asJsonObject(projectRulesValue);
    const endpointRules = this.asJsonObject(endpointRulesValue);
    return {
      ...projectRules,
      ...endpointRules,
      authSetup: this.mergeProjectAuthSetup(projectRules.authSetup, endpointRules.authSetup),
      performanceBudget: this.mergeObject(projectRules.performanceBudget, endpointRules.performanceBudget),
      performanceChecks: this.mergeObject(projectRules.performanceChecks, endpointRules.performanceChecks),
      realisticTestData: this.mergeRealisticTestData(projectRules.realisticTestData, endpointRules.realisticTestData),
      requestSchema: this.mergeObject(projectRules.requestSchema, endpointRules.requestSchema),
      responseSchema: this.mergeObject(projectRules.responseSchema, endpointRules.responseSchema),
      headerRecoveryHints: endpointRules.headerRecoveryHints ?? projectRules.headerRecoveryHints,
      businessRules: endpointRules.businessRules ?? projectRules.businessRules,
    };
  }

  private mergeProjectAuthSetup(projectAuth: unknown, endpointAuth: unknown): Prisma.JsonValue {
    const projectSetup = this.asJsonObject(projectAuth);
    if (Object.keys(projectSetup).length > 0) return projectSetup;
    return this.toJsonValue(endpointAuth);
  }

  private mergeRealisticTestData(projectValue: unknown, endpointValue: unknown): Prisma.JsonObject {
    const projectData = this.asJsonObject(projectValue);
    const endpointData = this.asJsonObject(endpointValue);
    return {
      ...projectData,
      ...endpointData,
      alternateValues: this.mergeObject(projectData.alternateValues, endpointData.alternateValues),
    };
  }

  private mergeObject(base: unknown, override: unknown): Prisma.JsonObject {
    return { ...this.asJsonObject(base), ...this.asJsonObject(override) };
  }

  private asJsonObject(value: unknown): Prisma.JsonObject {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return value as Prisma.JsonObject;
  }

  private toJsonValue(value: unknown): Prisma.JsonValue {
    if (value === undefined) return null;
    return value as Prisma.JsonValue;
  }

  private coverageSummary(
    generated: TestCase[],
    selected: TestCase[],
    context: ValidationContext,
    policy: EffectiveValidationPolicy,
  ) {
    const selectedTypes = new Set(selected.map((testCase) => testCase.type));
    const generatedTypes = new Set(generated.map((testCase) => testCase.type));
    const items = [
      {
        area: 'Baseline',
        status: selectedTypes.has('baseline') ? 'tested' : 'skipped',
        reason: selectedTypes.has('baseline') ? 'Original request baseline is included.' : 'No baseline test generated.',
      },
      {
        area: 'Authentication',
        status: selectedTypes.has('authentication') || selectedTypes.has('jwt_hardening') ? 'tested' : 'skipped',
        reason:
          selectedTypes.has('authentication') || selectedTypes.has('jwt_hardening')
            ? 'Auth/JWT probes are included.'
            : 'No required bearer/API-key auth scenario was detected, or endpoint appears public.',
      },
      {
        area: 'Authorization / IDOR',
        status: selectedTypes.has('authorization') ? 'tested' : 'needs_policy_data',
        reason: selectedTypes.has('authorization')
          ? 'Tenant/resource/role fields were detected and tampering probes are included.'
          : 'No tenant, resource-owner, role, or account identifier fields were detected. Add realistic alternate values and schema/policy data for stronger IDOR coverage.',
      },
      {
        area: 'Input validation',
        status: selectedTypes.has('required_fields') || selectedTypes.has('input_validation') ? 'tested' : 'skipped',
        reason:
          selectedTypes.has('required_fields') || selectedTypes.has('input_validation')
            ? 'Required-field or invalid-input probes are included.'
            : 'No safe mutable request parameters were detected.',
      },
      {
        area: 'Pagination',
        status: context.method === 'GET' ? 'tested' : 'skipped',
        reason:
          context.method === 'GET'
            ? 'Successful GET baseline responses are inspected for pagination metadata and consistency.'
            : 'Pagination response checks currently apply to GET/list-style endpoints.',
      },
      {
        area: 'Performance budget',
        status: policy.performanceBudget ? 'tested' : 'skipped',
        reason: policy.performanceBudget
          ? 'Baseline latency, response size, warm-probe variance, and controlled concurrency samples are compared with the active performance budget.'
          : 'No performance budget is configured.',
      },
      {
        area: 'Business requirements',
        status: selectedTypes.has('business_rule') ? 'tested' : 'skipped',
        reason: selectedTypes.has('business_rule')
          ? 'Approved business rules are included in this run.'
          : 'No enabled business rules were saved in the active validation policy.',
      },
      {
        area: 'Request limit',
        status: generated.length > selected.length ? 'partial' : 'tested',
        reason:
          generated.length > selected.length
            ? `${selected.length} of ${generated.length} generated checks selected by maxRequestsPerRun=${policy.maxRequestsPerRun}.`
            : 'All generated checks are included.',
      },
    ];

    return {
      generatedTests: generated.length,
      selectedTests: selected.length,
      items,
      omittedTestTypes: [...generatedTypes].filter((type) => !selectedTypes.has(type)),
    };
  }

  async translateBusinessRequirements(endpointId: string, userId: string, requirements: string) {
    const endpoint = await this.endpointsService.findOwned(endpointId, userId);
    const request = await this.resolveEndpointRequest(endpoint);
    const compiled = this.compileBusinessRequirementRules(requirements);
    const translated = await this.withTimeout(
      this.aiService.translateBusinessRequirements({
        requirements: this.redactText(requirements),
        endpoint: {
          method: request.method,
          path: this.redactPath(new URL(request.url).pathname),
          endpointType: request.scenario.endpointType,
          endpointProfile: request.scenario.endpointProfile,
          authRequired: request.scenario.authRequired ?? null,
          contentType: request.scenario.contentType ?? null,
        },
        requestShape: {
          headers: Object.keys(request.headers).filter((header) => !this.isSensitiveKey(header)),
          bodyShape: this.safeShape(request.body),
          fields: request.scenario.parameters.map((parameter) => ({
            name: parameter.name,
            location: parameter.location,
            category: parameter.category,
            valueShape: parameter.valueShape,
          })),
        },
        allowedRuleTypes: [
          'required_field',
          'negative_case',
          'numeric_boundary',
          'mass_assignment',
          'response_assertion',
          'list_pagination',
          'no_nested_lists',
        ],
        safety:
          'Return candidate rules only. The user must review and save them before APIGenie executes them. Do not include destructive actions.',
      }),
      25000,
      null,
    );

    if (!translated) {
      const aiStatus = this.aiService.status();
      const warnings = [...compiled.warnings];
      if (compiled.rules.length === 0) {
        warnings.unshift(
          `AI translation is unavailable (${aiStatus.configured ? 'configured' : 'not configured'}${
            aiStatus.lastError ? `: ${aiStatus.lastError}` : ''
          }). APIGenie could not safely infer executable API rules from this text.`,
        );
      } else if (aiStatus.lastError) {
        warnings.push(`AI enrichment did not complete: ${aiStatus.lastError}`);
      }
      return {
        source: compiled.rules.length > 0 ? 'rule_engine' : 'unavailable',
        ai: aiStatus,
        rules: compiled.rules,
        warnings,
      };
    }

    const normalized = this.dedupeBusinessRules([
      ...this.normalizeBusinessRules(translated.rules),
      ...compiled.rules,
    ].filter((rule): rule is Record<string, unknown> => Boolean(rule)));
    return {
      source: compiled.rules.length > 0 ? 'hybrid' : 'ai',
      ai: this.aiService.status(),
      rules: normalized,
      warnings: [
        ...(Array.isArray(translated.warnings) ? translated.warnings.filter((entry) => typeof entry === 'string') : []),
        ...compiled.warnings,
      ],
    };
  }

  private dedupeBusinessRules(rules: Array<Record<string, unknown>>) {
    const seen = new Set<string>();
    return rules.filter((rule) => {
      const key = `${rule.type}|${rule.name}|${JSON.stringify(rule.expectedStatuses ?? [])}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  businessRuleAiStatus() {
    return this.aiService.status();
  }

  async translateApiContract(endpointId: string, userId: string, contractText: string) {
    const endpoint = await this.endpointsService.findOwned(endpointId, userId);
    const request = await this.resolveEndpointRequest(endpoint);
    const compiled = this.compileApiContractPolicy(contractText);
    const translated = await this.withTimeout(
      this.aiService.translateApiContract({
        contractText: this.redactText(contractText),
        endpoint: {
          method: request.method,
          path: this.redactPath(new URL(request.url).pathname),
          endpointType: request.scenario.endpointType,
          endpointProfile: request.scenario.endpointProfile,
          authRequired: request.scenario.authRequired ?? null,
        },
        currentRequestShape: {
          headers: Object.keys(request.headers).filter((header) => !this.isSensitiveKey(header)),
          queryParams: Object.keys(request.queryParams),
          bodyShape: this.safeShape(request.body),
        },
        safety:
          'Return a policy fragment only. APIGenie will merge this into user-approved validation policy. Do not include secrets or destructive tests.',
      }),
      25000,
      null,
    );

    if (!translated) {
      const aiStatus = this.aiService.status();
      return {
        source: compiled.warnings.length > 0 || Object.keys(compiled.policy).length > 0 ? 'rule_engine' : 'unavailable',
        ai: aiStatus,
        policy: compiled.policy,
        warnings: [
          ...(aiStatus.lastError ? [`AI enrichment did not complete: ${aiStatus.lastError}`] : []),
          ...compiled.warnings,
        ],
      };
    }

    const aiPolicy = this.normalizeApiContractPolicy(translated);
    return {
      source: Object.keys(compiled.policy).length > 0 ? 'hybrid' : 'ai',
      ai: this.aiService.status(),
      policy: this.mergeContractPolicies(compiled.policy, aiPolicy),
      warnings: [
        ...(Array.isArray(translated.warnings) ? translated.warnings.filter((entry) => typeof entry === 'string') : []),
        ...compiled.warnings,
      ],
    };
  }

  private compileBusinessRequirementRules(requirements: string) {
    const lower = requirements.toLowerCase();
    const rules: Array<Record<string, unknown>> = [];
    const warnings: string[] = [];

    const statusMatches = Array.from(requirements.matchAll(/\b([1-5]\d{2})\b/g))
      .map((match) => Number(match[1]))
      .filter((status) => Number.isInteger(status) && status >= 100 && status <= 599);
    const mentionsStatusExpectation = /(status|response|return|returns|contain|contains|ok|created|accepted|no content)/i.test(requirements);
    if (mentionsStatusExpectation && statusMatches.length > 0) {
      const expectedStatuses = [...new Set(statusMatches)];
      rules.push({
        name: `Response must return ${expectedStatuses.join(' or ')}`,
        type: 'response_assertion',
        enabled: true,
        expectedStatuses,
        summary: `Assert that the response HTTP status is ${expectedStatuses.join(' or ')}.`,
      });
    }

    if (lower.includes('list') && lower.includes('paginat')) {
      rules.push({
        name: 'List responses must be paginated',
        type: 'list_pagination',
        enabled: true,
        expectedStatuses: [],
        summary:
          'If the successful response returns a list as the primary payload, the response should expose pagination metadata.',
      });
    }

    if ((lower.includes('list within') || lower.includes('list inside') || lower.includes('object has a list')) && lower.includes('response')) {
      rules.push({
        name: 'Response objects should not embed nested lists',
        type: 'no_nested_lists',
        enabled: true,
        expectedStatuses: [],
        summary:
          'If a successful response object embeds nested list fields, those lists should be moved behind separately paginated APIs.',
      });
    }

    if (/(db queries|concurrency|batching|file structure|dto|migration|plan document|connections)/i.test(requirements)) {
      warnings.push(
        'Some requirements describe backend implementation practices such as DB query design, concurrency, batching, file structure, DTO usage, or migration discipline. APIGenie cannot verify those from one HTTP response; track them as code review or backend implementation checklist items.',
      );
    }

    return { rules, warnings };
  }

  private compileApiContractPolicy(contractText: string): { policy: Record<string, unknown>; warnings: string[] } {
    const text = contractText.replace(/\r\n/g, '\n');
    const warnings: string[] = [];
    const statusCodes = [...new Set(Array.from(text.matchAll(/HTTP\s+status\s+code\s+([1-5]\d{2})/gi)).map((match) => Number(match[1])))];
    const requiredFields = [
      ...this.requiredFieldsFromSection(text, 'Headers', ['Query Parameters', 'HTTP status code', 'Body']).map((name) => ({
        name,
        location: 'header',
      })),
      ...this.requiredFieldsFromSection(text, 'Query Parameters', ['HTTP status code', 'Body', 'Secured by']).map((name) => ({
        name,
        location: 'query',
      })),
    ];
    const successStatuses = statusCodes.filter((status) => status >= 200 && status < 300);
    const authStatuses = statusCodes.filter((status) => status === 401);
    const forbiddenStatuses = statusCodes.filter((status) => status === 403);
    const validationStatuses = statusCodes.filter((status) => [400, 409, 422].includes(status));
    const businessRules: Array<Record<string, unknown>> = [];
    const queryConstraints = this.queryConstraintRules(text);
    warnings.push(...queryConstraints.warnings);
    for (const rule of queryConstraints.rules) businessRules.push(rule);
    for (const rule of this.conditionalHeaderRules(text)) businessRules.push(rule);
    if (/"data"\s*:\s*\[/i.test(text) && /"pagination"\s*:/i.test(text)) {
      businessRules.push({
        name: 'List responses must be paginated',
        type: 'list_pagination',
        enabled: true,
        expectedStatuses: successStatuses.length ? successStatuses : [200],
        summary: 'The contract shows a list response with pagination metadata.',
      });
    }
    const nullableFields = [...new Set(Array.from(text.matchAll(/"([A-Za-z][A-Za-z0-9_]*)"\s*:\s*null/g)).map((match) => match[1]))];
    const selectedRequiredFields = this.dedupeRequiredFields(requiredFields);
    const selectedBusinessRules = this.dedupeBusinessRules(businessRules);
    const policy: Record<string, unknown> = {
      maxRequestsPerRun: this.recommendedRequestLimit(selectedBusinessRules.length, selectedRequiredFields.length),
      requestSchema: {
        enabled: true,
        mode: 'contractAware',
        requiredFields: selectedRequiredFields,
      },
      responseSchema: {
        enabled: true,
        mode: 'contractAware',
        flagNullOnlyWhen: 'fieldIsRequiredAndNonNullable',
        nullableFields,
        nonNullableFields: [],
        severity: {
          nullableAllowed: 'suppress',
          requiredFieldNull: 'major',
          unknownFieldNull: 'suppress',
        },
      },
      businessRules: selectedBusinessRules,
    };
    if (successStatuses.length > 0) policy.expectedSuccessStatuses = successStatuses;
    if (authStatuses.length > 0) policy.expectedAuthFailureStatuses = authStatuses;
    if (forbiddenStatuses.length > 0) policy.expectedAuthorizationFailureStatuses = forbiddenStatuses;
    if (validationStatuses.length > 0) policy.expectedValidationFailureStatuses = validationStatuses;
    if (requiredFields.length === 0) {
      warnings.push('No required request headers, query parameters, or body fields were detected from the contract text.');
    }
    if (/must belong to|belongs to/i.test(text)) {
      warnings.push(
        'Relationship rules such as tenantId/mvneId/mvnoId ownership require realistic alternate values in policy data for strong IDOR/authorization validation.',
      );
    }
    return { policy, warnings };
  }

  private requiredFieldsFromSection(text: string, section: string, stopSections: string[]): string[] {
    const sectionText = this.sectionText(text, section, stopSections);
    return Array.from(sectionText.matchAll(/^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*required\b/gim)).map((match) => match[1]);
  }

  private sectionText(text: string, section: string, stopSections: string[]): string {
    const start = text.search(new RegExp(`^${section}\\s*$`, 'im'));
    if (start < 0) return '';
    const after = text.slice(start);
    const stops = stopSections
      .map((stop) => after.slice(section.length).search(new RegExp(`^${stop}\\s*$`, 'im')))
      .filter((index) => index >= 0)
      .map((index) => index + section.length);
    return stops.length > 0 ? after.slice(0, Math.min(...stops)) : after;
  }

  private queryConstraintRules(text: string): { rules: Array<Record<string, unknown>>; warnings: string[] } {
    const queryText = this.sectionText(text, 'Query Parameters', ['HTTP status code', 'Body', 'Secured by']);
    const rules: Array<Record<string, unknown>> = [];
    const warnings: string[] = [];
    const validationStatuses = [400, 422, 401, 403, 404];
    for (const block of this.parameterBlocks(queryText)) {
      const field = block.name;
      const descriptor = block.text;
      const details = block.text;
      const enumMatch = descriptor.match(/one of\s+([^)]*)/i);
      if (enumMatch) {
        const values = enumMatch[1]
          .split(/,\s*/)
          .map((entry) => entry.trim())
          .filter(Boolean);
        rules.push({
          name: `${field} must reject unsupported enum values`,
          type: 'negative_case',
          enabled: true,
          field,
          fieldLocation: 'query',
          testValues: ['APIGENIE_INVALID_ENUM'],
          expectedStatuses: validationStatuses,
          summary: `Allowed values: ${values.join(', ')}.`,
        });
      }
      const minimum = this.numberAfter(details + descriptor, 'minimum');
      const maximum = this.numberAfter(details + descriptor, 'maximum');
      if (minimum !== null) {
        rules.push({
          name: `${field} must reject values below ${minimum}`,
          type: 'numeric_boundary',
          enabled: true,
          field,
          fieldLocation: 'query',
          testValues: [minimum - 1],
          expectedStatuses: validationStatuses,
          summary: `${field} has documented minimum ${minimum}.`,
        });
      }
      if (maximum !== null) {
        rules.push({
          name: `${field} must reject values above ${maximum}`,
          type: 'numeric_boundary',
          enabled: true,
          field,
          fieldLocation: 'query',
          testValues: [maximum + 1],
          expectedStatuses: validationStatuses,
          summary: `${field} has documented maximum ${maximum}.`,
        });
      }
      if (/ISO\s*4217|currency code/i.test(details + descriptor)) {
        if (!this.explicitlyRejectsInvalidValues(details + descriptor)) {
          warnings.push(
            `${field} is documented as a formatted value, but the contract does not explicitly say invalid values must be rejected. APIGenie did not create a failing validation rule for it.`,
          );
          continue;
        }
        rules.push({
          name: `${field} must reject invalid currency codes`,
          type: 'negative_case',
          enabled: true,
          field,
          fieldLocation: 'query',
          testValues: ['INVALID_CURRENCY'],
          expectedStatuses: validationStatuses,
          summary: `${field} is documented as an ISO 4217 currency code.`,
        });
      }
    }
    return { rules, warnings };
  }

  private explicitlyRejectsInvalidValues(value: string): boolean {
    return /\b(reject|invalid|validation error|unprocessable|bad request|must fail|should fail|400|422)\b/i.test(value);
  }

  private recommendedRequestLimit(businessRuleCount: number, requiredFieldCount: number): number {
    return Math.min(60, Math.max(24, 24 + businessRuleCount + Math.ceil(requiredFieldCount / 2)));
  }

  private conditionalHeaderRules(text: string): Array<Record<string, unknown>> {
    const rules: Array<Record<string, unknown>> = [];
    const validationStatuses = [400, 422, 401, 403, 404];
    const headerText = this.sectionText(text, 'Headers', ['Query Parameters', 'HTTP status code', 'Body', 'Secured by']);
    for (const block of this.parameterBlocks(headerText)) {
      const match = block.text.match(/Required when\s+([A-Za-z][A-Za-z0-9_-]*)\s+is provided/i);
      if (!match) continue;
      const required = block.name;
      const trigger = match[1];
      rules.push({
        name: `${required} is required when ${trigger} is provided`,
        type: 'conditional_required',
        enabled: true,
        fieldLocation: 'header',
        setFields: { [trigger]: '1' },
        removeFields: [required],
        expectedStatuses: validationStatuses,
        summary: `The contract states ${required} is required when ${trigger} is provided.`,
      });
    }
    return rules;
  }

  private parameterBlocks(sectionText: string): Array<{ name: string; text: string }> {
    const lines = sectionText.split('\n');
    const blocks: Array<{ name: string; text: string[] }> = [];
    for (const line of lines) {
      const header = line.match(/^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
      if (header) {
        blocks.push({ name: header[1], text: [header[2]] });
        continue;
      }
      if (blocks.length > 0) blocks[blocks.length - 1].text.push(line);
    }
    return blocks.map((block) => ({ name: block.name, text: block.text.join('\n') }));
  }

  private numberAfter(value: string, label: string): number | null {
    const match = value.match(new RegExp(`${label}\\s*:?\\s*(-?\\d+)`, 'i'));
    return match ? Number(match[1]) : null;
  }

  private dedupeRequiredFields(fields: Array<{ name: string; location: string }>) {
    const seen = new Set<string>();
    return fields.filter((field) => {
      const key = `${field.location}:${field.name.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private normalizeApiContractPolicy(value: Record<string, unknown>): Record<string, unknown> {
    const requiredFields = this.dedupeRequiredFields(
      Array.isArray(value.requiredFields)
        ? value.requiredFields
            .filter((field): field is Record<string, unknown> => Boolean(field) && typeof field === 'object' && !Array.isArray(field))
            .filter((field) => typeof field.name === 'string' && ['header', 'query', 'body'].includes(String(field.location)))
            .map((field) => ({ name: String(field.name), location: String(field.location) }))
        : [],
    );
    return {
      ...(this.validStatusArray(value.expectedSuccessStatuses).length
        ? { expectedSuccessStatuses: this.validStatusArray(value.expectedSuccessStatuses) }
        : {}),
      ...(this.validStatusArray(value.expectedAuthFailureStatuses).length
        ? { expectedAuthFailureStatuses: this.validStatusArray(value.expectedAuthFailureStatuses) }
        : {}),
      ...(this.validStatusArray(value.expectedAuthorizationFailureStatuses).length
        ? { expectedAuthorizationFailureStatuses: this.validStatusArray(value.expectedAuthorizationFailureStatuses) }
        : {}),
      ...(this.validStatusArray(value.expectedValidationFailureStatuses).length
        ? { expectedValidationFailureStatuses: this.validStatusArray(value.expectedValidationFailureStatuses) }
        : {}),
      ...(Number.isInteger(value.maxRequestsPerRun) ? { maxRequestsPerRun: Math.min(60, Math.max(1, Number(value.maxRequestsPerRun))) } : {}),
      requestSchema: {
        enabled: true,
        mode: 'contractAware',
        requiredFields,
      },
      responseSchema: {
        enabled: true,
        mode: 'contractAware',
        flagNullOnlyWhen: 'fieldIsRequiredAndNonNullable',
        nullableFields: this.stringArray(value.nullableFields),
        nonNullableFields: this.stringArray(value.nonNullableFields),
        severity: {
          nullableAllowed: 'suppress',
          requiredFieldNull: 'major',
          unknownFieldNull: 'suppress',
        },
      },
      businessRules: this.normalizeBusinessRules(value.businessRules),
    };
  }

  private mergeContractPolicies(base: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
    const baseRequest = (base.requestSchema ?? {}) as Record<string, unknown>;
    const incomingRequest = (incoming.requestSchema ?? {}) as Record<string, unknown>;
    const baseResponse = (base.responseSchema ?? {}) as Record<string, unknown>;
    const incomingResponse = (incoming.responseSchema ?? {}) as Record<string, unknown>;
    return {
      ...base,
      ...incoming,
      requestSchema: {
        ...baseRequest,
        ...incomingRequest,
        requiredFields: this.dedupeRequiredFields([
          ...((baseRequest.requiredFields as Array<{ name: string; location: string }> | undefined) ?? []),
          ...((incomingRequest.requiredFields as Array<{ name: string; location: string }> | undefined) ?? []),
        ]),
      },
      responseSchema: {
        ...baseResponse,
        ...incomingResponse,
        nullableFields: [...new Set([...this.stringArray(baseResponse.nullableFields), ...this.stringArray(incomingResponse.nullableFields)])],
        nonNullableFields: [
          ...new Set([...this.stringArray(baseResponse.nonNullableFields), ...this.stringArray(incomingResponse.nonNullableFields)]),
        ],
      },
      businessRules: this.dedupeBusinessRules([
        ...(((base.businessRules as Array<Record<string, unknown>> | undefined) ?? []) as Array<Record<string, unknown>>),
        ...(((incoming.businessRules as Array<Record<string, unknown>> | undefined) ?? []) as Array<Record<string, unknown>>),
      ]),
    };
  }

  private normalizeBusinessRules(value: unknown) {
    if (!Array.isArray(value)) return [];
    return value
      .map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
        const record = entry as Record<string, unknown>;
        const type = String(record.type ?? '');
        if (
          ![
            'required_field',
            'negative_case',
            'numeric_boundary',
            'mass_assignment',
            'conditional_required',
            'response_assertion',
            'list_pagination',
            'no_nested_lists',
          ].includes(type)
        ) {
          return null;
        }
        return {
          name: String(record.name ?? 'Business rule').slice(0, 120),
          type,
          enabled: Boolean(record.enabled),
          field: typeof record.field === 'string' ? record.field : undefined,
          fieldLocation: typeof record.fieldLocation === 'string' ? record.fieldLocation : undefined,
          removeField: typeof record.removeField === 'string' ? record.removeField : undefined,
          removeFields: this.stringArray(record.removeFields),
          setFields: this.parseJsonRecord(record.setFieldsJson) ?? this.recordValue(record.setFields),
          addFields: this.parseJsonRecord(record.addFieldsJson),
          testValues: this.parseJsonArray(record.testValuesJson),
          expectedStatuses: this.validStatusArray(record.expectedStatuses),
          expectedBodyContainsAny: this.stringArray(record.expectedBodyContainsAny),
          mustContainFields: this.stringArray(record.mustContainFields),
          mustNotContainFields: this.stringArray(record.mustNotContainFields),
          summary: String(record.summary ?? '').slice(0, 500),
        };
      })
      .filter(Boolean);
  }

  private parseJsonRecord(value: unknown): Record<string, unknown> | undefined {
    if (typeof value !== 'string' || !value.trim()) return undefined;
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  }

  private recordValue(value: unknown): Record<string, unknown> | undefined {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  }

  private parseJsonArray(value: unknown): unknown[] {
    if (typeof value !== 'string' || !value.trim()) return [];
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
    } catch {
      return [];
    }
  }

  private validStatusArray(value: unknown): number[] {
    return Array.isArray(value)
      ? value.filter((status): status is number => Number.isInteger(status) && status >= 100 && status <= 599)
      : [];
  }

  private stringArray(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && Boolean(entry.trim())) : [];
  }

  private sanitizeRequest(testCase: TestCase): Record<string, unknown> {
    return {
      type: testCase.type,
      scenario: testCase.scenario,
      method: testCase.method,
      url: testCase.url,
      headers: this.redact(testCase.headers),
      body: this.redact(testCase.body),
      // This is execution metadata for result presentation only. It preserves the
      // exact expectation that was evaluated without changing how a test runs.
      expectedStatuses: testCase.expectedStatuses,
      explainability: testCase.decisionTrace,
      probeDetails: testCase.probeDetails,
    };
  }

  private withDecisionTrace(
    testCases: TestCase[],
    policyRecord: { scope?: string; policyTrace?: Record<string, unknown> } | null,
    authTrace: Record<string, unknown>,
  ): TestCase[] {
    return testCases.map((testCase) => ({
      ...testCase,
      decisionTrace: {
        whyThisRan: this.whyTestRan(testCase),
        expectedStatusSource: this.expectedStatusSource(testCase),
        ruleSource: this.ruleSource(testCase),
        authDecision: String(authTrace.decision ?? 'No project auth action was applied.'),
        policySource: String(policyRecord?.policyTrace?.source ?? this.policySourceLabel(policyRecord)),
        blockedReason: testCase.skipReason,
      },
    }));
  }

  private runExplainability(
    policyRecord: { scope?: string; policyTrace?: Record<string, unknown> } | null,
    authTrace: Record<string, unknown>,
    testCases: TestCase[],
  ) {
    return {
      policy: {
        source: policyRecord?.policyTrace?.source ?? this.policySourceLabel(policyRecord),
        requestPolicyApplied: Boolean(policyRecord?.policyTrace?.requestPolicyApplied ?? policyRecord?.scope === 'endpoint'),
        projectPolicyApplied: Boolean(policyRecord?.policyTrace?.projectPolicyApplied ?? policyRecord?.scope === 'project'),
      },
      auth: authTrace,
      testSelection: {
        selectedTests: testCases.length,
        blockedTests: testCases.filter((testCase) => testCase.skipExecution).length,
      },
    };
  }

  private policySourceLabel(policyRecord: { scope?: string } | null): string {
    if (!policyRecord) return 'System default policy';
    if (policyRecord.scope === 'endpoint') return 'Request policy';
    if (policyRecord.scope === 'project') return 'Project policy';
    return 'System policy';
  }

  private whyTestRan(testCase: TestCase): string {
    if (testCase.businessRule) return `Generated from approved business rule: ${testCase.businessRule.name}.`;
    if (testCase.type === 'baseline') return 'Runs the original request first to prove the endpoint succeeds before deeper checks.';
    if (testCase.type === 'authentication' || testCase.type === 'jwt_hardening') return 'Generated because authentication data was detected for this request.';
    if (testCase.type === 'authorization') return 'Generated because tenant, user, account, role, or ownership fields were detected.';
    if (testCase.type === 'required_fields') return 'Generated from required fields in the active request contract or observed request.';
    if (testCase.type === 'input_validation') return 'Generated from safe mutable request fields and validation policy.';
    if (testCase.type === 'http_method') return 'Generated to confirm unsupported HTTP methods are rejected safely.';
    if (testCase.type === 'rate_limit') return 'Generated as one request in a controlled lightweight burst to check visible throttling behavior.';
    if (testCase.type === 'performance_stability') return 'Generated as a warm response repeat to measure latency stability, not rate limiting.';
    if (testCase.type === 'performance_concurrency') return 'Generated as one sample in a small controlled concurrency batch to check endpoint stability.';
    if (testCase.type === 'resource_consumption') return 'Generated from resource-consumption limits in the active lightweight performance policy.';
    return `Generated by the ${testCase.type.replace(/_/g, ' ')} validator.`;
  }

  private expectedStatusSource(testCase: TestCase): string {
    if (testCase.businessRule?.expectedStatuses?.length) return 'Approved business rule expected statuses.';
    if (testCase.type === 'baseline') return 'Configured success status policy.';
    if (testCase.type === 'authentication' || testCase.type === 'jwt_hardening') return 'Configured authentication failure status policy.';
    if (testCase.type === 'authorization') return 'Configured authorization denial status policy.';
    if (testCase.type === 'required_fields' || testCase.type === 'input_validation') return 'Configured validation failure status policy.';
    if (testCase.type === 'http_method') return 'Configured method rejection status policy.';
    return 'Active validation policy for this generated test.';
  }

  private ruleSource(testCase: TestCase): string {
    if (testCase.businessRule) return 'Business requirement policy';
    if (testCase.responseContract) return 'API contract or response schema policy';
    return 'Runtime validator and active validation policy';
  }

  private applyEndpointProfile(policy: EffectiveValidationPolicy, scenario: ApiScenario): EffectiveValidationPolicy {
    const next = { ...policy };
    if (scenario.endpointProfile === 'public_auth_flow') {
      next.expectedAuthFailureStatuses = [...new Set([...next.expectedAuthFailureStatuses, ...next.expectedValidationFailureStatuses])];
      next.destructiveMethodsAllowed = false;
    }
    if (scenario.endpointProfile === 'financial_operation') {
      next.destructiveMethodsAllowed = false;
      next.maxRequestsPerRun = Math.min(next.maxRequestsPerRun, 20);
      next.rateLimitBurstSize = Math.min(next.rateLimitBurstSize, 3);
    }
    if (scenario.endpointProfile === 'destructive_operation') {
      next.destructiveMethodsAllowed = false;
      next.maxRequestsPerRun = Math.min(next.maxRequestsPerRun, 12);
    }
    return next;
  }

  private async applyAuthSetup(
    headers: Record<string, string>,
    policy: ReturnType<PolicyResolverService['resolve']>,
    scenario: ApiScenario,
    projectId: string,
    forceRefresh = false,
  ): Promise<{ headers: Record<string, string>; trace: Record<string, unknown> }> {
    const setup = policy.authSetup;
    if (scenario.authRequired === false || scenario.endpointProfile === 'public_auth_flow') {
      return {
        headers,
        trace: { decision: 'Project auth skipped because this endpoint is classified as a public auth flow.' },
      };
    }
    if (!setup?.enabled || !setup.curlRaw) {
      return {
        headers,
        trace: { decision: 'No project auth setup was applied.' },
      };
    }
    const header = setup.targetHeader ?? 'Authorization';
    const prefix = setup.prefix ?? 'Bearer ';
    const existingHeader = this.headerValue(headers, header);
    if (!forceRefresh && existingHeader && this.authHeaderUsable(existingHeader, prefix, setup.refreshSkewSeconds)) {
      return {
        headers,
        trace: {
          decision: `Request ${header} header preserved.`,
          source: 'request_header',
          tokenStatus: this.authTokenStatus(existingHeader, prefix, setup.refreshSkewSeconds),
        },
      };
    }
    const setupKey = this.authSetupKey(setup);
    const cached = this.projectAuthCache.get(projectId);
    if (!forceRefresh && cached && cached.header === header && cached.prefix === prefix && cached.setupKey === setupKey && this.cachedTokenValid(cached, setup)) {
      return {
        headers: { ...headers, [header]: this.authHeaderValue(cached.token, prefix) },
        trace: {
          decision: `Cached project auth token injected into ${header}.`,
          source: 'project_auth_cache',
          tokenStatus: cached.expiresAtMs ? 'Cached JWT/TTL token is still valid.' : 'Cached opaque token has no known expiry.',
        },
      };
    }
    try {
      const parsed = this.curlParser.parse(setup.curlRaw);
      const result = await this.executor.execute(
        {
          type: 'auth_setup',
          scenario: 'Auth setup request',
          method: parsed.method,
          url: parsed.url,
          headers: parsed.headers,
          body: parsed.body,
          expectedStatuses: policy.expectedSuccessStatuses,
        },
        policy.requestTimeoutMs,
        policy,
      );
      if (result.status !== 'passed') {
        return {
          headers,
          trace: {
            decision: 'Project auth setup request did not return a configured success response.',
            source: 'project_auth_setup',
            setupStatus: result.responseCode ?? result.status,
          },
        };
      }
      const responseBody = (result.responseSnapshot as { body?: unknown })?.body;
      const configuredPath = setup.tokenJsonPath ?? 'auth';
      const configuredToken = this.valueAtPath(responseBody, configuredPath);
      const token = configuredToken ?? this.discoverToken(responseBody);
      if (!token) {
        return {
          headers,
          trace: {
            decision: 'Project auth setup succeeded but no token was found in the response.',
            source: 'project_auth_setup',
            configuredTokenPath: configuredPath,
          },
        };
      }
      this.projectAuthCache.set(projectId, {
        token,
        header,
        prefix,
        expiresAtMs: this.tokenExpiryMs(token, setup.tokenTtlSeconds),
        setupKey,
      });
      return {
        headers: { ...headers, [header]: this.authHeaderValue(token, prefix) },
        trace: {
          decision: forceRefresh ? `Project auth token refreshed and injected into ${header}.` : `Project auth token injected into ${header}.`,
          source: 'project_auth_setup',
          configuredTokenPath: configuredPath,
          tokenPathUsed: configuredToken ? configuredPath : 'auto-discovered token field',
          tokenStatus: this.tokenExpiryMs(token, setup.tokenTtlSeconds) ? 'Token expiry was recorded.' : 'Opaque token uses configured TTL.',
        },
      };
    } catch {
      return {
        headers,
        trace: { decision: 'Project auth setup failed during parsing or execution.', source: 'project_auth_setup' },
      };
    }
  }

  private shouldRetryWithFreshAuth(
    results: TestExecutionResult[],
    policy: ReturnType<PolicyResolverService['resolve']>,
    scenario: ApiScenario,
  ): boolean {
    if (scenario.authRequired === false || scenario.endpointProfile === 'public_auth_flow') return false;
    if (!policy.authSetup?.enabled || !policy.authSetup.curlRaw) return false;
    const baseline = results.find((result) => result.testCase.type === 'baseline');
    return baseline?.responseCode === 401;
  }

  private cachedTokenValid(
    cached: { expiresAtMs: number | null },
    setup: NonNullable<ReturnType<PolicyResolverService['resolve']>['authSetup']>,
  ): boolean {
    if (!cached.expiresAtMs) return true;
    const skewMs = Math.max(0, setup.refreshSkewSeconds ?? 120) * 1000;
    return Date.now() + skewMs < cached.expiresAtMs;
  }

  private tokenExpiryMs(token: string, ttlSeconds?: number): number | null {
    const jwtExpiry = this.jwtExpiryMs(token);
    if (jwtExpiry) return jwtExpiry;
    const ttl = Number.isFinite(ttlSeconds) ? Number(ttlSeconds) : 900;
    return ttl > 0 ? Date.now() + ttl * 1000 : null;
  }

  private jwtExpiryMs(token: string): number | null {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { exp?: unknown };
      return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
    } catch {
      return null;
    }
  }

  private authSetupKey(setup: NonNullable<ReturnType<PolicyResolverService['resolve']>['authSetup']>): string {
    return JSON.stringify({
      curlRaw: setup.curlRaw,
      tokenJsonPath: setup.tokenJsonPath,
      targetHeader: setup.targetHeader,
      prefix: setup.prefix,
    });
  }

  private authHeaderValue(token: string, prefix: string): string {
    if (!prefix) return token;
    return token.toLowerCase().startsWith(prefix.trim().toLowerCase()) ? token : `${prefix}${token}`;
  }

  private headerValue(headers: Record<string, string>, targetHeader: string): string | null {
    const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === targetHeader.toLowerCase());
    return entry?.[1]?.trim() || null;
  }

  private authHeaderUsable(value: string, prefix: string, refreshSkewSeconds?: number): boolean {
    const token = this.stripAuthPrefix(value, prefix);
    if (!token) return false;
    const expiryMs = this.jwtExpiryMs(token);
    if (!expiryMs) return true;
    const skewMs = Math.max(0, refreshSkewSeconds ?? 120) * 1000;
    return Date.now() + skewMs < expiryMs;
  }

  private stripAuthPrefix(value: string, prefix: string): string {
    const trimmed = value.trim();
    const normalizedPrefix = prefix.trim();
    if (!normalizedPrefix) return trimmed;
    return trimmed.toLowerCase().startsWith(normalizedPrefix.toLowerCase())
      ? trimmed.slice(normalizedPrefix.length).trim()
      : trimmed;
  }

  private authTokenStatus(value: string, prefix: string, refreshSkewSeconds?: number): string {
    const token = this.stripAuthPrefix(value, prefix);
    const expiryMs = this.jwtExpiryMs(token);
    if (!expiryMs) return 'Existing token is opaque or not a JWT; APIGenie preserved it.';
    const skewMs = Math.max(0, refreshSkewSeconds ?? 120) * 1000;
    if (Date.now() >= expiryMs) return 'Existing JWT is expired.';
    if (Date.now() + skewMs >= expiryMs) return 'Existing JWT is near expiry.';
    return 'Existing JWT is valid.';
  }

  private valueAtPath(value: unknown, path: string): string | null {
    const parts = path.split('.').filter(Boolean);
    let cursor: unknown = value;
    for (const part of parts) {
      if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return null;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return typeof cursor === 'string' && cursor ? cursor : null;
  }

  private discoverToken(value: unknown): string | null {
    const commonPaths = [
      'accessToken',
      'access_token',
      'token',
      'auth',
      'jwt',
      'bearerToken',
      'idToken',
      'data.accessToken',
      'data.access_token',
      'data.token',
      'data.auth',
      'data.jwt',
      'data.bearerToken',
      'data.idToken',
      'data.access.token',
      'data.authorization.token',
      'response.accessToken',
      'response.token',
      'result.accessToken',
      'result.token',
    ];
    for (const path of commonPaths) {
      const token = this.valueAtPath(value, path);
      if (token && this.looksLikeToken(token)) return token;
    }
    return this.findTokenCandidate(value);
  }

  private findTokenCandidate(value: unknown, depth = 0): string | null {
    if (depth > 6 || !value || typeof value !== 'object') return null;
    if (Array.isArray(value)) {
      for (const item of value) {
        const token = this.findTokenCandidate(item, depth + 1);
        if (token) return token;
      }
      return null;
    }
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (typeof entry === 'string' && this.tokenKeyHint(key) && this.looksLikeToken(entry)) return entry;
    }
    for (const entry of Object.values(value as Record<string, unknown>)) {
      const token = this.findTokenCandidate(entry, depth + 1);
      if (token) return token;
    }
    return null;
  }

  private tokenKeyHint(key: string): boolean {
    return /(access[_-]?token|auth[_-]?token|bearer[_-]?token|id[_-]?token|jwt|token|auth)/i.test(key);
  }

  private looksLikeToken(value: string): boolean {
    const token = value.trim();
    if (/^Bearer\s+\S+/i.test(token)) return true;
    if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return true;
    return token.length >= 20 && !/\s/.test(token);
  }

  private async schemaFindings(
    endpointId: string,
    currentTestRunId: string,
    results: TestExecutionResult[],
    policy: EffectiveValidationPolicy,
  ): Promise<
    Array<{
      finding: import('./types/testing.types').FindingDraft;
      result: TestExecutionResult;
      resultIndex: number;
    }>
  > {
    if (policy.responseSchema?.enabled === false) return [];
    const resultIndex = results.findIndex(
      (result) => result.testCase.type === 'baseline' && result.status === 'passed',
    );
    if (resultIndex < 0) return [];

    const currentResult = results[resultIndex];
    const currentBody = this.responseBody(currentResult.responseSnapshot);
    if (currentBody === undefined || currentBody === null) return [];

    const previous = await this.prisma.testResult.findFirst({
      where: {
        testRunId: { not: currentTestRunId },
        testType: 'baseline',
        status: 'passed',
        testRun: { endpointId },
      },
      orderBy: { createdAt: 'desc' },
      select: { responseSnapshot: true },
    });
    const previousBody = this.responseBody(previous?.responseSnapshot);
    if (previousBody === undefined || previousBody === null) return [];

    const changes = this.compareResponseShapes(this.shapeOf(previousBody), this.shapeOf(currentBody));
    if (changes.length === 0) return [];

    return [
      {
        result: currentResult,
        resultIndex,
        finding: {
          issue: 'Response schema changed',
          severity: 'Major',
          category: 'Functional / Response Contract',
          summary: 'The successful response contract changed compared with the last successful baseline run.',
          evidence: `Detected response contract changes: ${changes.slice(0, 8).join('; ')}${
            changes.length > 8 ? `; and ${changes.length - 8} more` : ''
          }.`,
          impact:
            'Consumers depending on the previous response fields or data types may fail or behave incorrectly after this API change.',
          recommendation:
            'Confirm whether the contract change is intentional. If it is intentional, version the API or update the expected schema/policy before retesting.',
          expectedBehaviour:
            'Successful responses should remain compatible with the approved endpoint contract unless a planned versioned change is made.',
          retestCriteria:
            'Run the baseline request again after confirming the expected contract and verify that no unapproved schema changes are reported.',
          scenario: 'Response schema comparison',
          stepsToReproducePostman: [
            'Open Postman.',
            'Create or duplicate the affected request.',
            'Send the original baseline request without changing the method, URL, headers, query parameters, or body.',
            'Compare the response body structure with the previous successful baseline response for this endpoint.',
            'Confirm whether the missing fields or changed field types are intentional.',
          ],
        },
      },
    ];
  }

  private responseBody(snapshot: unknown): unknown {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return undefined;
    return (snapshot as { body?: unknown }).body;
  }

  private shapeOf(value: unknown): unknown {
    if (value === null) return 'null';
    if (Array.isArray(value)) {
      const objectEntry = value.find((entry) => entry && typeof entry === 'object');
      return ['array', objectEntry === undefined ? 'unknown' : this.shapeOf(objectEntry)];
    }
    if (typeof value !== 'object') return typeof value;
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !this.isSchemaNoisePath(key))
        .map(([key, entry]) => [key, this.shapeOf(entry)]),
    );
  }

  private compareResponseShapes(previous: unknown, current: unknown, path = ''): string[] {
    const previousKind = this.shapeKind(previous);
    const currentKind = this.shapeKind(current);
    if (previousKind !== currentKind) {
      return [`${path || 'response'} changed from ${previousKind} to ${currentKind}`];
    }
    if (previousKind === 'array') {
      const previousItem = (previous as unknown[])[1];
      const currentItem = (current as unknown[])[1];
      if (previousItem === 'unknown' || currentItem === 'unknown') return [];
      return this.compareResponseShapes(previousItem, currentItem, `${path || 'response'}[]`);
    }
    if (previousKind !== 'object') return [];

    const changes: string[] = [];
    const previousObject = previous as Record<string, unknown>;
    const currentObject = current as Record<string, unknown>;
    for (const [key, previousValue] of Object.entries(previousObject)) {
      const nextPath = path ? `${path}.${key}` : key;
      if (this.isSchemaNoisePath(nextPath)) continue;
      if (!(key in currentObject)) {
        changes.push(`${nextPath} is missing`);
        continue;
      }
      changes.push(...this.compareResponseShapes(previousValue, currentObject[key], nextPath));
    }
    return changes;
  }

  private shapeKind(value: unknown): string {
    if (Array.isArray(value)) return 'array';
    if (value && typeof value === 'object') return 'object';
    return String(value);
  }

  private isSchemaNoisePath(path: string): boolean {
    const normalized = path.toLowerCase();
    return [
      'timestamp',
      'requestid',
      'processingtimems',
      'pagination.nextpageurl',
      'pagination.prevpageurl',
      'pagination.moreavailable',
      'truncationreason',
    ].includes(normalized);
  }

  private async detectOptionalBearerAuth(context: ValidationContext, timeoutMs: number) {
    if (context.scenario.authRequired === false) return;
    const authHeader = Object.keys(context.headers).find((key) => key.toLowerCase() === 'authorization');
    if (!authHeader) return;
    const withoutAuth = { ...context.headers };
    delete withoutAuth[authHeader];
    const result = await this.executor.execute(
      {
        type: 'auth_requirement_probe',
        scenario: 'Authorization requirement probe',
        method: context.method,
        url: context.url,
        headers: withoutAuth,
        body: context.body,
        expectedStatuses: context.policy.expectedSuccessStatuses,
      },
      timeoutMs,
      context.policy,
    );
    if (result.status === 'passed') {
      context.scenario.authRequired = false;
    }
  }

  private async resolveEndpointRequest(endpoint: {
    id: string;
    method: string;
    url: string;
    curlRaw: string | null;
    headers: Prisma.JsonValue;
    queryParams: Prisma.JsonValue;
    body: Prisma.JsonValue | null;
    scenarioModel: Prisma.JsonValue | null;
  }) {
    if (!endpoint.curlRaw) {
      return {
        method: endpoint.method,
        url: endpoint.url,
        headers: endpoint.headers as Record<string, string>,
        queryParams: endpoint.queryParams as Record<string, string>,
        body: endpoint.body ?? undefined,
        scenario: endpoint.scenarioModel as unknown as ApiScenario,
      };
    }

    const parsed = this.curlParser.parse(endpoint.curlRaw);
    const scenario = this.scenarioBuilder.build(parsed);
    await this.prisma.endpoint.update({
      where: { id: endpoint.id },
      data: {
        method: parsed.method.toUpperCase(),
        url: parsed.url,
        headers: (parsed.headers ?? {}) as Prisma.InputJsonValue,
        queryParams: (parsed.queryParams ?? {}) as Prisma.InputJsonValue,
        body: parsed.body === undefined ? Prisma.JsonNull : (parsed.body as Prisma.InputJsonValue),
        authType: scenario.authType,
        contentType: scenario.contentType,
        scenarioModel: scenario as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      method: parsed.method.toUpperCase(),
      url: parsed.url,
      headers: parsed.headers ?? {},
      queryParams: parsed.queryParams ?? {},
      body: parsed.body,
      scenario,
    };
  }

  private findingKey(issue: string, severity: string): string {
    return `${issue}|${severity}`;
  }

  private findingDetails(finding: import('./types/testing.types').FindingDraft, result?: TestExecutionResult) {
    return {
      title: finding.issue,
      severity: finding.severity,
      category: finding.category ?? this.categoryFor(finding.issue),
      summary: finding.summary ?? this.summaryFor(finding, result),
      evidence: {
        actualStatus: result?.responseCode ?? null,
        expectedStatus: result?.testCase.expectedStatuses ?? [],
        testScenario: finding.scenario,
        responseTime: result?.responseTime ?? null,
      },
      reproductionRequest: result ? this.reproductionRequest(result.testCase) : null,
      impact: finding.impact,
      stepsToReproducePostman:
        finding.stepsToReproducePostman ?? this.stepsForPostman(finding, result),
      expectedBehaviour:
        finding.expectedBehaviour ??
        this.expectedBehaviourFor(finding, result?.testCase.expectedStatuses ?? []),
      recommendedFix: finding.recommendation,
      decisionTrace: {
        whyFindingWasRaised: this.findingDecisionReason(finding, result),
        severityRationale: this.severityRationale(finding, result),
        sourceRule: result?.testCase.decisionTrace?.ruleSource ?? 'Validator evidence',
        expectedStatusSource: result?.testCase.decisionTrace?.expectedStatusSource ?? 'Active validation policy',
      },
    };
  }

  private findingDecisionReason(finding: import('./types/testing.types').FindingDraft, result?: TestExecutionResult): string {
    if (!result) return 'APIGenie raised this finding from run-level evidence.';
    return `The "${result.testCase.scenario}" test returned ${result.responseCode ?? result.status}; expected ${result.testCase.expectedStatuses.join(', ')}.`;
  }

  private severityRationale(finding: import('./types/testing.types').FindingDraft, result?: TestExecutionResult): string {
    if (finding.severity === 'Critical') return 'Critical because the failed check affects authentication, authorization, or high-risk access control behavior.';
    if (finding.severity === 'Major') return 'Major because the endpoint behavior violates the active policy or approved contract for this scenario.';
    if (result?.status === 'failed') return 'Minor because the evidence shows a policy deviation with limited immediate exploit impact.';
    return 'Severity is based on the validator category and observed evidence.';
  }

  private async applyAiFindingReviews(
    testRunId: string,
    request: {
      method: string;
      url: string;
      headers: Record<string, string>;
      body?: unknown;
      scenario: ApiScenario;
    },
    results: TestExecutionResult[],
  ) {
    if (!this.aiService.isConfigured()) return;
    const findings = await this.prisma.finding.findMany({
      where: { testRunId },
      include: { testResult: true },
      orderBy: { createdAt: 'asc' },
      take: 5,
    });

    for (const finding of findings) {
      const matchingResult =
        results.find((result) => result.testCase.scenario === finding.scenario) ??
        results.find((result) => result.testCase.type === finding.testResult?.testType);
      const review = await this.withTimeout(
        this.aiService.reviewFindingEvidence(this.aiReviewPayload(finding, request, matchingResult)),
        6000,
        null,
      );
      if (!review) continue;
      const sanitizedReview = this.sanitizeAiReview(review);
      const aiSummary = `${sanitizedReview.confidence ?? 'inconclusive'} confidence, ${sanitizedReview.falsePositiveRisk ?? 'unknown'} false-positive risk: ${
        sanitizedReview.reason ?? 'No AI reason provided.'
      }`;
      const details = this.mergeAiReview(finding.details, sanitizedReview);
      await this.prisma.finding.update({
        where: { id: finding.id },
        data: {
          aiSummary,
          details: details as Prisma.InputJsonValue,
        },
      });
    }
  }

  private aiReviewPayload(
    finding: {
      issue: string;
      severity: string;
      evidence: string | null;
      impact: string | null;
      recommendation: string | null;
      scenario: string | null;
    },
    request: {
      method: string;
      url: string;
      headers: Record<string, string>;
      body?: unknown;
      scenario: ApiScenario;
    },
    result?: TestExecutionResult,
  ) {
    const url = new URL(request.url);
    return {
      endpoint: {
        method: request.method,
        pathTemplate: this.redactPath(url.pathname),
        environment: 'configured-project-environment',
        endpointType: request.scenario.endpointType,
        endpointProfile: request.scenario.endpointProfile,
        authRequired: request.scenario.authRequired ?? null,
        contentType: request.scenario.contentType ?? null,
      },
      requestShape: {
        headers: Object.keys(request.headers).filter((header) => !this.isSensitiveKey(header)),
        sensitiveHeadersRedacted: Object.keys(request.headers).filter((header) => this.isSensitiveKey(header)),
        bodyShape: this.safeShape(request.body),
      },
      finding: {
        issue: finding.issue,
        severity: finding.severity,
        scenario: finding.scenario,
        evidence: this.redactText(finding.evidence ?? ''),
        impact: finding.impact,
        recommendation: finding.recommendation,
      },
      testResult: result
        ? {
            testType: result.testCase.type,
            scenario: result.testCase.scenario,
            status: result.status,
            responseCode: result.responseCode ?? null,
            expectedStatuses: result.testCase.expectedStatuses,
            responseShape: this.safeShape(this.responseBody(result.responseSnapshot)),
            responseMessage: this.safeResponseMessage(result.responseSnapshot),
          }
        : null,
      privacy: {
        rawSecretsIncluded: false,
        rawTokensIncluded: false,
        rawCookiesIncluded: false,
        fullResponseBodyIncluded: false,
      },
      reviewQuestion:
        'Is this finding confirmed, likely, inconclusive, or at high false-positive risk based only on this sanitized evidence?',
    };
  }

  private mergeAiReview(details: Prisma.JsonValue | null, review: Record<string, unknown>) {
    const base = details && typeof details === 'object' && !Array.isArray(details) ? details : {};
    return {
      ...(base as Record<string, unknown>),
      aiReview: review,
    };
  }

  private sanitizeAiReview(review: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(review).map(([key, value]) => [
        key,
        typeof value === 'string' ? this.removeAmbiguousReviewWords(value) : value,
      ]),
    );
  }

  private removeAmbiguousReviewWords(value: string): string {
    return value
      .replace(/\bmay be\b/gi, 'is')
      .replace(/\bmay\b/gi, 'can')
      .replace(/\bmight\b/gi, 'can')
      .replace(/\bcould\b/gi, 'can')
      .replace(/\bpossibly\b/gi, '')
      .replace(/\bappears to\b/gi, 'is shown to')
      .replace(/\bseems to\b/gi, 'is shown to')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  private redactPath(path: string): string {
    return path
      .split('/')
      .map((part) => {
        if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(part)) return '{id}';
        if (/^\d+$/.test(part)) return '{id}';
        if (part.includes('@')) return '{value}';
        return part;
      })
      .join('/');
  }

  private safeShape(value: unknown, depth = 0): unknown {
    if (depth > 3) return 'object';
    if (value === null) return 'null';
    if (Array.isArray(value)) return ['array', value.length > 0 ? this.safeShape(value[0], depth + 1) : 'unknown'];
    if (typeof value !== 'object') return typeof value;
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !this.isSensitiveKey(key))
        .slice(0, 25)
        .map(([key, entry]) => [key, this.safeShape(entry, depth + 1)]),
    );
  }

  private safeResponseMessage(snapshot: unknown): string | null {
    const body = this.responseBody(snapshot);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const value = (body as Record<string, unknown>).message ?? (body as Record<string, unknown>).error;
    return typeof value === 'string' ? this.redactText(value).slice(0, 240) : null;
  }

  private redactText(value: string): string {
    return value
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
      .replace(/[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g, '[JWT_REDACTED]')
      .replace(/([?&](?:token|apikey|api_key|secret|password)=)[^&\s]+/gi, '$1[REDACTED]');
  }

  private calibrateFindingSeverity(
    finding: import('./types/testing.types').FindingDraft,
    result?: TestExecutionResult,
  ): import('./types/testing.types').FindingDraft {
    const responseCode = result?.responseCode;
    const snapshot = JSON.stringify(result?.responseSnapshot ?? '').toLowerCase();
    const issue = finding.issue.toLowerCase();
    const evidence = finding.evidence.toLowerCase();
    let severity = finding.severity;

    if (responseCode && [400, 401, 403, 404, 405, 422].includes(responseCode) && !this.hasSensitiveExposure(snapshot)) {
      if (['Critical', 'Major'].includes(severity) && !issue.includes('authentication')) {
        severity = 'Minor';
      }
    }

    if (responseCode && responseCode >= 500) {
      if (issue.includes('authentication') || issue.includes('jwt')) {
        severity = 'Critical';
      } else if (severity === 'Minor') {
        severity = 'Major';
      }
    }

    if (this.hasSensitiveExposure(snapshot) || this.hasInternalErrorExposure(snapshot) || this.hasCriticalEvidence(evidence)) {
      severity = 'Critical';
    }

    if (issue.includes('cors') && evidence.includes('allow-credentials=true') && evidence.includes('allow-origin=*')) {
      severity = 'Critical';
    }

    if (issue.includes('wildcard cors') && severity === 'Critical') {
      severity = 'Major';
    }

    if (issue.includes('missing ') && issue.includes('header') && responseCode === undefined && severity !== 'Critical') {
      severity = 'Minor';
    }

    if (severity === finding.severity) return finding;
    return {
      ...finding,
      severity,
      evidence: `${finding.evidence} Severity adjusted from ${finding.severity} to ${severity} based on observed evidence.`,
    };
  }

  private hasCriticalEvidence(value: string): boolean {
    return ['stack trace', 'sql syntax', 'jdbc', 'hibernate', 'private_key', 'accesskeyid', 'bearer '].some((pattern) =>
      value.includes(pattern),
    );
  }

  private hasSensitiveExposure(value: string): boolean {
    return ['password', 'secret', 'api_key', 'apikey', 'bearer ', 'private_key', 'accesskeyid'].some((pattern) =>
      value.includes(pattern),
    );
  }

  private hasInternalErrorExposure(value: string): boolean {
    return ['stack trace', 'exception', 'java.lang.', 'org.springframework', 'sql', 'jdbc', 'hibernate', 'file:', 'c:\\', '/var/'].some((pattern) =>
      value.includes(pattern),
    );
  }

  private categoryFor(issue: string): string {
    if (issue.toLowerCase().includes('auth')) return 'Authentication / Authorization';
    if (issue.toLowerCase().includes('input')) return 'Input Validation';
    if (issue.toLowerCase().includes('method')) return 'HTTP Method Handling';
    if (issue.toLowerCase().includes('cors') || issue.toLowerCase().includes('header')) return 'Security Headers';
    if (issue.toLowerCase().includes('rate')) return 'Rate Limiting';
    if (issue.toLowerCase().includes('injection')) return 'Injection / Error Handling';
    return 'API Behaviour';
  }

  private summaryFor(finding: import('./types/testing.types').FindingDraft, result?: TestExecutionResult): string {
    if (result?.responseCode) {
      return `Endpoint returned ${result.responseCode} during "${finding.scenario}".`;
    }
    return finding.evidence;
  }

  private expectedBehaviourFor(finding: import('./types/testing.types').FindingDraft, statuses: number[]): string {
    if (statuses.length > 0) {
      return `The API should return one of the configured expected statuses: ${statuses.join(', ')}.`;
    }
    return `The API should handle "${finding.scenario}" consistently without exposing internal errors.`;
  }

  private stepsForPostman(
    finding: import('./types/testing.types').FindingDraft,
    result?: TestExecutionResult,
  ): string[] {
    const steps = ['Open Postman.', 'Create or duplicate the affected request.'];
    if (result) {
      steps.push(`Set the HTTP method to ${result.testCase.method}.`);
      steps.push(`Set the request URL to ${result.testCase.url}.`);
      const headerNames = Object.keys(result.testCase.headers);
      if (headerNames.length > 0) {
        steps.push(`Add these request headers: ${headerNames.join(', ')}.`);
        if (headerNames.some((name) => this.isSensitiveKey(name))) {
          steps.push('Use the original secure value for any sensitive header shown as redacted in APIGenie.');
        }
      }
      if (result.testCase.body !== undefined && result.testCase.body !== null && result.testCase.body !== '') {
        steps.push('Add the request body from the reproduction request section.');
      }
    }
    if (finding.scenario.toLowerCase().includes('missing auth')) {
      steps.push('Remove the Authorization header.');
    } else if (finding.scenario.toLowerCase().includes('baseline')) {
      steps.push('Use the original request exactly as submitted, including the same method, URL, headers, query parameters, and body.');
      steps.push('Do not apply any tampering, invalid input, injection payload, or method change.');
    } else if (finding.scenario.toLowerCase().includes('malformed')) {
      steps.push('Replace the Bearer token with an invalid value.');
    } else if (finding.scenario.toLowerCase().includes('tamper')) {
      const fieldName = this.fieldNameFromScenario(finding.scenario);
      steps.push(
        fieldName
          ? `Locate the ${fieldName} field in the request headers, query parameters, or JSON body.`
          : 'Locate the field identified by the tamper scenario in the request.',
      );
      steps.push(
        fieldName
          ? `Change ${fieldName} to a value that does not belong to the authenticated user or tenant, such as APIGENIE_UNAUTHORIZED_VALUE.`
          : 'Change that value to one that does not belong to the authenticated user or tenant.',
      );
    } else if (finding.scenario.toLowerCase().includes('method')) {
      steps.push(`Change the HTTP method to ${result?.testCase.method ?? 'the tested method'}.`);
    } else if (finding.scenario.toLowerCase().includes('invalid')) {
      const fieldName = this.fieldNameFromScenario(finding.scenario);
      steps.push(
        fieldName
          ? `Locate the ${fieldName} field in the request body.`
          : 'Locate the field identified by the invalid-input scenario.',
      );
      steps.push(
        fieldName
          ? `Replace ${fieldName} with the invalid value used by the test, then send the request.`
          : 'Replace the value with an invalid value, then send the request.',
      );
    } else if (finding.scenario.toLowerCase().includes('injection')) {
      const fieldName = this.fieldNameFromScenario(finding.scenario);
      steps.push(
        fieldName
          ? `Locate the ${fieldName} field in the request.`
          : 'Locate the field targeted by the injection probe.',
      );
      steps.push(
        fieldName
          ? `Replace ${fieldName} with a controlled injection payload such as ' OR '1'='1.`
          : "Replace the value with a controlled injection payload such as ' OR '1'='1.",
      );
    } else if (finding.scenario.toLowerCase().includes('security header')) {
      steps.push('Send the original baseline request without changing the method, URL, headers, query parameters, or body.');
      steps.push('Open the response Headers tab in Postman.');
      steps.push(`Check whether the header related to this finding is present and safely configured: ${finding.issue}.`);
    } else {
      steps.push(`Apply the same mutation described by this scenario: ${finding.scenario}.`);
    }
    steps.push('Click Send.');
    steps.push(
      result?.responseCode
        ? `Observe that the API returns ${result.responseCode}.`
        : 'Observe the response status and body.',
    );
    return steps;
  }

  private reproductionRequest(testCase: TestCase) {
    const sanitized = this.sanitizeRequest(testCase) as {
      method: string;
      url: string;
      headers: Record<string, string>;
      body?: unknown;
    };
    return {
      ...sanitized,
      curl: this.toCurl(sanitized.method, sanitized.url, sanitized.headers, sanitized.body),
    };
  }

  private toCurl(method: string, url: string, headers: Record<string, string>, body?: unknown): string {
    const parts = ['curl', '-X', this.shellQuote(method.toUpperCase()), this.shellQuote(url)];
    for (const [key, value] of Object.entries(headers)) {
      parts.push('-H', this.shellQuote(`${key}: ${value}`));
    }
    if (body !== undefined && body !== null && body !== '') {
      const payload = typeof body === 'string' ? body : JSON.stringify(body);
      parts.push('--data-raw', this.shellQuote(payload));
    }
    return parts.join(' ');
  }

  private shellQuote(value: string): string {
    return `'${value.replace(/'/g, "'\\''")}'`;
  }

  private fieldNameFromScenario(scenario: string): string | null {
    const patterns = [/^Tamper\s+(.+)$/i, /^Invalid\s+(.+)$/i, /^Injection probe\s+(.+)$/i];
    for (const pattern of patterns) {
      const match = scenario.match(pattern);
      if (match?.[1]) return match[1].trim();
    }
    return null;
  }

  private async executeWithConcurrency(
    testCases: TestCase[],
    timeoutMs: number,
    concurrency: number,
    policy: EffectiveValidationPolicy,
  ): Promise<TestExecutionResult[]> {
    const results: TestExecutionResult[] = [];
    for (let index = 0; index < testCases.length; index += concurrency) {
      const batch = testCases.slice(index, index + concurrency);
      results.push(...(await Promise.all(batch.map((testCase) => this.executor.execute(testCase, timeoutMs, policy)))));
    }
    return results;
  }

  private async executeValidationPlan(
    testCases: TestCase[],
    timeoutMs: number,
    concurrency: number,
    policy: EffectiveValidationPolicy,
  ): Promise<TestExecutionResult[]> {
    const baseline = testCases.find((testCase) => testCase.type === 'baseline');
    if (!baseline) return this.executeWithConcurrency(testCases, timeoutMs, concurrency, policy);

    const baselineResult = await this.executor.execute(baseline, timeoutMs, policy);
    const recovered = await this.recoverBaselineIfPossible(baseline, baselineResult, timeoutMs, policy);
    const effectiveBaselineResult = recovered?.result ?? baselineResult;
    const remaining = testCases
      .filter((testCase) => testCase !== baseline)
      .map((testCase) =>
        recovered?.headers ? { ...testCase, headers: { ...testCase.headers, ...recovered.headers } } : testCase,
      );
    if (effectiveBaselineResult.status !== 'passed') {
      return [
        effectiveBaselineResult,
        ...remaining.map((testCase) => ({
          testCase: {
            ...testCase,
            decisionTrace: {
              ...(testCase.decisionTrace ?? {}),
              blockedReason: 'Baseline request did not return a configured success response.',
            },
          },
          status: 'blocked' as const,
          evidence: 'Skipped because the baseline request did not return a configured success response.',
        })),
      ];
    }

    return [effectiveBaselineResult, ...(await this.executeWithConcurrency(remaining, timeoutMs, concurrency, policy))];
  }

  private async recoverBaselineIfPossible(
    baseline: TestCase,
    baselineResult: TestExecutionResult,
    timeoutMs: number,
    policy: EffectiveValidationPolicy,
  ): Promise<{ result: TestExecutionResult; headers: Record<string, string> } | null> {
    if (baselineResult.status === 'passed') return null;
    const message = JSON.stringify(baselineResult.responseSnapshot ?? '');
    for (const hint of this.recoveryHints(policy)) {
      if (!this.matchesRecoveryHint(hint.messagePattern, message)) continue;
      if (this.headerExists(baseline.headers, hint.headerName)) continue;
      const headers = { [hint.headerName]: hint.headerValue };
      const retryCase = {
        ...baseline,
        headers: { ...baseline.headers, ...headers },
      };
      const retryResult = await this.executor.execute(retryCase, timeoutMs, policy);
      return {
        headers,
        result: {
          ...retryResult,
          evidence: `${retryResult.evidence}; retried after adding inferred header ${hint.headerName} based on baseline response message.`,
        },
      };
    }
    return null;
  }

  private recoveryHints(policy: EffectiveValidationPolicy): NonNullable<EffectiveValidationPolicy['headerRecoveryHints']> {
    return policy.headerRecoveryHints?.length ? policy.headerRecoveryHints : defaultValidationPolicy.headerRecoveryHints ?? [];
  }

  private matchesRecoveryHint(pattern: string, message: string): boolean {
    try {
      return new RegExp(pattern, 'i').test(message);
    } catch {
      return false;
    }
  }

  private headerExists(headers: Record<string, string>, name: string): boolean {
    return Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase());
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
    return Promise.race([
      promise,
      new Promise<T>((resolve) => {
        const timeout = setTimeout(() => resolve(fallback), timeoutMs);
        timeout.unref?.();
      }),
    ]);
  }

  private sanitizeResponse(response: unknown): unknown {
    return this.redact(response);
  }

  private redact(value: unknown): unknown {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((entry) => this.redact(entry));
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => {
        return [key, this.isSensitiveKey(key) ? '[REDACTED]' : this.redact(entry)];
      }),
    );
  }

  private isSensitiveKey(key: string): boolean {
    return ['authorization', 'token', 'password', 'secret', 'cookie', 'apikey', 'api_key'].some((pattern) =>
      key.toLowerCase().includes(pattern),
    );
  }
}
