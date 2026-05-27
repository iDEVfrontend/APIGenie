import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class AuthenticationValidator implements Validator {
  name = 'authentication';

  generate(context: ValidationContext): TestCase[] {
    if (this.isTokenIssuanceEndpoint(context)) return [];
    const authHeader = Object.keys(context.headers).find((key) => key.toLowerCase() === 'authorization');
    if (!authHeader) return [];
    const withoutAuth = { ...context.headers };
    delete withoutAuth[authHeader];
    return [
      {
        type: this.name,
        scenario: 'Missing auth header',
        method: context.method,
        url: context.url,
        headers: withoutAuth,
        body: context.body,
        expectedStatuses: context.policy.expectedAuthFailureStatuses,
      },
      {
        type: this.name,
        scenario: 'Empty bearer token',
        method: context.method,
        url: context.url,
        headers: { ...context.headers, [authHeader]: 'Bearer ' },
        body: context.body,
        expectedStatuses: context.policy.expectedAuthFailureStatuses,
      },
      {
        type: this.name,
        scenario: 'Wrong authorization scheme',
        method: context.method,
        url: context.url,
        headers: { ...context.headers, [authHeader]: context.headers[authHeader].replace(/^Bearer\s+/i, 'Basic ') },
        body: context.body,
        expectedStatuses: context.policy.expectedAuthFailureStatuses,
      },
      {
        type: this.name,
        scenario: 'Malformed bearer token',
        method: context.method,
        url: context.url,
        headers: { ...context.headers, [authHeader]: 'Bearer invalid-token' },
        body: context.body,
        expectedStatuses: context.policy.expectedAuthFailureStatuses,
      },
    ];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    return [
      {
        issue: 'Authentication validation failed',
        severity: 'Critical',
        category: 'Authentication / Error Handling',
        summary: 'Endpoint does not return the configured authentication failure response when invalid or missing credentials are supplied.',
        evidence: result.evidence,
        impact: 'Unauthenticated requests may reach business logic, causing server errors and possible information leakage.',
        recommendation: 'Move authentication validation to middleware/guard level and return a consistent authentication failure response for missing, expired, malformed, or invalid credentials.',
        expectedBehaviour: 'The API should reject the request before executing business logic.',
        retestCriteria: 'Repeat the request with missing or invalid credentials and confirm that the API returns the configured authentication failure response.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private isTokenIssuanceEndpoint(context: ValidationContext): boolean {
    return context.scenario.endpointType === 'authentication' && context.scenario.authRequired === false;
  }
}
