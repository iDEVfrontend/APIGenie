import { Injectable } from '@nestjs/common';
import { BusinessValidationRule } from '../../../config/validation.config';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class BusinessRuleValidator implements Validator {
  name = 'business_rule';

  generate(context: ValidationContext): TestCase[] {
    return (context.policy.businessRules ?? [])
      .filter((rule) => rule.enabled !== false)
      .flatMap((rule) => this.testCasesForRule(rule, context))
      .slice(0, 8);
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.testCase.type !== this.name || !result.testCase.businessRule) return [];
    const rule = result.testCase.businessRule;

    if (result.status === 'blocked') return [];
    if (result.status === 'error') {
      return [
        this.finding(
          rule,
          'Business requirement validation inconclusive',
          'Minor',
          `The business-rule check could not complete: ${result.evidence}`,
          'The API response was unavailable, so APIGenie cannot confirm whether this requirement passed or failed.',
          'Retest when the target API is reachable and responding within the configured timeout.',
        ),
      ];
    }
    if (result.status === 'failed') {
      const assertion = this.assertionFailure(result);
      if (assertion) {
        return [this.finding(rule, assertion.issue, 'Major', assertion.evidence, assertion.impact, assertion.recommendation)];
      }
      return [
        this.finding(
          rule,
          'Business requirement validation failed',
          'Major',
          result.evidence,
          'The API did not satisfy the expected status policy for this approved business requirement.',
          'Adjust the API behavior or update the approved business rule if the expected status policy is incorrect.',
        ),
      ];
    }

    const assertion = this.assertionFailure(result);
    if (assertion) {
      return [this.finding(rule, assertion.issue, 'Major', assertion.evidence, assertion.impact, assertion.recommendation)];
    }

    return [];
  }

  finalize(result: TestExecutionResult): TestExecutionResult {
    if (result.testCase.type !== this.name || !result.testCase.businessRule) return result;
    if (result.status !== 'passed') return result;
    const assertion = this.assertionFailure(result);
    if (!assertion) return result;
    return {
      ...result,
      status: 'failed',
      evidence: `HTTP status passed, but business assertion failed: ${assertion.evidence}`,
    };
  }

  private assertionFailure(result: TestExecutionResult):
    | {
        issue: string;
        evidence: string;
        impact: string;
        recommendation: string;
      }
    | null {
    if (result.testCase.type !== this.name || !result.testCase.businessRule) return null;
    const rule = result.testCase.businessRule;
    const body = (result.responseSnapshot as { body?: unknown } | undefined)?.body;
    if (rule.type === 'list_pagination') {
      const primaryList = this.primaryListPath(body);
      if (!primaryList) return null;
      if (this.hasPaginationMetadata(body)) return null;
      return {
        issue: 'Business pagination requirement failed',
        evidence: `The successful response returns a list at ${primaryList}, but no pagination metadata was detected.`,
        impact: 'Large list responses can become slow, expensive, and difficult for clients to consume reliably.',
        recommendation:
          'Return pagination metadata such as page, size, totalElements, totalPages, hasNext, nextPage, or cursor information for list responses.',
      };
    }

    if (rule.type === 'no_nested_lists') {
      const nestedLists = this.nestedListPaths(body);
      if (nestedLists.length === 0) return null;
      return {
        issue: 'Nested list response requirement failed',
        evidence: `The successful response embeds nested list fields: ${nestedLists.slice(0, 6).join(', ')}.`,
        impact: 'Nested lists inside response objects are difficult to paginate independently and can make responses heavy over time.',
        recommendation: 'Remove nested list fields from this response and expose them through separate paginated endpoints where needed.',
      };
    }

    const bodyText = JSON.stringify(body ?? '').toLowerCase();
    const expectedSignals = (rule.expectedBodyContainsAny ?? []).filter(Boolean);
    if (expectedSignals.length > 0 && !expectedSignals.some((signal) => bodyText.includes(signal.toLowerCase()))) {
      return {
        issue: 'Business response assertion failed',
        evidence: `Response did not contain any expected business signal: ${expectedSignals.join(', ')}.`,
        impact: 'The API returned an acceptable status, but the response body did not confirm the expected business behavior.',
        recommendation: 'Return a response body that clearly confirms the expected business outcome, or update the rule signals.',
      };
    }

    const missingFields = (rule.mustContainFields ?? []).filter((path) => this.valueAtPath(body, path) === undefined);
    if (missingFields.length > 0) {
      return {
        issue: 'Business response assertion failed',
        evidence: `Response is missing expected fields: ${missingFields.join(', ')}.`,
        impact: 'The API returned an acceptable status, but required business evidence was absent from the response.',
        recommendation: 'Return the required fields or update the approved business rule if those fields are no longer part of the contract.',
      };
    }

    const forbiddenFields = (rule.mustNotContainFields ?? []).filter((path) => this.valueAtPath(body, path) !== undefined);
    if (forbiddenFields.length > 0) {
      return {
        issue: 'Business response assertion failed',
        evidence: `Response contains fields that should not be present: ${forbiddenFields.join(', ')}.`,
        impact: 'The API returned data that violates the approved business requirement.',
        recommendation: 'Remove the forbidden fields from this response path or update the rule if the business requirement changed.',
      };
    }
    return null;
  }

  private testCasesForRule(rule: BusinessValidationRule, context: ValidationContext): TestCase[] {
    const expectedStatuses = this.validStatuses(rule.expectedStatuses) ? rule.expectedStatuses! : context.policy.expectedValidationFailureStatuses;
    const base = {
      type: this.name,
      scenario: `Business rule: ${rule.name}`,
      method: context.method,
      url: context.url,
      headers: context.headers,
      body: context.body,
      expectedStatuses,
      businessRule: rule,
    };

    if (rule.type === 'response_assertion' || rule.type === 'list_pagination' || rule.type === 'no_nested_lists') {
      return [
        {
          ...base,
          expectedStatuses: this.validStatuses(rule.expectedStatuses) ? rule.expectedStatuses! : context.policy.expectedSuccessStatuses,
        },
      ];
    }

    if (rule.type === 'required_field') {
      const field = rule.removeField ?? rule.field;
      if (!field) return [];
      return [this.removeField(base, field, rule.fieldLocation, context)].filter(Boolean) as TestCase[];
    }

    if (rule.type === 'mass_assignment') {
      if (!rule.addFields || typeof rule.addFields !== 'object') return [];
      return [
        {
          ...base,
          body: this.mergeBody(context.body, rule.addFields),
        },
      ];
    }

    if (rule.type === 'conditional_required') {
      const setFields = rule.setFields && typeof rule.setFields === 'object' ? rule.setFields : {};
      const removeFields =
        Array.isArray(rule.removeFields) && rule.removeFields.length > 0
          ? rule.removeFields
          : rule.removeField
            ? [rule.removeField]
            : [];
      let current: TestCase | null = base;
      for (const [field, value] of Object.entries(setFields)) {
        current = current ? this.setField(current, field, value, rule.fieldLocation, context) : null;
      }
      for (const field of removeFields) {
        current = current ? this.removeField(current, field, rule.fieldLocation, context) : null;
      }
      return current ? [current] : [];
    }

    const field = rule.field;
    const values = (rule.testValues ?? []).slice(0, 4);
    if (!field || values.length === 0) return [];
    return values
      .map((value) => this.setField({ ...base, scenario: `Business rule: ${rule.name} (${String(value)})` }, field, value, rule.fieldLocation, context))
      .filter(Boolean) as TestCase[];
  }

  private validStatuses(statuses?: number[]): boolean {
    return Array.isArray(statuses) && statuses.some((status) => Number.isInteger(status) && status >= 100 && status <= 599);
  }

  private removeField(
    testCase: TestCase,
    field: string,
    location: BusinessValidationRule['fieldLocation'],
    context: ValidationContext,
  ): TestCase | null {
    const resolved = this.resolveLocation(field, location, context);
    if (!resolved) return null;
    if (resolved === 'header') return { ...testCase, headers: this.removeHeader(context.headers, field) };
    if (resolved === 'query') return { ...testCase, url: this.removeQueryParam(context.url, field) };
    return { ...testCase, body: this.removeBodyField(context.body, field) };
  }

  private setField(
    testCase: TestCase,
    field: string,
    value: unknown,
    location: BusinessValidationRule['fieldLocation'],
    context: ValidationContext,
  ): TestCase | null {
    const resolved = this.resolveLocation(field, location, context);
    if (!resolved) return null;
    if (resolved === 'header') return { ...testCase, headers: { ...context.headers, [field]: String(value) } };
    if (resolved === 'query') return { ...testCase, url: this.setQueryParam(context.url, field, String(value)) };
    return { ...testCase, body: this.setBodyField(context.body, field, value) };
  }

  private resolveLocation(
    field: string,
    location: BusinessValidationRule['fieldLocation'],
    context: ValidationContext,
  ): 'header' | 'query' | 'body' | null {
    if (location === 'header' || location === 'query' || location === 'body') return location;
    if (this.headerExists(context.headers, field)) return 'header';
    if (new URL(context.url).searchParams.has(field)) return 'query';
    if (this.valueAtPath(context.body, field) !== undefined) return 'body';
    return location === 'any' || !location ? null : null;
  }

  private removeHeader(headers: Record<string, string>, name: string): Record<string, string> {
    return Object.fromEntries(Object.entries(headers).filter(([key]) => key.toLowerCase() !== name.toLowerCase()));
  }

  private headerExists(headers: Record<string, string>, name: string): boolean {
    return Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase());
  }

  private removeQueryParam(url: string, name: string): string {
    const parsed = new URL(url);
    parsed.searchParams.delete(name);
    return parsed.toString();
  }

  private setQueryParam(url: string, name: string, value: string): string {
    const parsed = new URL(url);
    parsed.searchParams.set(name, value);
    return parsed.toString();
  }

  private removeBodyField(body: unknown, dottedName: string): unknown {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
    const clone = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
    const parts = dottedName.split('.');
    let cursor: Record<string, unknown> = clone;
    for (const part of parts.slice(0, -1)) {
      if (!cursor[part] || typeof cursor[part] !== 'object' || Array.isArray(cursor[part])) return clone;
      cursor = cursor[part] as Record<string, unknown>;
    }
    delete cursor[parts[parts.length - 1]];
    return clone;
  }

  private setBodyField(body: unknown, dottedName: string, value: unknown): unknown {
    const clone = body && typeof body === 'object' && !Array.isArray(body) ? JSON.parse(JSON.stringify(body)) : {};
    const parts = dottedName.split('.');
    let cursor = clone as Record<string, unknown>;
    for (const part of parts.slice(0, -1)) {
      if (!cursor[part] || typeof cursor[part] !== 'object' || Array.isArray(cursor[part])) cursor[part] = {};
      cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = value;
    return clone;
  }

  private mergeBody(body: unknown, fields: Record<string, unknown>): unknown {
    const clone = body && typeof body === 'object' && !Array.isArray(body) ? JSON.parse(JSON.stringify(body)) : {};
    return { ...(clone as Record<string, unknown>), ...fields };
  }

  private valueAtPath(value: unknown, path: string): unknown {
    if (!value || typeof value !== 'object') return undefined;
    const parts = path.split('.');
    let cursor: unknown = value;
    for (const part of parts) {
      if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return undefined;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return cursor;
  }

  private primaryListPath(body: unknown): string | null {
    if (Array.isArray(body)) return 'response';
    if (!body || typeof body !== 'object') return null;
    const record = body as Record<string, unknown>;
    for (const key of ['data', 'items', 'results', 'content', 'records']) {
      if (Array.isArray(record[key])) return key;
    }
    return null;
  }

  private hasPaginationMetadata(body: unknown): boolean {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
    const record = body as Record<string, unknown>;
    if (record.pagination && typeof record.pagination === 'object') return true;
    return [
      'page',
      'size',
      'limit',
      'offset',
      'total',
      'totalElements',
      'totalPages',
      'hasNext',
      'nextPage',
      'nextPageUrl',
      'cursor',
      'nextCursor',
    ].some((key) => key in record);
  }

  private nestedListPaths(value: unknown, path = 'response', depth = 0): string[] {
    if (!value || typeof value !== 'object') return [];
    if (Array.isArray(value)) {
      if (path !== 'response' && !this.isPrimaryListPath(path)) return [path];
      return value.slice(0, 3).flatMap((entry, index) => this.nestedListPaths(entry, `${path}[${index}]`, depth + 1));
    }
    return Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) => {
      if (this.isPaginationKey(key)) return [];
      return this.nestedListPaths(entry, path === 'response' ? key : `${path}.${key}`, depth);
    });
  }

  private isPrimaryListPath(path: string): boolean {
    return ['response', 'data', 'items', 'results', 'content', 'records'].includes(path);
  }

  private isPaginationKey(key: string): boolean {
    return ['pagination', 'page', 'size', 'total', 'totalelements', 'totalpages', 'hasnext', 'nextpage', 'nextpageurl'].includes(
      key.toLowerCase(),
    );
  }

  private finding(
    rule: BusinessValidationRule,
    issue: string,
    severity: 'Critical' | 'Major' | 'Minor',
    evidence: string,
    impact: string,
    recommendation: string,
  ): FindingDraft {
    return {
      issue,
      severity,
      category: 'Business Requirement Validation',
      summary: rule.summary ?? `Approved business requirement did not behave as expected: ${rule.name}.`,
      evidence,
      impact,
      recommendation,
      expectedBehaviour: `The API should satisfy this approved business rule: ${rule.name}.`,
      retestCriteria: `Repeat the business-rule scenario "${rule.name}" and confirm the expected status/body assertions are satisfied.`,
      scenario: `Business rule: ${rule.name}`,
    };
  }
}
