import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class AuthorizationValidator implements Validator {
  name = 'authorization';

  generate(context: ValidationContext): TestCase[] {
    const fields = context.scenario.parameters.filter((parameter) =>
      ['tenant_identifier', 'resource_owner_identifier', 'authorization'].includes(parameter.category),
    );
    return fields.slice(0, 5).map((field) => {
      const originalValue = this.valueFor(context, field.location, field.name);
      const value = this.alternateValue(context, field.name, originalValue);
      return {
        type: this.name,
        scenario: `Tamper ${field.name}`,
        method: context.method,
        url: field.location === 'query' ? this.mutateUrl(context.url, field.name, value) : context.url,
        headers: field.location === 'header' ? this.mutateHeaders(context.headers, field.name, value) : context.headers,
        body: field.location === 'body' ? this.mutateBody(context.body, field.name, value) : context.body,
        expectedStatuses: this.uniqueStatuses([
          ...context.policy.expectedAuthorizationFailureStatuses,
          ...context.policy.expectedAuthFailureStatuses,
        ]),
      };
    });
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    return [
      {
        issue: 'Authorization or ownership validation failed',
        severity: 'Critical',
        category: 'Authorization / Access Control',
        summary: 'Endpoint did not reject a tampered tenant, role, or resource ownership value with the configured denial response.',
        evidence: result.evidence,
        impact: 'The endpoint may allow cross-tenant, role, or resource-owner access.',
        recommendation: 'Validate tenant and resource identifiers against authenticated claims on the server.',
        expectedBehaviour: 'The API should reject unauthorized tenant, role, or resource ownership changes.',
        retestCriteria: 'Repeat the tampered request and confirm that the API denies access with the configured authorization failure response.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private mutateUrl(url: string, name: string, value: string): string {
    const parsed = new URL(url);
    if (parsed.searchParams.has(name)) {
      parsed.searchParams.set(name, value);
    }
    return parsed.toString();
  }

  private mutateHeaders(headers: Record<string, string>, name: string, value: string): Record<string, string> {
    const match = Object.keys(headers).find((key) => key.toLowerCase() === name.toLowerCase());
    if (!match) return headers;
    return { ...headers, [match]: value };
  }

  private valueFor(context: ValidationContext, location: string, name: string): unknown {
    if (location === 'header') {
      const match = Object.keys(context.headers).find((key) => key.toLowerCase() === name.toLowerCase());
      return match ? context.headers[match] : undefined;
    }
    if (location === 'query') {
      const parsed = new URL(context.url);
      return parsed.searchParams.get(name) ?? context.queryParams[name];
    }
    return this.bodyValue(context.body, name);
  }

  private bodyValue(body: unknown, dottedName: string): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return undefined;
    const parts = dottedName.split('.');
    let cursor: unknown = body;
    for (const part of parts) {
      if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return undefined;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return cursor;
  }

  private tamperedValue(value: unknown): string {
    if (typeof value === 'number') return String(value + 999999);
    if (typeof value === 'string' && /^\d+$/.test(value)) return String(Number(value) + 999999);
    return 'APIGENIE_UNAUTHORIZED_VALUE';
  }

  private alternateValue(context: ValidationContext, name: string, originalValue: unknown): string {
    const configured = context.policy.realisticTestData?.alternateValues ?? {};
    const exact = configured[name] ?? configured[name.toLowerCase()];
    const candidate = exact?.find((value) => String(value) !== String(originalValue));
    return candidate === undefined ? this.tamperedValue(originalValue) : String(candidate);
  }

  private mutateBody(body: unknown, dottedName: string, value: string): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const clone = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
    const parts = dottedName.split('.');
    let cursor: Record<string, unknown> = clone;
    for (const part of parts.slice(0, -1)) {
      if (!cursor[part] || typeof cursor[part] !== 'object') return clone;
      cursor = cursor[part] as Record<string, unknown>;
    }
    if (Object.prototype.hasOwnProperty.call(cursor, parts[parts.length - 1])) {
      cursor[parts[parts.length - 1]] = value;
    }
    return clone;
  }

  private uniqueStatuses(statuses: number[]): number[] {
    return [...new Set(statuses)];
  }
}
