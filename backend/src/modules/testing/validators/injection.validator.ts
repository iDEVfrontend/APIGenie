import { Injectable } from '@nestjs/common';
import { PayloadLibraryService } from '../payloads/payload-library.service';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class InjectionValidator implements Validator {
  name = 'injection';

  constructor(private readonly payloads: PayloadLibraryService) {}

  generate(context: ValidationContext): TestCase[] {
    const candidates = context.scenario.parameters
      .filter((parameter) => parameter.category === 'general' && parameter.valueShape === 'string')
      .slice(0, 3);
    const payloads = this.payloads.injectionPayloads().slice(0, 4);
    return candidates
      .flatMap((candidate) =>
        payloads.map((payload) => ({
          type: this.name,
          scenario: `Injection probe ${candidate.name} (${this.payloadLabel(payload)})`,
          method: context.method,
          url: candidate.location === 'query' ? this.mutateUrl(context.url, candidate.name, payload) : context.url,
          headers: candidate.location === 'header' ? this.mutateHeaders(context.headers, candidate.name, payload) : context.headers,
          body: candidate.location === 'body' ? this.mutateBody(context.body, candidate.name, payload) : context.body,
          expectedStatuses: this.uniqueStatuses([
            ...context.policy.expectedValidationFailureStatuses,
            ...context.policy.expectedSuccessStatuses,
            ...context.policy.expectedAuthFailureStatuses,
            ...context.policy.expectedAuthorizationFailureStatuses,
          ]),
        })),
      )
      .slice(0, 6);
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.responseCode && [401, 403].includes(result.responseCode)) return [];
    const snapshot = JSON.stringify(result.responseSnapshot ?? '').toLowerCase();
    const unsafe = ['syntax error', 'stack trace', 'sql', 'exception', '<script>alert', 'root:x:0:0', 'command not found'].some((pattern) =>
      snapshot.includes(pattern),
    );
    if (!unsafe) return [];
    return [
      {
        issue: 'Possible injection exposure',
        severity: 'Critical',
        category: 'Injection / Error Handling',
        summary: 'Response contains unsafe error or reflected payload indicators after an injection probe.',
        evidence: 'Response contains unsafe error or reflected payload indicators.',
        impact: 'The endpoint may expose internals or mishandle injected input.',
        recommendation: 'Use parameterized queries, output encoding, and generic error handling.',
        expectedBehaviour: 'The API should safely reject or sanitize injected input without exposing internals.',
        retestCriteria: 'Repeat the injection probe and confirm that the response contains no reflected payloads, stack traces, or database errors.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private mutateUrl(url: string, name: string, value: string): string {
    const parsed = new URL(url);
    parsed.searchParams.set(name, value);
    return parsed.toString();
  }

  private mutateHeaders(headers: Record<string, string>, name: string, value: string): Record<string, string> {
    const match = Object.keys(headers).find((key) => key.toLowerCase() === name.toLowerCase());
    if (!match) return headers;
    return { ...headers, [match]: value };
  }

  private mutateBody(body: unknown, dottedName: string, value: string): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const clone = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
    clone[dottedName] = value;
    return clone;
  }

  private uniqueStatuses(statuses: number[]): number[] {
    return [...new Set(statuses)];
  }

  private payloadLabel(payload: string): string {
    if (payload.includes(' OR ')) return 'SQL';
    if (payload.includes('<script')) return 'XSS';
    if (payload.includes('whoami')) return 'command';
    if (payload.includes('../')) return 'path traversal';
    return 'payload';
  }
}
