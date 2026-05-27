import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class SecurityHeaderValidator implements Validator {
  name = 'security_headers';

  generate(_context: ValidationContext): TestCase[] {
    return [];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    return this.findingsFor(result, false);
  }

  summarize(results: TestExecutionResult[]): FindingDraft[] {
    const baseline = results.find((result) => result.testCase.type === 'baseline') ?? results[0];
    if (baseline?.status !== 'passed') return [];
    return baseline ? this.findingsFor(baseline, true) : [];
  }

  private findingsFor(result: TestExecutionResult, runLevel: boolean): FindingDraft[] {
    const headers = (result.responseSnapshot as { headers?: Record<string, unknown> } | undefined)?.headers ?? {};
    const lower = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
    const contentType = String(lower['content-type'] ?? '').toLowerCase();
    const isJsonApi = contentType.includes('application/json');
    const findings: FindingDraft[] = [];

    if (!lower['x-content-type-options']) {
      findings.push(
        this.finding(
          'Missing X-Content-Type-Options',
          'X-Content-Type-Options',
          result,
          'Add X-Content-Type-Options: nosniff.',
          runLevel,
          'nosniff',
        ),
      );
    }
    if (String(lower['access-control-allow-origin'] ?? '') === '*') {
      findings.push(
        this.finding(
          'Unsafe wildcard CORS policy',
          'Access-Control-Allow-Origin',
          result,
          'Restrict CORS origins to trusted clients.',
          runLevel,
          'a trusted explicit origin, not *',
        ),
      );
    }
    if (!lower['cache-control']) {
      findings.push(
        this.finding(
          'Missing Cache-Control header',
          'Cache-Control',
          result,
          'Set cache policy for sensitive API responses.',
          runLevel,
          'no-store or no-cache for sensitive authenticated responses',
        ),
      );
    }
    if (result.testCase.url.startsWith('https://') && !lower['strict-transport-security']) {
      findings.push(
        this.finding(
          'Missing Strict-Transport-Security header',
          'Strict-Transport-Security',
          result,
          'Add HSTS for HTTPS APIs.',
          runLevel,
          'max-age=31536000; includeSubDomains',
        ),
      );
    }
    if (!isJsonApi && !lower['content-security-policy']) {
      findings.push(this.finding('Missing Content-Security-Policy header', 'Content-Security-Policy', result, 'Add a conservative Content-Security-Policy where browser clients consume this API.', runLevel));
    }
    if (!isJsonApi && !lower['referrer-policy']) {
      findings.push(this.finding('Missing Referrer-Policy header', 'Referrer-Policy', result, 'Add Referrer-Policy: no-referrer or strict-origin-when-cross-origin.', runLevel, 'no-referrer or strict-origin-when-cross-origin'));
    }
    if (!isJsonApi && !lower['permissions-policy']) {
      findings.push(this.finding('Missing Permissions-Policy header', 'Permissions-Policy', result, 'Add a restrictive Permissions-Policy for browser-exposed API responses.', runLevel));
    }
    if (String(lower['access-control-allow-credentials'] ?? '').toLowerCase() === 'true' && String(lower['access-control-allow-origin'] ?? '') === '*') {
      findings.push(this.finding('Unsafe credentialed wildcard CORS policy', 'Access-Control-Allow-Origin', result, 'Never combine Access-Control-Allow-Credentials: true with wildcard origins.', runLevel, 'an explicit trusted origin when credentials are enabled', 'Critical'));
    }

    return findings;
  }

  private finding(
    issue: string,
    headerName: string,
    result: TestExecutionResult,
    recommendation: string,
    runLevel: boolean,
    expectedValue = 'a safe configured value',
    severity: 'Critical' | 'Major' | 'Minor' = 'Minor',
  ): FindingDraft {
    const missing = issue.toLowerCase().startsWith('missing');
    const actualValue = this.headerValue(result, headerName);
    return {
      issue,
      severity,
      category: 'Security Headers',
      summary: `${issue} was detected on the endpoint response.`,
      evidence: missing
        ? `${headerName} header was not present on the ${runLevel ? 'baseline endpoint response' : result.testCase.scenario}.`
        : `${headerName} was set to ${actualValue ?? 'an unsafe value'} on the ${runLevel ? 'baseline endpoint response' : result.testCase.scenario}.`,
      impact: 'Client-side and transport security protections may be weaker than expected.',
      recommendation,
      expectedBehaviour: `${headerName} should be present with ${expectedValue}.`,
      stepsToReproducePostman: this.securityHeaderSteps(result, headerName, expectedValue, missing),
      retestCriteria: `Repeat the same request and confirm ${headerName} is present with ${expectedValue}.`,
      scenario: runLevel ? 'Security header review' : result.testCase.scenario,
    };
  }

  private headerValue(result: TestExecutionResult, headerName: string): string | null {
    const headers = (result.responseSnapshot as { headers?: Record<string, unknown> } | undefined)?.headers ?? {};
    const match = Object.entries(headers).find(([key]) => key.toLowerCase() === headerName.toLowerCase());
    return match ? String(match[1]) : null;
  }

  private securityHeaderSteps(
    result: TestExecutionResult,
    headerName: string,
    expectedValue: string,
    missing: boolean,
  ): string[] {
    return [
      'Open Postman.',
      'Create or duplicate the affected request.',
      `Set the HTTP method to ${result.testCase.method}.`,
      `Set the request URL to ${result.testCase.url}.`,
      'Use the same valid headers, query parameters, and body as the baseline request.',
      'Click Send.',
      'Open the response Headers tab.',
      `Search for the ${headerName} response header.`,
      missing
        ? `Confirm that ${headerName} is missing. The expected result is ${headerName}: ${expectedValue}.`
        : `Confirm that ${headerName} is not safely configured. The expected result is ${headerName}: ${expectedValue}.`,
      'After the backend fix is deployed, send the same request again and verify the header value is present and safe.',
    ];
  }
}
