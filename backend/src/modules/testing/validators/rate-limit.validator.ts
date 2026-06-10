import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class RateLimitValidator implements Validator {
  name = 'rate_limit';

  generate(context: ValidationContext): TestCase[] {
    const total = context.policy.rateLimitBurstSize;
    return Array.from({ length: context.policy.rateLimitBurstSize }).map((_, index) => ({
      type: this.name,
      scenario: `Controlled rate-limit burst ${index + 1}/${total}`,
      method: context.method,
      url: context.url,
      headers: context.headers,
      body: context.body,
      expectedStatuses: [
        ...new Set([
          ...context.policy.expectedSuccessStatuses,
          ...context.policy.expectedValidationFailureStatuses,
          ...context.policy.expectedAuthFailureStatuses,
          ...context.policy.expectedAuthorizationFailureStatuses,
          ...context.policy.throttlingStatuses,
        ]),
      ],
      probeDetails: {
        objective: 'Check whether a small repeated-request burst receives safe responses and exposes visible throttling behavior when configured.',
        sequence: index + 1,
        total,
        intensity: 'Lightweight sequential burst using the same baseline request shape.',
        expectedSignal:
          'A normal safe response, validation/auth denial, or 429 throttling response is acceptable. Timeouts are reported as inconclusive availability signals.',
      },
    }));
  }

  validate(_result: TestExecutionResult): FindingDraft[] {
    return [];
  }

  summarize(results: TestExecutionResult[]): FindingDraft[] {
    const baseline = results.find((result) => result.testCase.type === 'baseline');
    if (baseline?.status !== 'passed') return [];
    const rateResults = results.filter((result) => result.testCase.type === this.name);
    if (rateResults.length === 0) return [];
    const timeoutFindings = this.timeoutFindings(rateResults);
    if (timeoutFindings.length > 0) return timeoutFindings;
    if (rateResults.length < 5) return [];
    const throttled = rateResults.some((result) => result.responseCode && result.testCase.expectedStatuses.includes(result.responseCode) && result.responseCode >= 429);
    return throttled
      ? []
      : [
          {
            issue: 'No visible rate limiting',
            severity: 'Major',
            category: 'Rate Limiting / Abuse Protection',
            summary: 'Controlled repeated requests completed without a visible throttling response.',
            evidence: `${rateResults.length} controlled requests completed without a throttling response.`,
            impact: 'The endpoint may be vulnerable to abuse or brute-force traffic.',
            recommendation: 'Apply project-appropriate throttling and return configured rate-limit headers/statuses.',
            expectedBehaviour: 'The API should throttle repeated requests according to the configured rate-limit policy.',
            retestCriteria: 'Repeat the controlled burst and confirm that throttling status or rate-limit headers are returned.',
            scenario: 'Controlled rate-limit burst',
          },
        ];
  }

  private timeoutFindings(rateResults: TestExecutionResult[]): FindingDraft[] {
    const timeouts = rateResults.filter((result) => result.status === 'error' && /timeout/i.test(result.evidence));
    if (timeouts.length === 0) return [];
    const severity = timeouts.length > 1 ? 'Major' : 'Minor';
    return [
      {
        issue: 'Timeout during rate-limit probe',
        severity,
        category: 'Performance / Availability',
        summary: 'A controlled rate-limit probe timed out before an HTTP response was received.',
        evidence: `${timeouts.length} of ${rateResults.length} rate-limit probes timed out. This is inconclusive for rate limiting.`,
        impact:
          'The endpoint may be slow, temporarily unavailable, throttling without a clear response, or affected by network/server latency.',
        recommendation:
          'Investigate endpoint latency and server capacity. If this timeout is expected for the environment, increase the validation timeout policy; otherwise ensure the API returns a clear response such as 429 or a safe error.',
        expectedBehaviour:
          'Rate-limit probes should receive a clear HTTP response within the configured timeout, even when throttled.',
        retestCriteria:
          'Repeat the lightweight rate-limit probes and confirm they return a clear HTTP response within the configured timeout.',
        scenario: 'Rate limit timeout',
      },
    ];
  }
}
