import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class ResourceConsumptionValidator implements Validator {
  name = 'resource_consumption';

  generate(context: ValidationContext): TestCase[] {
    if (context.method !== 'GET') return [];
    const parsed = new URL(context.url);
    const pageSizeParam = ['size', 'limit', 'pageSize', 'perPage'].find((name) => parsed.searchParams.has(name));
    if (!pageSizeParam) return [];
    parsed.searchParams.set(pageSizeParam, '10000');
    return [
      {
        type: this.name,
        scenario: `Large page size ${pageSizeParam}`,
        method: context.method,
        url: parsed.toString(),
        headers: context.headers,
        body: context.body,
        expectedStatuses: [
          ...new Set([
            ...context.policy.expectedSuccessStatuses,
            ...context.policy.expectedValidationFailureStatuses,
            ...context.policy.expectedAuthFailureStatuses,
            ...context.policy.expectedAuthorizationFailureStatuses,
          ]),
        ],
      },
    ];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'error') {
      return [this.finding('Large resource request timed out', 'Major', result.evidence, result)];
    }
    if (result.status !== 'passed') return [];
    if ((result.responseTime ?? 0) > 5000) {
      return [
        this.finding(
          'Large resource request is slow',
          'Minor',
          `Large resource request completed in ${result.responseTime}ms.`,
          result,
        ),
      ];
    }
    return [];
  }

  private finding(
    issue: string,
    severity: 'Critical' | 'Major' | 'Minor',
    evidence: string,
    result: TestExecutionResult,
  ): FindingDraft {
    return {
      issue,
      severity,
      category: 'Resource Consumption / Performance',
      summary: evidence,
      evidence,
      impact: 'Attackers may abuse expensive pagination or large-result operations to consume API resources.',
      recommendation: 'Enforce maximum page sizes, quotas, and server-side pagination bounds.',
      expectedBehaviour: 'Large resource requests should be capped, rejected with validation errors, or served within the configured performance policy.',
      retestCriteria: 'Repeat the large page-size request and confirm it is capped, rejected, or performs within policy.',
      scenario: result.testCase.scenario,
    };
  }
}
