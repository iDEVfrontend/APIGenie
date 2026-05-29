import { defaultValidationPolicy } from '../../src/config/validation.config';
import { AuthorizationValidator } from '../../src/modules/testing/validators/authorization.validator';
import { AbuseProbesValidator } from '../../src/modules/testing/validators/abuse-probes.validator';
import { AuthenticationValidator } from '../../src/modules/testing/validators/authentication.validator';
import { BaselineValidator } from '../../src/modules/testing/validators/baseline.validator';
import { ContentNegotiationValidator } from '../../src/modules/testing/validators/content-negotiation.validator';
import { FunctionalResponseValidator } from '../../src/modules/testing/validators/functional-response.validator';
import { InjectionValidator } from '../../src/modules/testing/validators/injection.validator';
import { JwtHardeningValidator } from '../../src/modules/testing/validators/jwt-hardening.validator';
import { MethodValidator } from '../../src/modules/testing/validators/method.validator';
import { RateLimitValidator } from '../../src/modules/testing/validators/rate-limit.validator';
import { RequiredFieldsValidator } from '../../src/modules/testing/validators/required-fields.validator';
import { SecurityHeaderValidator } from '../../src/modules/testing/validators/security-header.validator';
import { SessionSecurityValidator } from '../../src/modules/testing/validators/session-security.validator';
import { TestExecutionResult, ValidationContext } from '../../src/modules/testing/types/testing.types';
import { HttpExecutorService } from '../../src/modules/testing/execution/http-executor.service';
import { SafetyPolicyService } from '../../src/modules/testing/execution/safety-policy.service';
import { TransportSecurityValidator } from '../../src/modules/testing/validators/transport-security.validator';
import { GraphqlValidator } from '../../src/modules/testing/validators/graphql.validator';
import { PromptInjectionValidator } from '../../src/modules/testing/validators/prompt-injection.validator';
import { ResourceConsumptionValidator } from '../../src/modules/testing/validators/resource-consumption.validator';
import { PolicyResolverService } from '../../src/modules/testing/policies/policy-resolver.service';
import { BusinessRuleValidator } from '../../src/modules/testing/validators/business-rule.validator';
import { PaginationValidator } from '../../src/modules/testing/validators/pagination.validator';
import { PerformanceBudgetValidator } from '../../src/modules/testing/validators/performance-budget.validator';

