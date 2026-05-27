import { Injectable } from '@nestjs/common';
import { FindingDraft, TestExecutionResult } from '../types/testing.types';

@Injectable()
export class PaginationValidator {
  validate(result: TestExecutionResult): FindingDraft[] {
    if (!['baseline', 'business_rule'].includes(result.testCase.type)) return [];
    if (result.status !== 'passed') return [];
    if (result.testCase.method.toUpperCase() !== 'GET') return [];
    const body = (result.responseSnapshot as { body?: unknown } | undefined)?.body;
    const primaryList = this.primaryList(body);
    if (!primaryList) return [];

    const findings: FindingDraft[] = [];
    const pagination = this.pagination(body);
    if (!pagination) {
      findings.push({
        issue: 'List response is not paginated',
        severity: 'Major',
        category: 'Functional / Pagination',
        summary: `Successful response returns a list at ${primaryList.path}, but no pagination metadata was detected.`,
        evidence: `Response list path ${primaryList.path} contains ${primaryList.length} item(s) and no pagination object or pagination fields were present.`,
        impact: 'Unpaginated list responses can grow large, slow clients, and increase backend load.',
        recommendation: 'Return pagination metadata for list responses or split nested/list data into separate paginated endpoints.',
        expectedBehaviour: 'List responses should expose pagination metadata such as page, size, totalElements, totalPages, or cursor fields.',
        retestCriteria: 'Repeat the request and confirm the response includes pagination metadata for the returned list.',
        scenario: 'Pagination contract',
      });
      return findings;
    }

    const size = this.numberValue(pagination, 'size');
    if (size !== undefined && primaryList.length > size) {
      findings.push({
        issue: 'Pagination size is inconsistent',
        severity: 'Major',
        category: 'Functional / Pagination',
        summary: 'The response returned more list items than the declared pagination size.',
        evidence: `Response list path ${primaryList.path} returned ${primaryList.length} item(s), but pagination.size is ${size}.`,
        impact: 'Clients may receive more data than requested or expected by the pagination contract.',
        recommendation: 'Ensure the backend enforces pagination size consistently.',
        expectedBehaviour: 'Returned item count should not exceed the declared pagination size.',
        retestCriteria: 'Repeat the request and confirm returned item count is less than or equal to pagination.size.',
        scenario: 'Pagination consistency',
      });
    }

    const totalElements = this.numberValue(pagination, 'totalElements') ?? this.numberValue(pagination, 'total');
    const totalPages = this.numberValue(pagination, 'totalPages');
    if (size && totalElements !== undefined && totalPages !== undefined) {
      const expectedPages = Math.ceil(totalElements / size);
      if (expectedPages !== totalPages) {
        findings.push({
          issue: 'Pagination totalPages is inconsistent',
          severity: 'Minor',
          category: 'Functional / Pagination',
          summary: 'Pagination totalPages does not match totalElements and size.',
          evidence: `totalElements=${totalElements}, size=${size}, totalPages=${totalPages}, expected totalPages=${expectedPages}.`,
          impact: 'Clients may show incorrect pagination controls or stop paging too early/late.',
          recommendation: 'Calculate totalPages consistently from totalElements and page size.',
          expectedBehaviour: 'totalPages should equal ceil(totalElements / size).',
          retestCriteria: 'Repeat the request and confirm pagination totals are internally consistent.',
          scenario: 'Pagination consistency',
        });
      }
    }

    return findings;
  }

  private primaryList(body: unknown): { path: string; length: number } | null {
    if (Array.isArray(body)) return { path: 'response', length: body.length };
    if (!body || typeof body !== 'object') return null;
    const record = body as Record<string, unknown>;
    for (const key of ['data', 'items', 'results', 'content', 'records']) {
      if (Array.isArray(record[key])) return { path: key, length: record[key].length };
    }
    return null;
  }

  private pagination(body: unknown): Record<string, unknown> | null {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const record = body as Record<string, unknown>;
    if (record.pagination && typeof record.pagination === 'object' && !Array.isArray(record.pagination)) {
      return record.pagination as Record<string, unknown>;
    }
    const keys = ['page', 'size', 'limit', 'offset', 'total', 'totalElements', 'totalPages', 'hasNext', 'nextPage', 'cursor'];
    if (keys.some((key) => key in record)) return record;
    return null;
  }

  private numberValue(record: Record<string, unknown>, key: string): number | undefined {
    const value = record[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  }
}
