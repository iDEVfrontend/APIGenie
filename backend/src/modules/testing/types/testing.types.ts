import { BusinessValidationRule, EffectiveValidationPolicy } from '../../../config/validation.config';

export type ParsedRequest = {
  method: string;
  url: string;
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  body?: unknown;
};

export type ClassifiedParameter = {
  name: string;
  location: 'header' | 'query' | 'body';
  category: string;
  valueShape: string;
};

export type ApiScenario = {
  endpointType: string;
  endpointProfile?: string;
  authRequired?: boolean;
  authType?: string;
  method: string;
  url: string;
  path: string;
  contentType?: string;
  parameters: ClassifiedParameter[];
  riskCategory: 'low' | 'medium' | 'high';
};

export type ValidationContext = {
  endpointId: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  body?: unknown;
  scenario: ApiScenario;
  policy: EffectiveValidationPolicy;
};

export type TestCase = {
  type: string;
  scenario: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: unknown;
  expectedStatuses: number[];
  expectedHeaders?: Record<string, string[]>;
  responseContract?: {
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
  skipExecution?: boolean;
  skipReason?: string;
  businessRule?: BusinessValidationRule;
  probeDetails?: {
    objective?: string;
    sequence?: number;
    total?: number;
    intensity?: string;
    expectedSignal?: string;
  };
  decisionTrace?: {
    whyThisRan?: string;
    expectedStatusSource?: string;
    ruleSource?: string;
    authDecision?: string;
    policySource?: string;
    blockedReason?: string;
  };
};

export type TestExecutionResult = {
  testCase: TestCase;
  status: 'passed' | 'failed' | 'blocked' | 'error';
  responseCode?: number;
  responseTime?: number;
  evidence: string;
  responseSnapshot?: unknown;
};

export type FindingDraft = {
  issue: string;
  severity: 'Critical' | 'Major' | 'Minor';
  category?: string;
  summary?: string;
  evidence: string;
  impact: string;
  recommendation: string;
  expectedBehaviour?: string;
  stepsToReproducePostman?: string[];
  retestCriteria?: string;
  scenario: string;
};