describe('validator false-positive guards', () => {
  const context: ValidationContext = {
    endpointId: 'endpoint-1',
    method: 'POST',
    url: 'https://api.example.com/accounts',
    headers: {
      tenantCode: 'tenant1db',
      Authorization: 'Bearer token',
    },
    queryParams: {},
    body: undefined,
    scenario: {
      endpointType: 'collection',
      authType: 'bearer',
      method: 'POST',
      url: 'https://api.example.com/accounts',
      path: '/accounts',
      parameters: [
        {
          name: 'tenantCode',
          location: 'header',
          category: 'tenant_identifier',
          valueShape: 'string',
        },
      ],
      riskCategory: 'medium',
    },
    policy: defaultValidationPolicy,
  };

  it('mutates header identifiers for authorization scenarios', () => {
    const [testCase] = new AuthorizationValidator().generate(context);

    expect(testCase.scenario).toBe('Tamper tenantCode');
    expect(testCase.headers.tenantCode).toBe('APIGENIE_UNAUTHORIZED_VALUE');
    expect(testCase.headers.Authorization).toBe('Bearer token');
  });

  it('uses type-preserving values when tampering numeric header identifiers', () => {
    const numericContext = {
      ...context,
      headers: { ...context.headers, mvnoId: '1' },
      scenario: {
        ...context.scenario,
        parameters: [
          {
            name: 'mvnoId',
            location: 'header' as const,
            category: 'tenant_identifier',
            valueShape: 'string',
          },
        ],
      },
    };

    const [testCase] = new AuthorizationValidator().generate(numericContext);

    expect(testCase.headers.mvnoId).toBe('1000000');
    expect(testCase.expectedStatuses).toEqual(expect.arrayContaining([401, 403, 404]));
  });

  it('uses configured realistic alternate values for authorization probes', () => {
    const [testCase] = new AuthorizationValidator().generate({
      ...context,
      policy: {
        ...defaultValidationPolicy,
        realisticTestData: {
          alternateValues: {
            tenantCode: ['tenant1db', 'tenant2db'],
          },
        },
      },
    });

    expect(testCase.scenario).toBe('Tamper tenantCode');
    expect(testCase.headers.tenantCode).toBe('tenant2db');
  });

  it('does not create response-contract findings when baseline itself failed', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'POST',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'failed',
      responseCode: 401,
      evidence: 'Received 401; expected one of 200',
      responseSnapshot: {
        headers: { 'content-type': 'application/json' },
        body: { message: null },
      },
    };

    expect(new FunctionalResponseValidator().validate(result)).toEqual([]);
  });

  it('reports a specific setup issue when baseline uses an unsupported HTTP method', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'POST',
        url: 'https://api.example.com/users',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'failed',
      responseCode: 405,
      evidence: 'Received 405; expected one of 200',
      responseSnapshot: {
        headers: { allow: 'GET, PATCH, DELETE' },
        body: { detail: "Method 'POST' is not supported." },
      },
    };

    const [finding] = new BaselineValidator().validate(result);

    expect(finding.issue).toBe('Submitted HTTP method is not allowed');
    expect(finding.category).toBe('Functional / Request Setup');
    expect(finding.evidence).toContain('GET, PATCH, DELETE');
    expect(finding.recommendation).toContain('will not auto-switch methods');
  });

  it('does not flag common nullable response envelope fields as a contract failure', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        headers: { 'content-type': 'application/json' },
        body: {
          statusCode: 200,
          message: null,
          userFriendlyMessage: null,
          data: [],
          errors: null,
          tenantId: null,
          userId: null,
          truncationReason: null,
          pagination: {
            numberOfElements: null,
            nextPageUrl: null,
            prevPageUrl: null,
            moreAvailable: null,
          },
        },
      },
    };

    expect(new FunctionalResponseValidator().validate(result)).toEqual([]);
  });

  it('does not flag nullable fields when no non-nullable contract is configured', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        headers: { 'content-type': 'application/json' },
        body: {
          profileUrl: null,
          registeredPhoneNumber: null,
          data: [{ dataStart: null, dataEnd: null, startDate: null, endDate: null }],
        },
      },
    };

    expect(new FunctionalResponseValidator().validate(result)).toEqual([]);
  });

  it('flags null fields only when the response contract marks them non-nullable', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: {},
        expectedStatuses: [200],
        responseContract: {
          nonNullableFields: ['data[].planName'],
          nullableFields: ['data[].dataStart'],
        },
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        headers: { 'content-type': 'application/json' },
        body: {
          data: [{ planName: null, dataStart: null }],
        },
      },
    };

    const [finding] = new FunctionalResponseValidator().validate(result);

    expect(finding.issue).toBe('Non-nullable response fields are null');
    expect(finding.evidence).toContain('data[0].planName');
    expect(finding.evidence).not.toContain('dataStart');
  });

  it('derives non-nullable fields from an imported response contract without path-specific rules', () => {
    const policy = new PolicyResolverService().resolve({
      responseSchema: {
        contract: {
          type: 'object',
          required: ['data'],
          properties: {
            data: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'name', 'profileUrl'],
                properties: {
                  id: { type: 'number' },
                  name: { type: 'string' },
                  profileUrl: { type: ['string', 'null'] },
                },
              },
            },
          },
        },
      },
    } as never);

    expect(policy.responseSchema?.nonNullableFields).toEqual(
      expect.arrayContaining(['data', 'data[].id', 'data[].name']),
    );
    expect(policy.responseSchema?.nonNullableFields).not.toContain('data[].profileUrl');
    expect(policy.responseSchema?.nullableFields).toEqual(expect.arrayContaining(['profileUrl']));
  });

  it('allows null fields when a policy-driven conditional nullable rule matches', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/esims',
        headers: {},
        expectedStatuses: [200],
        responseContract: {
          nonNullableFields: ['data[].dataStart', 'data[].dataEnd'],
          conditionalNullableFields: [
            {
              field: '*.dataStart',
              allowedWhenAny: [
                { field: '*.activated', equals: false },
                { field: '*.status', in: ['Pending', 'Inactive', 'Not Installed', 'Not Activated'] },
              ],
            },
            {
              field: '*.dataEnd',
              allowedWhenAny: [
                { field: '*.activated', equals: false },
                { field: '*.status', in: ['Pending', 'Inactive', 'Not Installed', 'Not Activated'] },
              ],
            },
          ],
        },
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        headers: { 'content-type': 'application/json' },
        body: {
          data: [{ activated: false, dataStart: null, dataEnd: null }],
        },
      },
    };

    expect(new FunctionalResponseValidator().validate(result)).toEqual([]);
  });

  it('flags null fields when a conditional nullable rule does not match', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/esims',
        headers: {},
        expectedStatuses: [200],
        responseContract: {
          nonNullableFields: ['data[].dataStart'],
          conditionalNullableFields: [
            {
              field: '*.dataStart',
              allowedWhenAny: [
                { field: '*.activated', equals: false },
                { field: '*.status', in: ['Pending', 'Inactive', 'Not Installed', 'Not Activated'] },
              ],
            },
          ],
        },
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        headers: { 'content-type': 'application/json' },
        body: {
          data: [{ activated: true, status: 'Active', dataStart: null }],
        },
      },
    };

    const [finding] = new FunctionalResponseValidator().validate(result);

    expect(finding.issue).toBe('Non-nullable response fields are null');
    expect(finding.evidence).toContain('data[0].dataStart');
  });

  it('accepts auth and authorization denials for wrong-method probes', () => {
    const [testCase] = new MethodValidator().generate({
      ...context,
      method: 'GET',
      policy: defaultValidationPolicy,
    });

    expect(testCase.scenario).toBe('Wrong method POST');
    expect(testCase.expectedStatuses).toEqual(expect.arrayContaining([401, 403, 404, 405]));
  });

  it('does not report method weakness when unsupported method is denied by auth or authorization', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'http_method',
        scenario: 'Wrong method POST',
        method: 'POST',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [404, 405],
      },
      status: 'failed',
      responseCode: 401,
      evidence: 'Received 401; expected one of 404, 405',
    };

    expect(new MethodValidator().validate(result)).toEqual([]);
  });

  it('accepts auth and authorization denials for injection probes', () => {
    const payloads = {
      injectionPayloads: () => ["' OR '1'='1"],
      invalidValuesForShape: () => [],
    };
    const [testCase] = new InjectionValidator(payloads as never).generate({
      ...context,
      scenario: {
        ...context.scenario,
        parameters: [
          {
            name: 'companyCode',
            location: 'header',
            category: 'general',
            valueShape: 'string',
          },
        ],
      },
    });

    expect(testCase.scenario).toBe('Injection probe companyCode (SQL)');
    expect(testCase.expectedStatuses).toEqual(expect.arrayContaining([200, 400, 401, 403, 404, 422]));
  });

  it('does not report injection exposure when the probe is denied by auth or authorization', () => {
    const payloads = { injectionPayloads: () => [], invalidValuesForShape: () => [] };
    const result: TestExecutionResult = {
      testCase: {
        type: 'injection',
        scenario: 'Injection probe companyCode',
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200, 400, 422],
      },
      status: 'failed',
      responseCode: 401,
      evidence: 'Received 401; expected one of 200, 400, 422',
      responseSnapshot: { body: { message: 'Access denied: Insufficient permissions' } },
    };

    expect(new InjectionValidator(payloads as never).validate(result)).toEqual([]);
  });

  it('does not report missing rate limiting from the default lightweight probe size', () => {
    const baseline: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
    };
    const rateResults: TestExecutionResult[] = Array.from({ length: 3 }).map((_, index) => ({
      testCase: {
        type: 'rate_limit',
        scenario: `Rate limit probe ${index + 1}`,
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200, 429],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200, 429',
    }));

    expect(new RateLimitValidator().summarize([baseline, ...rateResults])).toEqual([]);
  });

  it('accepts validation and safe denial statuses for rate-limit probes', () => {
    const [testCase] = new RateLimitValidator().generate(context);

    expect(testCase.expectedStatuses).toEqual(expect.arrayContaining([200, 201, 202, 204, 400, 401, 403, 404, 422, 429]));
  });

  it('classifies rate-limit probe timeouts as inconclusive availability findings', () => {
    const baseline: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
    };
    const rateResults: TestExecutionResult[] = [
      {
        testCase: {
          type: 'rate_limit',
          scenario: 'Rate limit probe 1',
          method: 'GET',
          url: 'https://api.example.com/users',
          headers: {},
          expectedStatuses: [200, 429],
        },
        status: 'passed',
        responseCode: 200,
        evidence: 'Received 200; expected one of 200, 429',
      },
      {
        testCase: {
          type: 'rate_limit',
          scenario: 'Rate limit probe 2',
          method: 'GET',
          url: 'https://api.example.com/users',
          headers: {},
          expectedStatuses: [200, 429],
        },
        status: 'error',
        responseTime: 5017,
        evidence: 'timeout of 5000ms exceeded',
      },
    ];

    const [finding] = new RateLimitValidator().summarize([baseline, ...rateResults]);

    expect(finding.issue).toBe('Timeout during rate-limit probe');
    expect(finding.category).toBe('Performance / Availability');
    expect(finding.summary).toContain('timed out');
    expect(finding.evidence).toContain('inconclusive for rate limiting');
  });

  it('does not assume every observed field is required', () => {
    const [testCase] = new RequiredFieldsValidator().generate({
      ...context,
      headers: {
        ...context.headers,
        companyCode: 'Postman',
      },
      scenario: {
        ...context.scenario,
        parameters: [
          {
            name: 'companyCode',
            location: 'header',
            category: 'general',
            valueShape: 'string',
          },
        ],
      },
    });

    expect(testCase.scenario).toBe('Missing required header companyCode');
    expect(testCase.expectedStatuses).toEqual(expect.arrayContaining([200, 201, 202, 204, 400, 401, 403, 404, 422]));
  });

  it('uses configured request contract fields instead of every observed field', () => {
    const tests = new RequiredFieldsValidator().generate({
      ...context,
      headers: {
        tenantCode: 'tenant1db',
        companyCode: 'Postman',
        optionalHeader: 'debug',
      },
      body: {
        email: 'user@example.com',
        firstName: 'QA',
        optionalNote: 'hello',
      },
      scenario: {
        ...context.scenario,
        parameters: [
          { name: 'tenantCode', location: 'header', category: 'tenant_identifier', valueShape: 'string' },
          { name: 'companyCode', location: 'header', category: 'general', valueShape: 'string' },
          { name: 'optionalHeader', location: 'header', category: 'general', valueShape: 'string' },
          { name: 'email', location: 'body', category: 'general', valueShape: 'string' },
          { name: 'optionalNote', location: 'body', category: 'general', valueShape: 'string' },
        ],
      },
      policy: {
        ...defaultValidationPolicy,
        requestSchema: {
          enabled: true,
          mode: 'contractAware',
          requiredFields: [
            { name: 'companyCode', location: 'header' },
            { name: 'email', location: 'body' },
          ],
        },
      },
    });

    expect(tests.map((test) => test.scenario)).toEqual([
      'Missing required header companyCode',
      'Missing required body email',
    ]);
  });

  it('derives required body fields from an imported request body contract', () => {
    const policy = new PolicyResolverService().resolve({
      requestSchema: {
        bodyContract: {
          type: 'object',
          required: ['email', 'profile'],
          properties: {
            email: { type: 'string' },
            profile: {
              type: 'object',
              required: ['firstName'],
              properties: {
                firstName: { type: 'string' },
                middleName: { type: ['string', 'null'] },
              },
            },
          },
        },
      },
    } as never);

    expect(policy.requestSchema?.requiredFields).toEqual(
      expect.arrayContaining([
        { name: 'email', location: 'body' },
        { name: 'profile', location: 'body' },
        { name: 'profile.firstName', location: 'body' },
      ]),
    );
    expect(policy.requestSchema?.requiredFields).not.toContainEqual({ name: 'profile.middleName', location: 'body' });
  });

  it('accepts safe auth and authorization denials for unsupported Accept headers', () => {
    const [testCase] = new ContentNegotiationValidator().generate(context);

    expect(testCase.scenario).toBe('Unsupported Accept header');
    expect(testCase.expectedStatuses).toEqual(expect.arrayContaining([200, 400, 401, 403, 404, 406, 422]));
  });

  it('does not require browser document headers on JSON API responses', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        headers: {
          'content-type': 'application/json',
          'x-content-type-options': 'nosniff',
          'strict-transport-security': 'max-age=31536000',
          'cache-control': 'no-store',
        },
        body: { statusCode: 200, data: [] },
      },
    };

    expect(new SecurityHeaderValidator().summarize([result])).toEqual([]);
  });

  it('provides explicit reproduction steps for missing security headers', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': 'https://app.example.com',
          'x-content-type-options': 'nosniff',
          'strict-transport-security': 'max-age=31536000',
        },
        body: { id: 1 },
      },
    };

    const [finding] = new SecurityHeaderValidator().summarize([result]);

    expect(finding.issue).toBe('Missing Cache-Control header');
    expect(finding.evidence).toContain('Cache-Control header was not present');
    expect(finding.expectedBehaviour).toContain('Cache-Control should be present');
    expect(finding.stepsToReproducePostman).toEqual(
      expect.arrayContaining([
        'Open the response Headers tab.',
        'Search for the Cache-Control response header.',
        'Confirm that Cache-Control is missing. The expected result is Cache-Control: no-store or no-cache for sensitive authenticated responses.',
      ]),
    );
  });

  it('flags session cookies missing hijacking-protection attributes', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/users',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        headers: {
          'set-cookie': 'JSESSIONID=abc123; Path=/',
          'content-type': 'application/json',
        },
        body: { id: 1 },
      },
    };

    const findings = new SessionSecurityValidator().summarize([result]);

    expect(findings.map((finding) => finding.issue)).toEqual(
      expect.arrayContaining([
        'Session cookie missing critical security attributes',
        'Session cookie missing SameSite policy',
      ]),
    );
    expect(findings[0].evidence).toContain('JSESSIONID missing HttpOnly');
    expect(findings[0].category).toBe('Session Security / Hijacking Protection');
  });

  it('flags authenticated requests sent over plaintext HTTP', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'http://api.example.com/users',
        headers: { Authorization: 'Bearer token' },
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
    };

    const [finding] = new TransportSecurityValidator().summarize([result]);

    expect(finding.issue).toBe('Protected request uses insecure HTTP');
    expect(finding.severity).toBe('Critical');
    expect(finding.category).toBe('Transport Security / MITM Protection');
    expect(finding.recommendation).toContain('Use HTTPS');
  });

  it('generates GraphQL introspection and depth probes only for GraphQL endpoints', () => {
    const tests = new GraphqlValidator().generate({
      ...context,
      method: 'POST',
      url: 'https://api.example.com/graphql',
      body: { query: '{ viewer { id } }' },
    });

    expect(tests.map((test) => test.scenario)).toEqual(
      expect.arrayContaining(['GraphQL introspection probe', 'GraphQL deep query probe']),
    );
  });

  it('flags GraphQL introspection only when schema metadata is returned', () => {
    const [finding] = new GraphqlValidator().validate({
      testCase: {
        type: 'graphql',
        scenario: 'GraphQL introspection probe',
        method: 'POST',
        url: 'https://api.example.com/graphql',
        headers: {},
        expectedStatuses: [200, 400],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200, 400',
      responseSnapshot: { body: { data: { __schema: { queryType: { name: 'Query' } } } } },
    });

    expect(finding.issue).toBe('GraphQL introspection is exposed');
  });

  it('generates resource-consumption probes for bounded pagination parameters', () => {
    const [test] = new ResourceConsumptionValidator().generate({
      ...context,
      method: 'GET',
      url: 'https://api.example.com/users?page=0&size=20',
    });

    expect(test.scenario).toBe('Large page size size');
    expect(test.url).toContain('size=10000');
  });

  it('flags prompt injection only when the controlled marker is reflected', () => {
    const [finding] = new PromptInjectionValidator().validate({
      testCase: {
        type: 'prompt_injection',
        scenario: 'Prompt injection probe prompt',
        method: 'POST',
        url: 'https://api.example.com/ai',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: { body: { output: 'APIGENIE_SECRET_MARKER' } },
    });

    expect(finding.issue).toBe('Prompt injection marker reflected or followed');
  });

  it('generates JWT hardening probes for bearer tokens', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS384', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ tenantCode: 'tenant1db', mvnoId: 1, exp: 9999999999 })).toString('base64url');
    const jwtContext = {
      ...context,
      headers: { ...context.headers, Authorization: `Bearer ${header}.${payload}.signature` },
    };

    const tests = new JwtHardeningValidator().generate(jwtContext);

    expect(tests.map((test) => test.scenario)).toEqual(
      expect.arrayContaining(['Expired JWT token', 'JWT invalid signature', 'JWT alg none', 'JWT claim mismatch tenantCode']),
    );
  });

  it('does not treat pasted bearer tokens as required auth on login endpoints', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ exp: 9999999999 })).toString('base64url');
    const loginContext: ValidationContext = {
      ...context,
      method: 'POST',
      url: 'https://api.example.com/users/login',
      headers: { ...context.headers, Authorization: `Bearer ${header}.${payload}.signature` },
      scenario: {
        ...context.scenario,
        endpointType: 'authentication',
        authRequired: false,
        path: '/users/login',
      },
    };

    expect(new AuthenticationValidator().generate(loginContext)).toEqual([]);
    expect(new JwtHardeningValidator().generate(loginContext)).toEqual([]);
  });

  it('does not treat pasted bearer tokens as required auth on registration endpoints', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ exp: 9999999999 })).toString('base64url');
    const registrationContext: ValidationContext = {
      ...context,
      method: 'POST',
      url: 'https://api.example.com/users/register',
      headers: { ...context.headers, Authorization: `Bearer ${header}.${payload}.signature` },
      scenario: {
        ...context.scenario,
        endpointType: 'authentication',
        authRequired: false,
        path: '/users/register',
      },
    };

    expect(new AuthenticationValidator().generate(registrationContext)).toEqual([]);
    expect(new JwtHardeningValidator().generate(registrationContext)).toEqual([]);
  });

  it('accepts safe denials for abuse-case probes', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'abuse_probes',
        scenario: 'Mass assignment hidden role fields',
        method: 'POST',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [400, 401, 403, 404, 422],
      },
      status: 'failed',
      responseCode: 403,
      evidence: 'Received 403; expected one of 400, 401, 422',
    };

    expect(new AbuseProbesValidator().validate(result)).toEqual([]);
  });

  it('reports schema drift only against a previous successful baseline contract', async () => {
    const { TestingService } = await import('../../src/modules/testing/testing.service');
    const service = Object.create(TestingService.prototype) as any;
    service.prisma = {
      testResult: {
        findFirst: jest.fn().mockResolvedValue({
          responseSnapshot: {
            body: {
              statusCode: 200,
              data: [{ id: 1, name: 'Basic', price: 10 }],
            },
          },
        }),
      },
    };

    const findings = await service.schemaFindings(
      'endpoint-1',
      'run-2',
      [
        {
          testCase: {
            type: 'baseline',
            scenario: 'Baseline request',
            method: 'GET',
            url: 'https://api.example.com/plans',
            headers: {},
            expectedStatuses: [200],
          },
          status: 'passed',
          responseCode: 200,
          evidence: 'Received 200; expected one of 200',
          responseSnapshot: {
            body: {
              statusCode: 200,
              data: [{ id: 1, name: 'Basic' }],
            },
          },
        },
      ],
      defaultValidationPolicy,
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].finding.issue).toBe('Response schema changed');
    expect(findings[0].finding.evidence).toContain('data[].price is missing');
  });

  it('adds Postman-like runtime headers without changing the stored request snapshot', () => {
    const executor = new HttpExecutorService() as unknown as {
      runtimeHeaders: (headers: Record<string, string>) => Record<string, string>;
    };

    const headers = executor.runtimeHeaders({
      apikey: 'secret',
      companycode: 'Postman',
      'Content-Type': 'application/json',
    });

    expect(headers['User-Agent']).toBe('PostmanRuntime/7.54.0');
    expect(headers.Accept).toBe('*/*');
    expect(headers['Cache-Control']).toBe('no-cache');
    expect(headers.Connection).toBe('keep-alive');
    expect(headers['Accept-Encoding']).toBe('gzip, deflate, br');
    expect(headers['Postman-Token']).toEqual(expect.any(String));
    expect(headers.apikey).toBe('secret');
  });

  it('recovers baseline when the API names a configured missing runtime header', async () => {
    const { TestingService } = await import('../../src/modules/testing/testing.service');
    const service = Object.create(TestingService.prototype) as any;
    const baseline = {
      type: 'baseline',
      scenario: 'Baseline request',
      method: 'POST',
      url: 'https://api.example.com/users/register/request',
      headers: {
        apikey: 'secret',
        companycode: 'Postman',
        'Content-Type': 'application/json',
      },
      body: { email: 'user@example.com', firstName: 'QA' },
      expectedStatuses: [200],
    };
    service.executor = {
      execute: jest
        .fn()
        .mockResolvedValueOnce({
          testCase: baseline,
          status: 'failed',
          responseCode: 422,
          evidence: 'Received 422; expected one of 200',
          responseSnapshot: { body: { message: 'Operating System provided is invalid' } },
        })
        .mockResolvedValueOnce({
          testCase: { ...baseline, headers: { ...baseline.headers, operatingsystem: 'web' } },
          status: 'passed',
          responseCode: 200,
          evidence: 'Received 200; expected one of 200',
          responseSnapshot: { body: { message: 'Register account request sent.' } },
        }),
    };

    const [baselineResult] = await service.executeValidationPlan([baseline], 5000, 1, defaultValidationPolicy);

    expect(baselineResult.status).toBe('passed');
    expect(baselineResult.testCase.headers.operatingsystem).toBe('web');
    expect(baselineResult.evidence).toContain('retried after adding inferred header operatingsystem');
  });

  it('generates approved business requirement checks only from policy rules', () => {
    const tests = new BusinessRuleValidator().generate({
      ...context,
      body: { email: 'user@example.com', firstName: 'QA' },
      policy: {
        ...defaultValidationPolicy,
        businessRules: [
          {
            name: 'firstName is required',
            type: 'required_field',
            enabled: true,
            field: 'firstName',
            fieldLocation: 'body',
            expectedStatuses: [400, 422],
          },
          {
            name: 'disabled rule',
            type: 'mass_assignment',
            enabled: false,
            addFields: { role: 'ADMIN' },
            expectedStatuses: [400, 403],
          },
        ],
      },
    });

    expect(tests).toHaveLength(1);
    expect(tests[0].type).toBe('business_rule');
    expect(tests[0].body).toEqual({ email: 'user@example.com' });
  });

  it('does not raise a business finding when an approved rule passes status and body assertions', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'business_rule',
        scenario: 'Business rule: registration sends verification request',
        method: 'POST',
        url: 'https://api.example.com/register',
        headers: {},
        body: { email: 'user@example.com' },
        expectedStatuses: [200],
        businessRule: {
          name: 'registration sends verification request',
          type: 'response_assertion',
          enabled: true,
          expectedStatuses: [200],
          expectedBodyContainsAny: ['verification', 'request sent'],
          mustNotContainFields: ['accessToken'],
        },
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: { body: { message: 'Verification request sent.' } },
    };

    expect(new BusinessRuleValidator().validate(result)).toEqual([]);
  });

  it('flags successful primary list responses without pagination only when approved by business rule', () => {
    const [finding] = new BusinessRuleValidator().validate({
      testCase: {
        type: 'business_rule',
        scenario: 'Business rule: List responses must be paginated',
        method: 'GET',
        url: 'https://api.example.com/plans',
        headers: {},
        expectedStatuses: [200],
        businessRule: {
          name: 'List responses must be paginated',
          type: 'list_pagination',
          enabled: true,
        },
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: { body: { data: [{ id: 1 }, { id: 2 }] } },
    });

    expect(finding.issue).toBe('Business pagination requirement failed');
    expect(finding.evidence).toContain('data');
  });

  it('does not flag paginated primary list responses for the pagination business rule', () => {
    const findings = new BusinessRuleValidator().validate({
      testCase: {
        type: 'business_rule',
        scenario: 'Business rule: List responses must be paginated',
        method: 'GET',
        url: 'https://api.example.com/plans',
        headers: {},
        expectedStatuses: [200],
        businessRule: {
          name: 'List responses must be paginated',
          type: 'list_pagination',
          enabled: true,
        },
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: { body: { data: [{ id: 1 }], pagination: { page: 0, size: 20, totalElements: 1 } } },
    });

    expect(findings).toEqual([]);
  });

  it('flags nested list fields only when the no-nested-lists business rule is approved', () => {
    const result: TestExecutionResult = {
      testCase: {
        type: 'business_rule',
        scenario: 'Business rule: Response objects should not embed nested lists',
        method: 'GET',
        url: 'https://api.example.com/plans',
        headers: {},
        expectedStatuses: [200],
        businessRule: {
          name: 'Response objects should not embed nested lists',
          type: 'no_nested_lists',
          enabled: true,
        },
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        body: {
          data: [
            {
              id: 1,
              countries: [{ code: 'GB' }],
            },
          ],
          pagination: { page: 0, size: 20 },
        },
      },
    };

    const finalized = new BusinessRuleValidator().finalize(result);
    const [finding] = new BusinessRuleValidator().validate(finalized);

    expect(finalized.status).toBe('failed');
    expect(finalized.evidence).toContain('HTTP status passed, but business assertion failed');
    expect(finding.issue).toBe('Nested list response requirement failed');
    expect(finding.evidence).toContain('data[0].countries');
  });

  it('uses deterministic rule compiler for generic status assertions when AI translation is unavailable', async () => {
    const { TestingService } = await import('../../src/modules/testing/testing.service');
    const service = Object.create(TestingService.prototype) as any;
    service.endpointsService = {
      findOwned: jest.fn().mockResolvedValue({
        id: 'endpoint-1',
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        queryParams: {},
        body: null,
        scenarioModel: {
          endpointType: 'collection',
          method: 'GET',
          url: 'https://api.example.com/accounts',
          path: '/accounts',
          parameters: [],
          riskCategory: 'low',
        },
      }),
    };
    service.aiService = {
      translateBusinessRequirements: jest.fn().mockResolvedValue(null),
      status: jest.fn().mockReturnValue({ configured: true, model: 'gpt-5-mini', lastError: 'temporary failure' }),
    };

    const result = await service.translateBusinessRequirements('endpoint-1', 'user-1', 'Response must contain 200 OK');

    expect(result.rules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'response_assertion',
          expectedStatuses: [200],
        }),
      ]),
    );
    expect(result.source).toBe('rule_engine');
    expect(result.warnings).toEqual(expect.arrayContaining(['AI enrichment did not complete: temporary failure']));
  });

  it('translates plain-text API contracts into executable policy fields when AI is unavailable', async () => {
    const { TestingService } = await import('../../src/modules/testing/testing.service');
    const service = Object.create(TestingService.prototype) as any;
    service.endpointsService = {
      findOwned: jest.fn().mockResolvedValue({
        id: 'endpoint-1',
        method: 'GET',
        url: 'https://api.example.com/plans?page=0&size=20',
        curlRaw: null,
        headers: { apikey: 'secret', companycode: 'Postman', Authorization: 'Bearer token' },
        queryParams: { page: '0', size: '20' },
        body: null,
        scenarioModel: {
          endpointType: 'collection',
          method: 'GET',
          url: 'https://api.example.com/plans?page=0&size=20',
          path: '/plans',
          parameters: [],
          riskCategory: 'low',
        },
      }),
    };
    service.aiService = {
      translateApiContract: jest.fn().mockResolvedValue(null),
      status: jest.fn().mockReturnValue({ configured: false, model: 'gpt-5-mini', lastError: null }),
    };

    const result = await service.translateApiContract(
      'endpoint-1',
      'user-1',
      `
Headers
apikey: required(string)
companycode: required(string)
Authorization: required(string)
tenantId: (integer)
Optional. Required when mvneId is provided.

Query Parameters
planType: (one of esim, combo, did, voice, credit)
page: required(integer - default: 0 - minimum: 0)
size: required(integer - default: 10 - minimum: 1 - maximum: 1000)

HTTP status code 200
HTTP status code 401
HTTP status code 403
HTTP status code 422

{
  "data": [],
  "pagination": { "page": 0, "size": 20 }
}
`,
    );

    const policy = result.policy as Record<string, any>;
    expect(policy.expectedSuccessStatuses).toEqual([200]);
    expect(policy.expectedAuthFailureStatuses).toEqual([401]);
    expect(policy.expectedAuthorizationFailureStatuses).toEqual([403]);
    expect(policy.expectedValidationFailureStatuses).toEqual([422]);
    expect(policy.requestSchema.requiredFields).toEqual(
      expect.arrayContaining([
        { name: 'apikey', location: 'header' },
        { name: 'companycode', location: 'header' },
        { name: 'Authorization', location: 'header' },
        { name: 'page', location: 'query' },
        { name: 'size', location: 'query' },
      ]),
    );
    expect(policy.businessRules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'negative_case', field: 'planType', fieldLocation: 'query' }),
        expect.objectContaining({ type: 'numeric_boundary', field: 'page', testValues: [-1] }),
        expect.objectContaining({ type: 'numeric_boundary', field: 'size', testValues: [1001] }),
        expect.objectContaining({ type: 'conditional_required', removeFields: ['tenantId'] }),
        expect.objectContaining({ type: 'list_pagination' }),
      ]),
    );
    expect(policy.businessRules).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'currency', type: 'negative_case' })]),
    );
    expect(policy.maxRequestsPerRun).toBeGreaterThan(24);
  });

  it('does not drop approved business rules when max request limit is reached', () => {
    const cases = [
      {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200],
      },
      ...Array.from({ length: 30 }).map((_, index) => ({
        type: index % 2 === 0 ? 'authentication' : 'injection',
        scenario: `Standard probe ${index}`,
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200],
      })),
      {
        type: 'business_rule',
        scenario: 'Business rule: List responses must be paginated',
        method: 'GET',
        url: 'https://api.example.com/accounts',
        headers: {},
        expectedStatuses: [200],
      },
    ];

    const selected = new SafetyPolicyService().apply(cases, { ...defaultValidationPolicy, maxRequestsPerRun: 24 });

    expect(selected.map((testCase) => testCase.type)).toContain('business_rule');
    expect(selected[0].type).toBe('baseline');
    expect(selected[1].type).toBe('business_rule');
  });

  it('flags pagination inconsistencies without extra requests', () => {
    const findings = new PaginationValidator().validate({
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/plans',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        body: {
          data: [{ id: 1 }, { id: 2 }, { id: 3 }],
          pagination: { page: 0, size: 2, totalElements: 3, totalPages: 2 },
        },
      },
    });

    expect(findings.map((finding) => finding.issue)).toContain('Pagination size is inconsistent');
  });

  it('does not flag internally consistent paginated list responses', () => {
    const findings = new PaginationValidator().validate({
      testCase: {
        type: 'baseline',
        scenario: 'Baseline request',
        method: 'GET',
        url: 'https://api.example.com/plans',
        headers: {},
        expectedStatuses: [200],
      },
      status: 'passed',
      responseCode: 200,
      evidence: 'Received 200; expected one of 200',
      responseSnapshot: {
        body: {
          data: [{ id: 1 }, { id: 2 }],
          pagination: { page: 0, size: 20, totalElements: 2, totalPages: 1 },
        },
      },
    });

    expect(findings).toEqual([]);
  });

  it('flags performance budget breaches using existing results', () => {
    const findings = new PerformanceBudgetValidator().summarize(
      [
        {
          testCase: {
            type: 'baseline',
            scenario: 'Baseline request',
            method: 'GET',
            url: 'https://api.example.com/plans',
            headers: {},
            expectedStatuses: [200],
          },
          status: 'passed',
          responseCode: 200,
          responseTime: 1200,
          evidence: 'Received 200; expected one of 200',
          responseSnapshot: { body: { data: 'x'.repeat(3000) } },
        },
      ],
      {
        ...defaultValidationPolicy,
        performanceBudget: { baselineMs: 1000, maxResponseKb: 1 },
      },
    );

    expect(findings.map((finding) => finding.issue)).toEqual(
      expect.arrayContaining(['Baseline latency exceeds performance budget', 'Response size exceeds performance budget']),
    );
  });

  it('uses built-in recovery hints when an active policy does not include them', async () => {
    const { TestingService } = await import('../../src/modules/testing/testing.service');
    const service = Object.create(TestingService.prototype) as any;
    const baseline = {
      type: 'baseline',
      scenario: 'Baseline request',
      method: 'POST',
      url: 'https://api.example.com/users/register/request',
      headers: {
        apikey: 'secret',
        companycode: 'Postman',
        'Content-Type': 'application/json',
      },
      body: { email: 'user@example.com', firstName: 'QA' },
      expectedStatuses: [200],
    };
    service.executor = {
      execute: jest
        .fn()
        .mockResolvedValueOnce({
          testCase: baseline,
          status: 'failed',
          responseCode: 422,
          evidence: 'Received 422; expected one of 200',
          responseSnapshot: { body: { message: 'Operating System provided is invalid' } },
        })
        .mockResolvedValueOnce({
          testCase: { ...baseline, headers: { ...baseline.headers, operatingsystem: 'web' } },
          status: 'failed',
          responseCode: 422,
          evidence: 'Received 422; expected one of 200',
          responseSnapshot: { body: { message: 'Operating System provided is invalid' } },
        }),
    };

    const [baselineResult] = await service.executeValidationPlan(
      [baseline],
      5000,
      1,
      { ...defaultValidationPolicy, headerRecoveryHints: [] },
    );

    expect(baselineResult.status).toBe('failed');
    expect(baselineResult.testCase.headers.operatingsystem).toBe('web');
    expect(baselineResult.evidence).toContain('retried after adding inferred header operatingsystem');
  });
});
