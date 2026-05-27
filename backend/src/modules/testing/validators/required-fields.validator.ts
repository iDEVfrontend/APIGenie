import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class RequiredFieldsValidator implements Validator {
  name = 'required_fields';

  generate(context: ValidationContext): TestCase[] {
    const configuredFields = this.configuredRequiredFields(context);
    const fields =
      configuredFields.length > 0
        ? configuredFields
        : context.scenario.parameters.filter((parameter) => parameter.category !== 'sensitive');

    return fields
      .filter((parameter) => this.canRemoveField(context, parameter))
      .slice(0, 6)
      .map((parameter) => ({
        type: this.name,
        scenario: `Missing required ${parameter.location} ${parameter.name}`,
        method: context.method,
        url: parameter.location === 'query' ? this.removeQueryParam(context.url, parameter.name) : context.url,
        headers: parameter.location === 'header' ? this.removeHeader(context.headers, parameter.name) : context.headers,
        body: parameter.location === 'body' ? this.removeBodyField(context.body, parameter.name) : context.body,
        expectedStatuses: [
          ...context.policy.expectedSuccessStatuses,
          ...context.policy.expectedValidationFailureStatuses,
          ...context.policy.expectedAuthFailureStatuses,
          ...context.policy.expectedAuthorizationFailureStatuses,
        ],
      }));
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    if (result.responseCode && [400, 401, 403, 404, 405, 422].includes(result.responseCode)) return [];
    return [
      {
        issue: 'Required input validation failed',
        severity: 'Major',
        category: 'Functional / Input Contract',
        summary: 'Endpoint did not reject a request with a required value removed.',
        evidence: result.evidence,
        impact: 'Consumers may receive inconsistent behavior when required headers, query parameters, or body fields are missing.',
        recommendation: 'Validate required inputs before business logic and return a consistent validation error response.',
        expectedBehaviour: 'The API should reject missing required inputs with the configured validation failure status.',
        retestCriteria: 'Remove the same required value and confirm the endpoint returns a validation failure or safe denial.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private removeHeader(headers: Record<string, string>, name: string): Record<string, string> {
    return Object.fromEntries(Object.entries(headers).filter(([key]) => key.toLowerCase() !== name.toLowerCase()));
  }

  private configuredRequiredFields(context: ValidationContext): Array<{ name: string; location: 'header' | 'query' | 'body' }> {
    if (context.policy.requestSchema?.enabled === false) return [];
    return (context.policy.requestSchema?.requiredFields ?? [])
      .filter((field) => field && typeof field.name === 'string')
      .filter((field) => ['header', 'query', 'body'].includes(field.location))
      .filter((field) => !this.isSensitiveField(field.name));
  }

  private canRemoveField(
    context: ValidationContext,
    parameter: { name: string; location: 'header' | 'query' | 'body' },
  ): boolean {
    if (parameter.location === 'header') {
      return Object.keys(context.headers).some((key) => key.toLowerCase() === parameter.name.toLowerCase());
    }
    if (parameter.location === 'query') {
      return new URL(context.url).searchParams.has(parameter.name);
    }
    return this.hasBodyField(context.body, parameter.name);
  }

  private isSensitiveField(name: string): boolean {
    return /password|token|secret|apikey|api-key|authorization|cookie|session/i.test(name);
  }

  private removeQueryParam(url: string, name: string): string {
    const parsed = new URL(url);
    parsed.searchParams.delete(name);
    return parsed.toString();
  }

  private hasBodyField(body: unknown, dottedName: string): boolean {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
    const parts = dottedName.split('.');
    let cursor: unknown = body;
    for (const part of parts) {
      if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return false;
      if (!Object.prototype.hasOwnProperty.call(cursor, part)) return false;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return true;
  }

  private removeBodyField(body: unknown, dottedName: string): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const clone = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
    const parts = dottedName.split('.');
    let cursor: Record<string, unknown> = clone;
    for (const part of parts.slice(0, -1)) {
      if (!cursor[part] || typeof cursor[part] !== 'object') return clone;
      cursor = cursor[part] as Record<string, unknown>;
    }
    delete cursor[parts[parts.length - 1]];
    return clone;
  }
}
