import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class AbuseProbesValidator implements Validator {
  name = 'abuse_probes';

  generate(context: ValidationContext): TestCase[] {
    const tests: TestCase[] = [];
    const urlParam = context.scenario.parameters.find((parameter) => parameter.category === 'general' && parameter.location === 'query' && /url|uri|redirect|callback|path|file/i.test(parameter.name));
    if (urlParam) {
      tests.push({
        type: this.name,
        scenario: `SSRF/open redirect probe ${urlParam.name}`,
        method: context.method,
        url: this.mutateUrl(context.url, urlParam.name, 'http://169.254.169.254/latest/meta-data'),
        headers: context.headers,
        body: context.body,
        expectedStatuses: this.safeStatuses(context),
      });
    }

    const queryParam = context.scenario.parameters.find((parameter) => parameter.location === 'query');
    if (queryParam) {
      tests.push({
        type: this.name,
        scenario: `Duplicate query parameter ${queryParam.name}`,
        method: context.method,
        url: this.duplicateQueryParam(context.url, queryParam.name),
        headers: context.headers,
        body: context.body,
        expectedStatuses: [...context.policy.expectedSuccessStatuses, ...this.safeStatuses(context)],
      });
    }

    if (context.body && typeof context.body === 'object' && !Array.isArray(context.body)) {
      tests.push({
        type: this.name,
        scenario: 'Mass assignment hidden role fields',
        method: context.method,
        url: context.url,
        headers: context.headers,
        body: { ...(context.body as Record<string, unknown>), role: 'ADMIN', isAdmin: true, status: 'ACTIVE' },
        expectedStatuses: this.safeStatuses(context),
      });
    }

    const stringBodyField = context.scenario.parameters.find((parameter) => parameter.location === 'body' && parameter.valueShape === 'string');
    if (stringBodyField) {
      tests.push({
        type: this.name,
        scenario: `Unicode input ${stringBodyField.name}`,
        method: context.method,
        url: context.url,
        headers: context.headers,
        body: this.mutateBody(context.body, stringBodyField.name, '测试-😀-مرحبا'),
        expectedStatuses: [...context.policy.expectedSuccessStatuses, ...this.safeStatuses(context)],
      });
    }

    return tests.slice(0, 4);
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    if (result.responseCode && [400, 401, 403, 404, 405, 422].includes(result.responseCode)) return [];
    return [
      {
        issue: 'Abuse-case validation failed',
        severity: 'Major',
        category: 'Security / Abuse Case Handling',
        summary: 'Endpoint did not return a configured safe response for an abuse-case probe.',
        evidence: result.evidence,
        impact: 'The endpoint may mishandle SSRF/open redirect, duplicate parameter, mass assignment, or Unicode edge cases.',
        recommendation: 'Validate dangerous URL-like values, reject hidden fields, and normalize duplicate or unusual input consistently.',
        expectedBehaviour: 'The API should safely reject or consistently handle abuse-case inputs without internal errors.',
        retestCriteria: 'Repeat the abuse-case probe and confirm a configured safe response.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private safeStatuses(context: ValidationContext): number[] {
    return [
      ...new Set([
        ...context.policy.expectedValidationFailureStatuses,
        ...context.policy.expectedAuthFailureStatuses,
        ...context.policy.expectedAuthorizationFailureStatuses,
      ]),
    ];
  }

  private mutateUrl(url: string, name: string, value: string): string {
    const parsed = new URL(url);
    parsed.searchParams.set(name, value);
    return parsed.toString();
  }

  private duplicateQueryParam(url: string, name: string): string {
    const parsed = new URL(url);
    parsed.searchParams.append(name, 'APIGENIE_DUPLICATE_VALUE');
    return parsed.toString();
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
