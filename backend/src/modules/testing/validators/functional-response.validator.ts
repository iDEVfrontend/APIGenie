import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class FunctionalResponseValidator implements Validator {
  name = 'functional_response';

  generate(_context: ValidationContext): TestCase[] {
    return [];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.testCase.type !== 'baseline') return [];
    if (result.status !== 'passed') return [];
    const findings: FindingDraft[] = [];
    const snapshot = result.responseSnapshot as { headers?: Record<string, unknown>; body?: unknown } | undefined;
    const headers = this.lowerHeaders(snapshot?.headers ?? {});
    const body = snapshot?.body;

    const contentType = String(headers['content-type'] ?? '');
    if (body !== undefined && typeof body === 'string' && contentType.includes('application/json')) {
      try {
        JSON.parse(body);
      } catch {
        findings.push(this.finding('Invalid JSON response', 'Response claims JSON content but body is not valid JSON.', result));
      }
    }

    if (body === null || body === undefined || body === '') {
      findings.push(this.finding('Empty baseline response body', 'Baseline response returned an empty body.', result));
    }

    if (body && typeof body === 'object') {
      const statusMismatch = this.statusMismatch(body, result.responseCode);
      if (statusMismatch) {
        findings.push(
          this.finding(
            'HTTP status and response body status mismatch',
            statusMismatch,
            result,
            'Keep the HTTP status code and response envelope status/statusCode fields consistent.',
          ),
        );
      }

      const pathMismatch = this.pathMismatch(body, result.testCase.url);
      if (pathMismatch) {
        findings.push(
          this.finding(
            'Response path does not match request path',
            pathMismatch,
            result,
            'Return the actual request path in error/success envelopes when a path field is included.',
            'Functional / Response Contract',
            'Minor',
          ),
        );
      }

      const nullFields = this.findUnexpectedNullFields(body, result)
        .slice(0, 5);
      if (nullFields.length > 0) {
        findings.push(
          this.finding(
            'Non-nullable response fields are null',
            `Response contract marks these fields as non-nullable, but they returned null: ${nullFields.join(', ')}.`,
            result,
            'Update the API to populate required non-nullable fields, or update the response contract if null is valid for this business scenario.',
            'Functional / Response Contract',
            'Major',
            'Consumers may break if a field declared non-nullable by contract returns null.',
          ),
        );
      }
    }

    return findings;
  }

  summarize(results: TestExecutionResult[], responseTimeThresholdMs: number): FindingDraft[] {
    const baseline = results.find((result) => result.testCase.type === 'baseline');
    if (!baseline) return [];
    if (baseline.status !== 'passed') return [];
    const findings: FindingDraft[] = [];
    if (baseline.responseTime && baseline.responseTime > responseTimeThresholdMs) {
      findings.push(
        this.finding(
          'Baseline response is slower than threshold',
          `Baseline response took ${baseline.responseTime}ms; threshold is ${responseTimeThresholdMs}ms.`,
          baseline,
          'Investigate upstream latency, database calls, network latency, and caching opportunities.',
          'Performance / Functional',
          'Minor',
        ),
      );
    }
    return findings;
  }

  private finding(
    issue: string,
    evidence: string,
    result: TestExecutionResult,
    recommendation = 'Review the endpoint contract and return a consistent functional response.',
    category = 'Functional / Response Contract',
    severity: 'Critical' | 'Major' | 'Minor' = 'Major',
    impact = 'Consumers may not be able to reliably parse or use the API response.',
  ): FindingDraft {
    return {
      issue,
      severity,
      category,
      summary: evidence,
      evidence,
      impact,
      recommendation,
      expectedBehaviour: 'The API should return a response body and structure that matches the endpoint contract.',
      retestCriteria: 'Repeat the baseline request and confirm the response structure is valid and consistent.',
      scenario: result.testCase.scenario,
    };
  }

  private lowerHeaders(headers: Record<string, unknown>) {
    return Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  }

  private findNullFields(value: unknown, prefix = ''): string[] {
    if (!value || typeof value !== 'object') return [];
    if (Array.isArray(value)) {
      return value.flatMap((entry, index) => this.findNullFields(entry, `${prefix}[${index}]`));
    }
    return Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (entry === null) return [path];
      return this.findNullFields(entry, path);
    });
  }

  private findUnexpectedNullFields(body: unknown, result: TestExecutionResult): string[] {
    const nonNullableFields = result.testCase.responseContract?.nonNullableFields ?? [];
    if (nonNullableFields.length === 0) return [];
    const nullableFields = new Set((result.testCase.responseContract?.nullableFields ?? []).map((field) => field.toLowerCase()));
    const nullFields = this.findNullFields(body);
    return nullFields.filter((field) => {
      const normalized = this.normalizeArrayPath(field).toLowerCase();
      const leaf = normalized.split('.').pop() ?? normalized;
      if (this.matchesAnyPath(nullableFields, field)) return false;
      if (this.isConditionallyNullable(field, body, result)) return false;
      return nonNullableFields.some((required) => {
        return this.pathMatches(required, field) || leaf === this.normalizeArrayPath(required).toLowerCase();
      });
    });
  }

  private normalizeArrayPath(path: string): string {
    return path.replace(/\[\d+\]/g, '[]');
  }

  private isConditionallyNullable(field: string, body: unknown, result: TestExecutionResult): boolean {
    const rules = result.testCase.responseContract?.conditionalNullableFields ?? [];
    return rules.some((rule) => {
      if (!this.pathMatches(rule.field, field)) {
        return false;
      }
      const conditions = rule.allowedWhenAny ?? (rule.allowedWhen ? [rule.allowedWhen] : []);
      return conditions.some((condition) => this.conditionMatches(field, body, condition));
    });
  }

  private resolveSiblingPath(nullFieldPath: string, conditionField: string): string {
    if (conditionField.startsWith('*.')) {
      const parent = nullFieldPath.split('.').slice(0, -1).join('.');
      return parent ? `${parent}.${conditionField.slice(2)}` : conditionField.slice(2);
    }
    if (conditionField.includes('.') || conditionField.includes('[')) return conditionField;
    const parent = nullFieldPath.split('.').slice(0, -1).join('.');
    return parent ? `${parent}.${conditionField}` : conditionField;
  }

  private conditionMatches(
    nullFieldPath: string,
    body: unknown,
    condition: {
      field: string;
      equals?: unknown;
      notEquals?: unknown;
      in?: unknown[];
      exists?: boolean;
    },
  ): boolean {
    const conditionPath = this.resolveSiblingPath(nullFieldPath, condition.field);
    const actual = this.valueAtPath(body, conditionPath);
    if ('exists' in condition && condition.exists !== undefined) {
      return condition.exists ? actual !== undefined : actual === undefined;
    }
    if ('equals' in condition) {
      return actual === condition.equals;
    }
    if ('notEquals' in condition) {
      return actual !== condition.notEquals;
    }
    if ('in' in condition && condition.in) {
      return condition.in.some((value) => value === actual);
    }
    return false;
  }

  private matchesAnyPath(paths: Set<string>, actualPath: string): boolean {
    for (const candidate of paths) {
      if (this.pathMatches(candidate, actualPath)) return true;
      const leaf = this.normalizeArrayPath(actualPath).toLowerCase().split('.').pop();
      if (leaf && candidate === leaf) return true;
    }
    return false;
  }

  private pathMatches(pattern: string, actualPath: string): boolean {
    const normalizedPattern = this.normalizeArrayPath(pattern).toLowerCase();
    const normalizedActual = this.normalizeArrayPath(actualPath).toLowerCase();
    if (normalizedPattern === normalizedActual) return true;
    if (!normalizedPattern.includes('*')) return false;
    const escaped = normalizedPattern
      .split('*')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*');
    return new RegExp(`^${escaped}$`).test(normalizedActual);
  }

  private valueAtPath(value: unknown, path: string): unknown {
    const parts = path.split('.');
    let cursor = value;
    for (const part of parts) {
      const match = part.match(/^(.+)\[(\d+)\]$/);
      if (match) {
        const key = match[1];
        const index = Number(match[2]);
        if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return undefined;
        const arrayValue = (cursor as Record<string, unknown>)[key];
        if (!Array.isArray(arrayValue)) return undefined;
        cursor = arrayValue[index];
        continue;
      }
      if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return undefined;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return cursor;
  }

  private statusMismatch(body: unknown, responseCode?: number): string | null {
    if (!responseCode || !body || typeof body !== 'object' || Array.isArray(body)) return null;
    const record = body as Record<string, unknown>;
    if (typeof record.statusCode === 'number' && record.statusCode !== responseCode) {
      return `HTTP status is ${responseCode}, but response body statusCode is ${record.statusCode}.`;
    }
    return null;
  }

  private pathMismatch(body: unknown, url: string): string | null {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const path = (body as Record<string, unknown>).path;
    if (typeof path !== 'string') return null;
    const actualPath = new URL(url).pathname;
    return path === actualPath ? null : `Request path is ${actualPath}, but response body path is ${path}.`;
  }
}
