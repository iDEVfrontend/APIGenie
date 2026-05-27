import { Injectable } from '@nestjs/common';
import { PayloadLibraryService } from '../payloads/payload-library.service';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class InputValidationValidator implements Validator {
  name = 'input_validation';

  constructor(private readonly payloads: PayloadLibraryService) {}

  generate(context: ValidationContext): TestCase[] {
    return context.scenario.parameters
      .filter((parameter) => parameter.location === 'body' && parameter.category !== 'sensitive')
      .slice(0, 5)
      .flatMap((parameter) =>
        this.payloads.invalidValuesForShape(parameter.valueShape).slice(0, 2).map((value) => ({
          type: this.name,
          scenario: `Invalid ${parameter.name}`,
          method: context.method,
          url: context.url,
          headers: context.headers,
          body: this.mutateBody(context.body, parameter.name, value),
          expectedStatuses: [
            ...new Set([
              ...context.policy.expectedValidationFailureStatuses,
              ...context.policy.expectedAuthFailureStatuses,
              ...context.policy.expectedAuthorizationFailureStatuses,
            ]),
          ],
        })),
      );
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    return [
      {
        issue: 'Input validation weakness',
        severity: 'Major',
        category: 'Input Validation / Error Handling',
        summary: 'Endpoint did not return the configured validation error response for malformed input.',
        evidence: result.evidence,
        impact: 'The endpoint may accept malformed or invalid input.',
        recommendation: 'Apply server-side schema validation and reject invalid values consistently.',
        expectedBehaviour: 'The API should reject malformed input with the configured validation error response.',
        retestCriteria: 'Repeat the invalid input request and confirm that the API returns the configured validation error response.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private mutateBody(body: unknown, dottedName: string, value: unknown): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const clone = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
    const parts = dottedName.split('.');
    let cursor: Record<string, unknown> = clone;
    for (const part of parts.slice(0, -1)) {
      if (!cursor[part] || typeof cursor[part] !== 'object') return clone;
      cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = value;
    return clone;
  }
}
