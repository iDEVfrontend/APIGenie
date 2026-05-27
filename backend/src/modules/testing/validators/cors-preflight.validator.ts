import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class CorsPreflightValidator implements Validator {
  name = 'cors_preflight';

  generate(context: ValidationContext): TestCase[] {
    const origin = 'https://evil.example';
    return [
      {
        type: this.name,
        scenario: 'CORS preflight from untrusted origin',
        method: 'OPTIONS',
        url: context.url,
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': context.method,
          'Access-Control-Request-Headers': Object.keys(context.headers).join(', '),
        },
        expectedStatuses: [200, 204, 400, 401, 403, 404, 405],
      },
    ];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    const headers = this.lowerHeaders((result.responseSnapshot as { headers?: Record<string, unknown> } | undefined)?.headers ?? {});
    const origin = String(headers['access-control-allow-origin'] ?? '');
    const credentials = String(headers['access-control-allow-credentials'] ?? '').toLowerCase();
    if (origin !== '*' && !(credentials === 'true' && origin)) return [];
    return [
      {
        issue: 'Unsafe CORS preflight policy',
        severity: origin === '*' && credentials === 'true' ? 'Critical' : 'Minor',
        category: 'Security Headers / CORS',
        summary: 'CORS preflight response allows an unsafe or overly broad origin policy.',
        evidence: `Access-Control-Allow-Origin=${origin || 'not set'}; Access-Control-Allow-Credentials=${credentials || 'not set'}`,
        impact: 'Browser clients may expose authenticated API responses to untrusted origins if CORS is overbroad.',
        recommendation: 'Return explicit trusted origins only, and never combine wildcard origins with credentials.',
        expectedBehaviour: 'The API should reject or restrict untrusted CORS preflight requests.',
        retestCriteria: 'Repeat the preflight with an untrusted Origin and confirm the response does not allow it.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private lowerHeaders(headers: Record<string, unknown>) {
    return Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  }
}
