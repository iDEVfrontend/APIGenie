import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class MethodValidator implements Validator {
  name = 'http_method';

  generate(context: ValidationContext): TestCase[] {
    const alternateMethod = context.method === 'GET' ? 'POST' : 'GET';
    if (!context.policy.mutationMethodsAllowed.includes(alternateMethod)) return [];
    return [
      {
        type: this.name,
        scenario: `Wrong method ${alternateMethod}`,
        method: alternateMethod,
        url: context.url,
        headers: context.headers,
        body: alternateMethod === 'GET' ? undefined : context.body,
        expectedStatuses: this.uniqueStatuses([
          ...context.policy.expectedMethodRejectionStatuses,
          ...context.policy.expectedAuthFailureStatuses,
          ...context.policy.expectedAuthorizationFailureStatuses,
        ]),
      },
    ];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    if (result.responseCode && [401, 403].includes(result.responseCode)) return [];
    return [
      {
        issue: 'HTTP method validation weakness',
        severity: 'Minor',
        category: 'HTTP Method Handling',
        summary: 'Endpoint did not reject an unsupported HTTP method with the configured method rejection response.',
        evidence: result.evidence,
        impact: 'The endpoint may process unsupported HTTP methods.',
        recommendation: 'Restrict each route to expected HTTP methods and reject unsupported methods.',
        expectedBehaviour: 'The API should reject unsupported methods with the configured method rejection response.',
        retestCriteria: 'Repeat the request with the unsupported method and confirm that the API rejects it consistently.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private uniqueStatuses(statuses: number[]): number[] {
    return [...new Set(statuses)];
  }
}
