import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class ContentNegotiationValidator implements Validator {
  name = 'content_negotiation';

  generate(context: ValidationContext): TestCase[] {
    return [
      {
        type: this.name,
        scenario: 'Unsupported Accept header',
        method: context.method,
        url: context.url,
        headers: { ...context.headers, Accept: 'application/xml' },
        body: context.body,
        expectedStatuses: [
          ...new Set([
            ...context.policy.expectedSuccessStatuses,
            ...context.policy.expectedValidationFailureStatuses,
            ...context.policy.expectedAuthFailureStatuses,
            ...context.policy.expectedAuthorizationFailureStatuses,
            406,
          ]),
        ],
      },
    ];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    return [
      {
        issue: 'Content negotiation validation failed',
        severity: 'Minor',
        category: 'Functional / Content Negotiation',
        summary: 'Endpoint did not handle an unsupported Accept header with a configured safe response.',
        evidence: result.evidence,
        impact: 'Clients may receive inconsistent content types or confusing errors.',
        recommendation: 'Return a supported response format or a consistent 406/validation error for unsupported Accept headers.',
        expectedBehaviour: 'The API should handle unsupported Accept headers consistently.',
        retestCriteria: 'Repeat with the unsupported Accept header and confirm a configured safe response.',
        scenario: result.testCase.scenario,
      },
    ];
  }
}
