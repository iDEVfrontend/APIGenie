import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class PerformanceConcurrencyValidator implements Validator {
  name = 'performance_concurrency';

  generate(context: ValidationContext): TestCase[] {
    if (context.method !== 'GET') return [];
    const total = Math.max(0, Math.floor(context.policy.performanceChecks?.concurrencyProbeCount ?? 2));
    return Array.from({ length: total }).map((_, index) => ({
      type: this.name,
      scenario: `Controlled concurrency probe ${index + 1}/${total}`,
      method: context.method,
      url: context.url,
      headers: context.headers,
      body: context.body,
      expectedStatuses: context.policy.expectedSuccessStatuses,
      probeDetails: {
        objective: 'Check whether a small simultaneous GET batch stays responsive under normal API usage.',
        sequence: index + 1,
        total,
        intensity: context.policy.performanceChecks?.allowDisruptive
          ? 'User-enabled higher concurrency probe; still bounded by policy caps.'
          : 'Lightweight controlled concurrency probe with a low default request count.',
        expectedSignal: 'Each concurrent sample should return a successful response within the configured timeout and latency budget.',
      },
    }));
  }

  validate(_result: TestExecutionResult): FindingDraft[] {
    return [];
  }

  summarize(results: TestExecutionResult[], thresholdMs: number): FindingDraft[] {
    const probes = results.filter((result) => result.testCase.type === this.name);
    if (probes.length < 2) return [];
    const errors = probes.filter((result) => result.status === 'error');
    if (errors.length > 0) {
      return [
        {
          issue: 'Controlled concurrency probe timed out or errored',
          severity: errors.length > 1 ? 'Major' : 'Minor',
          category: 'Performance / Concurrency',
          summary: 'One or more controlled concurrent samples did not receive a clear HTTP response.',
          evidence: `${errors.length} of ${probes.length} controlled concurrency samples returned an execution error.`,
          impact: 'The endpoint may become unstable when multiple clients call it at the same time.',
          recommendation: 'Review upstream dependencies, database query behavior, connection pools, and request timeout handling.',
          expectedBehaviour: 'Small controlled concurrent batches should return clear successful responses within the configured timeout.',
          scenario: 'Controlled concurrency probe',
        },
      ];
    }

    const passed = probes.filter((result) => result.status === 'passed' && result.responseTime);
    if (passed.length < 2) return [];
    const times = passed.map((result) => result.responseTime ?? 0);
    const max = Math.max(...times);
    if (max <= thresholdMs) return [];
    return [
      {
        issue: 'Controlled concurrency latency exceeds budget',
        severity: 'Minor',
        category: 'Performance / Concurrency',
        summary: 'A small controlled concurrent batch exceeded the configured latency threshold.',
        evidence: `Controlled concurrency response times were ${times.join('ms, ')}ms; threshold is ${thresholdMs}ms.`,
        impact: 'The endpoint may feel slow when multiple users call it at the same time.',
        recommendation: 'Review backend query efficiency, upstream calls, caching, and connection-pool capacity.',
        expectedBehaviour: 'Controlled concurrent samples should remain within the configured latency threshold.',
        scenario: 'Controlled concurrency probe',
      },
    ];
  }
}
