import { Injectable } from '@nestjs/common';
import { EffectiveValidationPolicy } from '../../../config/validation.config';
import { FindingDraft, TestExecutionResult } from '../types/testing.types';

@Injectable()
export class PerformanceBudgetValidator {
  summarize(results: TestExecutionResult[], policy: EffectiveValidationPolicy): FindingDraft[] {
    const budget = policy.performanceBudget;
    if (!budget) return [];
    const findings: FindingDraft[] = [];
    const successful = results.filter((result) => result.status === 'passed');
    const baseline = successful.find((result) => result.testCase.type === 'baseline');

    if (baseline?.responseTime && budget.baselineMs && baseline.responseTime > budget.baselineMs) {
      findings.push({
        issue: 'Baseline latency exceeds performance budget',
        severity: 'Minor',
        category: 'Performance / Budget',
        summary: 'Baseline response time exceeded the configured endpoint budget.',
        evidence: `Baseline took ${baseline.responseTime}ms; budget is ${budget.baselineMs}ms.`,
        impact: 'Consumers may experience slower than expected responses for the normal successful request.',
        recommendation: 'Review backend query efficiency, upstream latency, caching, and response payload size.',
        expectedBehaviour: 'Baseline response time should remain within the configured performance budget.',
        retestCriteria: 'Repeat validation and confirm baseline latency is within budget.',
        scenario: 'Performance budget',
      });
    }

    const responseKb = baseline ? this.responseSizeKb(baseline.responseSnapshot) : 0;
    if (baseline && budget.maxResponseKb && responseKb > budget.maxResponseKb) {
      findings.push({
        issue: 'Response size exceeds performance budget',
        severity: 'Major',
        category: 'Performance / Payload Size',
        summary: 'Baseline response payload is larger than the configured budget.',
        evidence: `Baseline response is approximately ${responseKb}KB; budget is ${budget.maxResponseKb}KB.`,
        impact: 'Large payloads increase network cost, client parsing time, and backend load.',
        recommendation: 'Reduce response payload, paginate large lists, remove nested collections, or use separate endpoints for heavy data.',
        expectedBehaviour: 'Successful responses should stay within the configured response-size budget.',
        retestCriteria: 'Repeat validation and confirm response size is within budget.',
        scenario: 'Response size budget',
      });
    }

    const timed = successful.filter(
      (result) => ['baseline', 'performance_stability', 'performance_concurrency'].includes(result.testCase.type) && result.responseTime,
    );
    if (timed.length >= 2) {
      const times = timed.map((result) => result.responseTime ?? 0).sort((a, b) => a - b);
      const p95 = times[Math.ceil(times.length * 0.95) - 1] ?? times[times.length - 1];
      const min = times[0];
      const max = times[times.length - 1];
      if (budget.p95Ms && p95 > budget.p95Ms) {
        findings.push({
          issue: 'Repeated response latency exceeds p95 budget',
          severity: 'Minor',
          category: 'Performance / Budget',
          summary: 'Repeated lightweight requests exceeded the configured p95-style budget.',
          evidence: `Observed response times: ${times.join('ms, ')}ms; p95-style value is ${p95}ms; budget is ${budget.p95Ms}ms.`,
          impact: 'Users may see consistently slow responses under normal repeated access.',
          recommendation: 'Investigate slow dependencies, database access, cache behavior, and response size.',
          expectedBehaviour: 'Repeated successful requests should remain within the configured p95-style budget.',
          retestCriteria: 'Repeat validation and confirm repeated response latency is within budget.',
          scenario: 'Performance budget',
        });
      }
      if (budget.maxVarianceMs && max - min > budget.maxVarianceMs) {
        findings.push({
          issue: 'Response latency variance exceeds performance budget',
          severity: 'Minor',
          category: 'Performance / Stability',
          summary: 'Repeated requests showed higher latency variance than the configured budget.',
          evidence: `Fastest response was ${min}ms and slowest was ${max}ms; variance ${max - min}ms exceeds budget ${budget.maxVarianceMs}ms.`,
          impact: 'Clients may experience inconsistent API response times.',
          recommendation: 'Investigate dependency variance, cache misses, database query plans, and upstream service instability.',
          expectedBehaviour: 'Repeated request latency should remain stable within the configured variance budget.',
          retestCriteria: 'Repeat validation and confirm response-time variance is within budget.',
          scenario: 'Performance stability budget',
        });
      }
    }

    return findings;
  }

  private responseSizeKb(snapshot: unknown): number {
    const body = snapshot && typeof snapshot === 'object' ? (snapshot as { body?: unknown }).body : undefined;
    return Math.ceil(Buffer.byteLength(JSON.stringify(body ?? ''), 'utf8') / 1024);
  }
}
