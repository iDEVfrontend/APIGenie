import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class SessionSecurityValidator implements Validator {
  name = 'session_security';

  generate(_context: ValidationContext): TestCase[] {
    return [];
  }

  validate(_result: TestExecutionResult): FindingDraft[] {
    return [];
  }

  summarize(results: TestExecutionResult[]): FindingDraft[] {
    const baseline = results.find((result) => result.testCase.type === 'baseline');
    if (baseline?.status !== 'passed') return [];
    const cookies = this.setCookies(baseline);
    if (cookies.length === 0) return [];

    const findings: FindingDraft[] = [];
    const missingHttpOnly = cookies.filter((cookie) => !this.hasAttribute(cookie, 'httponly'));
    const missingSecure = cookies.filter((cookie) => !this.hasAttribute(cookie, 'secure'));
    const missingSameSite = cookies.filter((cookie) => !this.hasAttribute(cookie, 'samesite'));

    if (missingHttpOnly.length > 0 || missingSecure.length > 0) {
      findings.push(
        this.finding(
          'Session cookie missing critical security attributes',
          'Major',
          baseline,
          [
            ...this.cookieEvidence('HttpOnly', missingHttpOnly),
            ...this.cookieEvidence('Secure', missingSecure),
          ],
          'Session cookies should include HttpOnly and Secure so browser scripts cannot read them and browsers do not send them over plaintext HTTP.',
          'Set HttpOnly and Secure on every session/authentication cookie. For local non-HTTPS development, use an environment-specific exception only outside shared QA/staging/production.',
          'HttpOnly and Secure',
        ),
      );
    }

    if (missingSameSite.length > 0) {
      findings.push(
        this.finding(
          'Session cookie missing SameSite policy',
          'Minor',
          baseline,
          this.cookieEvidence('SameSite', missingSameSite),
          'Cookies without SameSite are more exposed to cross-site request contexts and CSRF-style abuse.',
          'Set SameSite=Lax or SameSite=Strict for session cookies. Use SameSite=None only when cross-site usage is required and Secure is also set.',
          'SameSite=Lax, SameSite=Strict, or a justified SameSite=None; Secure configuration',
        ),
      );
    }

    return findings;
  }

  private finding(
    issue: string,
    severity: 'Critical' | 'Major' | 'Minor',
    result: TestExecutionResult,
    evidenceParts: string[],
    impact: string,
    recommendation: string,
    expectedAttributes: string,
  ): FindingDraft {
    return {
      issue,
      severity,
      category: 'Session Security / Hijacking Protection',
      summary: 'A session-related Set-Cookie response header is missing security attributes.',
      evidence: evidenceParts.join('; '),
      impact,
      recommendation,
      expectedBehaviour: `Session/authentication cookies should be returned with ${expectedAttributes}.`,
      stepsToReproducePostman: [
        'Open Postman.',
        'Create or duplicate the affected baseline request.',
        `Set the HTTP method to ${result.testCase.method}.`,
        `Set the request URL to ${result.testCase.url}.`,
        'Use the same valid headers, query parameters, and body as the baseline request.',
        'Click Send.',
        'Open the response Headers tab.',
        'Search for every Set-Cookie response header.',
        `For each session/authentication cookie, confirm the cookie attributes include ${expectedAttributes}.`,
        'After the backend fix is deployed, send the same request again and verify the Set-Cookie attributes are present.',
      ],
      retestCriteria: `Repeat the same request and confirm session/authentication cookies include ${expectedAttributes}.`,
      scenario: 'Session cookie security review',
    };
  }

  private setCookies(result: TestExecutionResult): string[] {
    const headers = (result.responseSnapshot as { headers?: Record<string, unknown> } | undefined)?.headers ?? {};
    const match = Object.entries(headers).find(([key]) => key.toLowerCase() === 'set-cookie');
    if (!match) return [];
    const value = match[1];
    if (Array.isArray(value)) return value.map(String);
    return String(value)
      .split(/,(?=\s*[^;,=\s]+=[^;]+)/)
      .map((cookie) => cookie.trim())
      .filter(Boolean);
  }

  private hasAttribute(cookie: string, attribute: string): boolean {
    return cookie
      .split(';')
      .slice(1)
      .some((part) => part.trim().toLowerCase().startsWith(attribute.toLowerCase()));
  }

  private cookieEvidence(attribute: string, cookies: string[]): string[] {
    return cookies.map((cookie) => `${this.cookieName(cookie)} missing ${attribute}`);
  }

  private cookieName(cookie: string): string {
    return cookie.split('=')[0]?.trim() || 'Set-Cookie';
  }
}
