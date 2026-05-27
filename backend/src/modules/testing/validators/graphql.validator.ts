import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class GraphqlValidator implements Validator {
  name = 'graphql';

  generate(context: ValidationContext): TestCase[] {
    if (!this.isGraphql(context)) return [];
    return [
      {
        type: this.name,
        scenario: 'GraphQL introspection probe',
        method: 'POST',
        url: context.url,
        headers: { ...context.headers, 'Content-Type': 'application/json' },
        body: { query: '{ __schema { queryType { name } types { name } } }' },
        expectedStatuses: [
          ...new Set([
            ...context.policy.expectedValidationFailureStatuses,
            ...context.policy.expectedAuthFailureStatuses,
            ...context.policy.expectedAuthorizationFailureStatuses,
            200,
          ]),
        ],
      },
      {
        type: this.name,
        scenario: 'GraphQL deep query probe',
        method: 'POST',
        url: context.url,
        headers: { ...context.headers, 'Content-Type': 'application/json' },
        body: { query: 'query { node { node { node { node { node { id } } } } } }' },
        expectedStatuses: [
          ...new Set([
            ...context.policy.expectedValidationFailureStatuses,
            ...context.policy.expectedAuthFailureStatuses,
            ...context.policy.expectedAuthorizationFailureStatuses,
            200,
          ]),
        ],
      },
    ];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'error') return [this.finding('GraphQL probe caused execution error', 'Major', result.evidence, result)];
    const bodyText = JSON.stringify(result.responseSnapshot ?? '').toLowerCase();
    if (result.testCase.scenario.includes('introspection') && bodyText.includes('__schema') && bodyText.includes('querytype')) {
      return [
        this.finding(
          'GraphQL introspection is exposed',
          'Major',
          'GraphQL introspection response exposed schema metadata.',
          result,
        ),
      ];
    }
    if (result.testCase.scenario.includes('deep query') && result.status === 'passed' && result.responseCode === 200) {
      return [
        this.finding(
          'GraphQL depth limiting may be missing',
          'Minor',
          'Deep GraphQL query completed successfully. This is a risk signal, not proof of exploitability.',
          result,
        ),
      ];
    }
    return [];
  }

  private isGraphql(context: ValidationContext): boolean {
    const body = context.body as { query?: unknown } | undefined;
    return /graphql/i.test(new URL(context.url).pathname) || typeof body?.query === 'string';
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
      category: 'GraphQL Security',
      summary: evidence,
      evidence,
      impact: 'GraphQL metadata or expensive nested queries may help attackers map or stress the API.',
      recommendation: 'Disable introspection in production where appropriate, enforce query depth/complexity limits, and monitor GraphQL usage.',
      expectedBehaviour: 'GraphQL endpoints should restrict introspection and reject overly deep or expensive queries according to policy.',
      retestCriteria: 'Repeat the GraphQL probe and confirm introspection or deep queries are rejected or constrained.',
      scenario: result.testCase.scenario,
    };
  }
}
