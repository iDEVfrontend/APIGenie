import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class PerformanceStabilityValidator implements Validator {
  name = 'performance_stability';

  generate(context: ValidationContext): TestCase[] {
    if (context.method !== 'GET') return [];
    const total = Math.max(0, Math.floor(context.policy.performanceChecks?.warmProbeCount ?? 2));
    return Array.from({ length: total }).map((_, index) => ({
      type: this.name,
      scenario: `Warm latency stability probe ${index + 1}/${total}`,
      method: context.method,
      url: context.url,
      headers: context.headers,
      body: context.body,
      expectedStatuses: context.policy.expectedSuccessStatuses,
      probeDetails: {
        objective: 'Compare warm response latency against the baseline and active performance budget.',
        sequence: index + 1,
        total,
        intensity: 'Low-volume repeated GET request; this is not a rate-limit or abuse burst.',
        expectedSignal: 'Responses should remain successful and within the configured latency variance threshold.',
      },
    }));
  }

  validate(_result: TestExecutionResult): FindingDraft[] {
    return [];
  }

  summarize(results: TestExecutionResult[], thresholdMs: number): FindingDraft[] {
    const probes = results.filter((result) => result.testCase.type === this.name && result.status === 'passed' && result.responseTime);
    if (probes.length < 2) return [];
    const times = probes.map((result) => result.responseTime ?? 0);
    const max = Math.max(...times);
    const min = Math.min(...times);
    if (max <= thresholdMs || max < min * 3) return [];
    return [
      {
        issue: 'Response latency is unstable',
        severity: 'Minor',
        category: 'Performance / Stability',
        summary: 'Repeated lightweight probes showed high response-time variance.',
        evidence: `Warm probe response times ranged from ${min}ms to ${max}ms.`,
        impact: 'API consumers may experience inconsistent latency.',
        recommendation: 'Investigate dependency latency, cache behavior, database calls, and upstream services.',
        expectedBehaviour: 'Repeated lightweight requests should stay within the configured latency threshold and avoid high variance.',
        retestCriteria: 'Repeat the warm probes and confirm response times remain stable.',
        scenario: 'Warm response probes',
      },
    ];
  }
}
