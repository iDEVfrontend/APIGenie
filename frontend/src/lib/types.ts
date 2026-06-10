export type User = {
  id: string;
  email: string;
  fullName?: string | null;
  role: string;
};

export type AuthResponse = {
  user: User;
  accessToken: string;
  refreshToken: string;
};

export type Project = {
  id: string;
  name: string;
  description?: string | null;
  environment: string;
  baseUrl: string;
  status: string;
  createdAt: string;
};

export type Endpoint = {
  id: string;
  projectId: string;
  name?: string | null;
  method: string;
  url: string;
  curlRaw?: string | null;
  authType?: string | null;
  contentType?: string | null;
  scenarioModel?: unknown;
  createdAt: string;
};

export type Finding = {
  id: string;
  issue: string;
  severity: string;
  evidence?: string | null;
  impact?: string | null;
  recommendation?: string | null;
  details?: FindingDetails | null;
  aiSummary?: string | null;
  scenario?: string | null;
};

export type FindingDetails = {
  title?: string;
  severity?: string;
  category?: string;
  summary?: string;
  evidence?: {
    actualStatus?: number | null;
    expectedStatus?: number[];
    testScenario?: string;
    responseTime?: number | null;
  };
  reproductionRequest?: {
    method?: string;
    url?: string;
    headers?: Record<string, string>;
    body?: unknown;
    curl?: string;
  } | null;
  impact?: string;
  stepsToReproducePostman?: string[];
  expectedBehaviour?: string;
  recommendedFix?: string;
  decisionTrace?: {
    whyFindingWasRaised?: string;
    severityRationale?: string;
    sourceRule?: string;
    expectedStatusSource?: string;
  };
  aiReview?: {
    confidence?: string;
    falsePositiveRisk?: string;
    recommendedSeverity?: string;
    reason?: string;
    recommendedNextStep?: string;
  };
};

export type TestResult = {
  id: string;
  testType: string;
  scenario: string;
  status: string;
  responseCode?: number | null;
  responseTime?: number | null;
  evidence?: string | null;
  requestSnapshot?: unknown;
  responseSnapshot?: unknown;
};

export type TestRun = {
  id: string;
  endpointId: string;
  status: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  durationMs?: number | null;
  aiSuggestions?: unknown;
  results: TestResult[];
  findings: Finding[];
};

export type CoverageSummary = {
  generatedTests?: number;
  selectedTests?: number;
  omittedTestTypes?: string[];
  items?: Array<{
    area: string;
    status: string;
    reason: string;
  }>;
};

export type Report = {
  id: string;
  projectId: string;
  testRunId?: string | null;
  format: 'html' | 'pdf' | string;
  content: string;
  generatedAt: string;
};

export type ValidationPolicy = {
  id: string;
  projectId?: string | null;
  endpointId?: string | null;
  name: string;
  scope: string;
  rules: Record<string, unknown>;
  isActive: boolean;
  updatedAt?: string;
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

export type BusinessRuleTranslation = {
  source?: 'ai' | 'hybrid' | 'rule_engine' | 'unavailable';
  ai?: AiStatus;
  rules: BusinessValidationRule[];
  warnings: string[];
};

export type ApiContractTranslation = {
  source?: 'ai' | 'hybrid' | 'rule_engine' | 'unavailable';
  ai?: AiStatus;
  policy: Record<string, unknown>;
  warnings: string[];
};

export type AiStatus = {
  configured: boolean;
  model: string;
  lastError?: string | null;
};

export type RequestReadiness = {
  endpointId: string;
  method: string;
  url: string;
  authRequired: boolean | null;
  authType?: string | null;
  endpointType: string;
  endpointProfile?: string | null;
  contentType?: string | null;
  parsedFields: Array<{
    name: string;
    location: string;
    category: string;
    valueShape: string;
  }>;
  policy: Record<string, unknown>;
  checks: Array<{
    name: string;
    status: 'passed' | 'failed';
    message: string;
  }>;
};
