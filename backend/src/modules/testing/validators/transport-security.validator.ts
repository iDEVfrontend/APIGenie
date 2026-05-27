import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class TransportSecurityValidator implements Validator {
  name = 'transport_security';

  generate(_context: ValidationContext): TestCase[] {
    return [];
  }

  validate(_result: TestExecutionResult): FindingDraft[] {
    return [];
  }

  summarize(results: TestExecutionResult[]): FindingDraft[] {
    const baseline = results.find((result) => result.testCase.type === 'baseline');
    if (!baseline) return [];
    const parsed = new URL(baseline.testCase.url);
    if (parsed.protocol === 'https:') return [];

    const protectedRequest = this.hasSensitiveHeader(baseline.testCase.headers);
    return [
      {
        issue: protectedRequest ? 'Protected request uses insecure HTTP' : 'Endpoint uses insecure HTTP',
        severity: protectedRequest ? 'Critical' : 'Major',
        category: 'Transport Security / MITM Protection',
        summary: protectedRequest
          ? 'The request sends authentication or session material over a non-HTTPS URL.'
          : 'The endpoint is reachable over non-HTTPS transport.',
        evidence: `${baseline.testCase.method} ${this.redactUrl(baseline.testCase.url)} uses ${parsed.protocol.replace(':', '').toUpperCase()}.`,
        impact: protectedRequest
          ? 'Tokens, cookies, API keys, or user data may be exposed to interception or tampering on the network.'
          : 'Requests and responses may be intercepted or modified by a network attacker.',
        recommendation: 'Use HTTPS for all API traffic, redirect HTTP to HTTPS, and enable HSTS on HTTPS responses.',
        expectedBehaviour: 'Authenticated, session-bearing, or sensitive API traffic should only use HTTPS.',
        stepsToReproducePostman: [
          'Open Postman.',
          'Create or duplicate the affected baseline request.',
          `Set the request URL to ${this.redactUrl(baseline.testCase.url)}.`,
          'Confirm the URL starts with http:// instead of https://.',
          'Review whether the request includes Authorization, Cookie, API key, or other sensitive headers.',
          'Send the request only in a safe QA/staging environment.',
          'Confirm that the API either redirects to HTTPS or rejects plaintext HTTP traffic.',
        ],
        retestCriteria: 'Repeat the request with HTTPS and confirm plaintext HTTP is rejected or redirected safely.',
        scenario: 'Transport security review',
      },
    ];
  }

  private hasSensitiveHeader(headers: Record<string, string>): boolean {
    return Object.keys(headers).some((key) =>
      ['authorization', 'cookie', 'apikey', 'api-key', 'x-api-key', 'session'].some((pattern) =>
        key.toLowerCase().includes(pattern),
      ),
    );
  }

  private redactUrl(url: string): string {
    const parsed = new URL(url);
    parsed.search = parsed.search
      ? '?[REDACTED_QUERY]'
      : '';
    return parsed.toString();
  }
}
