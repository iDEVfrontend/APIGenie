import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class BaselineValidator implements Validator {
  name = 'baseline';

  generate(context: ValidationContext): TestCase[] {
    return [
      {
        type: this.name,
        scenario: 'Baseline request',
        method: context.method,
        url: context.url,
        headers: context.headers,
        body: context.body,
        expectedStatuses: context.policy.expectedSuccessStatuses,
        responseContract: context.policy.responseSchema,
      },
    ];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    if (result.responseCode === 405) {
      const allowedMethods = this.allowedMethods(result);
      return [
        {
          issue: 'Submitted HTTP method is not allowed',
          severity: 'Minor',
          category: 'Functional / Request Setup',
          summary: `The baseline request used ${result.testCase.method}, but the endpoint rejected that method.`,
          evidence: allowedMethods
            ? `${result.evidence}. Server Allow header: ${allowedMethods}.`
            : result.evidence,
          impact:
            'APIGenie cannot safely validate this endpoint because the submitted baseline request does not match a supported server route.',
          recommendation:
            'Use the exact method supported by the endpoint, or create a separate endpoint entry for the route and method you want to validate. APIGenie will not auto-switch methods because that would validate a different API scenario.',
          expectedBehaviour:
            allowedMethods
              ? `The submitted baseline method should be one of the server-supported methods: ${allowedMethods}.`
              : 'The submitted baseline method should be supported by the endpoint.',
          retestCriteria:
            'Update the request method or endpoint URL, rerun the baseline request, and confirm it returns a configured success status before running deeper validations.',
          scenario: result.testCase.scenario,
        },
      ];
    }
    return [
      {
        issue: 'Unexpected baseline response',
        severity: 'Major',
        category: 'Functional / Baseline',
        summary: 'The original request did not return a configured success response.',
        evidence: result.evidence,
        impact: 'The API did not respond according to the configured success policy.',
        recommendation: 'Verify the request, expected status policy, authentication, and target environment.',
        expectedBehaviour: 'The baseline request should return one of the configured success statuses.',
        retestCriteria: 'Repeat the original request and confirm that it returns the configured success response.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private allowedMethods(result: TestExecutionResult): string | null {
    const headers = (result.responseSnapshot as { headers?: Record<string, unknown> } | undefined)?.headers ?? {};
    const match = Object.entries(headers).find(([key]) => key.toLowerCase() === 'allow');
    return match ? String(match[1]) : null;
  }
}
