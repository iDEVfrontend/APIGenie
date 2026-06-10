export type EffectiveValidationPolicy = {
  expectedSuccessStatuses: number[];
  expectedAuthFailureStatuses: number[];
  expectedAuthorizationFailureStatuses: number[];
  expectedValidationFailureStatuses: number[];
  expectedMethodRejectionStatuses: number[];
  throttlingStatuses: number[];
  allowedProtocols: string[];
  allowedDomains: string[];
  blockPrivateNetworks: boolean;
  maxRequestsPerRun: number;
  requestTimeoutMs: number;
  responseTimeThresholdMs: number;
  performanceBudget?: {
    baselineMs?: number;
    p95Ms?: number;
    maxResponseKb?: number;
    maxVarianceMs?: number;
    regressionMultiplier?: number;
  };
  performanceChecks?: {
    warmProbeCount?: number;
    concurrencyProbeCount?: number;
    allowDisruptive?: boolean;
  };
  executionConcurrency: number;
  rateLimitBurstSize: number;
  destructiveMethodsAllowed: boolean;
  mutationMethodsAllowed: string[];
  sensitiveFieldPatterns: string[];
  tenantFieldPatterns: string[];
  userFieldPatterns: string[];
  accountFieldPatterns: string[];
  roleFieldPatterns: string[];
  financialFieldPatterns: string[];
  securityHeaders: string[];
  authSetup?: {
    enabled?: boolean;
    curlRaw?: string;
    tokenJsonPath?: string;
    targetHeader?: string;
    prefix?: string;
    tokenTtlSeconds?: number;
    refreshSkewSeconds?: number;
  };
  realisticTestData?: {
    alternateValues?: Record<string, unknown[]>;
  };
  requestSchema?: {
    enabled?: boolean;
    mode?: 'contractAware';
    requiredFields?: Array<{
      name: string;
      location: 'header' | 'query' | 'body';
    }>;
    bodyContract?: unknown;
  };
  responseSchema?: {
    enabled?: boolean;
    mode?: 'contractAware';
    flagNullOnlyWhen?: 'fieldIsRequiredAndNonNullable';
    contract?: unknown;
    nonNullableFields?: string[];
    nullableFields?: string[];
    conditionalNullableFields?: Array<{
      field: string;
      allowedWhen?: {
        field: string;
        equals?: unknown;
        notEquals?: unknown;
        in?: unknown[];
        exists?: boolean;
      };
      allowedWhenAny?: Array<{
        field: string;
        equals?: unknown;
        notEquals?: unknown;
        in?: unknown[];
        exists?: boolean;
      }>;
    }>;
    severity?: {
      nullableAllowed?: 'suppress';
      requiredFieldNull?: 'major' | 'minor' | 'critical';
      unknownFieldNull?: 'suppress' | 'informational';
    };
  };
  headerRecoveryHints?: Array<{
    messagePattern: string;
    headerName: string;
    headerValue: string;
  }>;
  businessRules?: BusinessValidationRule[];
};

export type BusinessValidationRule = {
  id?: string;
  name: string;
  type:
    | 'required_field'
    | 'negative_case'
    | 'numeric_boundary'
    | 'mass_assignment'
    | 'conditional_required'
    | 'response_assertion'
    | 'list_pagination'
    | 'no_nested_lists';
  enabled?: boolean;
  field?: string;
  fieldLocation?: 'header' | 'query' | 'body' | 'response' | 'any';
  removeField?: string;
  removeFields?: string[];
  setFields?: Record<string, unknown>;
  addFields?: Record<string, unknown>;
  testValues?: unknown[];
  expectedStatuses?: number[];
  expectedBodyContainsAny?: string[];
  mustContainFields?: string[];
  mustNotContainFields?: string[];
  summary?: string;
};

export const defaultValidationPolicy: EffectiveValidationPolicy = {
  expectedSuccessStatuses: [200, 201, 202, 204],
  expectedAuthFailureStatuses: [401],
  expectedAuthorizationFailureStatuses: [403, 404],
  expectedValidationFailureStatuses: [400, 422],
  expectedMethodRejectionStatuses: [404, 405],
  throttlingStatuses: [429],
  allowedProtocols: ['https:', 'http:'],
  allowedDomains: [],
  blockPrivateNetworks: true,
  maxRequestsPerRun: 24,
  requestTimeoutMs: 5000,
  responseTimeThresholdMs: 3000,
  performanceBudget: {
    baselineMs: 3000,
    p95Ms: 4000,
    maxResponseKb: 512,
    maxVarianceMs: 1500,
    regressionMultiplier: 2,
  },
  performanceChecks: {
    warmProbeCount: 2,
    concurrencyProbeCount: 2,
    allowDisruptive: false,
  },
  executionConcurrency: 4,
  rateLimitBurstSize: 3,
  destructiveMethodsAllowed: false,
  mutationMethodsAllowed: ['GET', 'POST'],
  sensitiveFieldPatterns: ['password', 'token', 'secret', 'apiKey', 'authorization', 'cookie', 'session'],
  tenantFieldPatterns: ['tenant', 'tenantCode', 'tenantId', 'mvno', 'mvne'],
  userFieldPatterns: ['userId', 'customerId', 'profileId'],
  accountFieldPatterns: ['accountId', 'walletId', 'orderId', 'transactionId', 'resourceId'],
  roleFieldPatterns: ['role', 'permission', 'scope'],
  financialFieldPatterns: ['amount', 'balance', 'price', 'fee', 'currency'],
  securityHeaders: [
    'content-security-policy',
    'x-content-type-options',
    'strict-transport-security',
    'cache-control',
    'access-control-allow-origin',
  ],
  authSetup: { enabled: false, tokenTtlSeconds: 900, refreshSkewSeconds: 120 },
  realisticTestData: { alternateValues: {} },
  requestSchema: {
    enabled: true,
    mode: 'contractAware',
    requiredFields: [],
    bodyContract: undefined,
  },
  responseSchema: {
    enabled: true,
    mode: 'contractAware',
    flagNullOnlyWhen: 'fieldIsRequiredAndNonNullable',
    nonNullableFields: [],
    nullableFields: [
      'profileUrl',
      'imageUrl',
      'avatarUrl',
      'phoneNumber',
      'registeredPhoneNumber',
      'registeredPhoneNum',
      'middleName',
      'description',
      'notes',
      'customZoneId',
      'startDate',
      'endDate',
      'dataStart',
      'dataEnd',
    ],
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
    severity: {
      nullableAllowed: 'suppress',
      requiredFieldNull: 'major',
      unknownFieldNull: 'suppress',
    },
  },
  headerRecoveryHints: [
    {
      messagePattern: 'operating\\s*system.*invalid|invalid.*operating\\s*system',
      headerName: 'operatingsystem',
      headerValue: 'web',
    },
  ],
  businessRules: [],
};
