import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { randomUUID } from 'crypto';
import { Agent as HttpAgent } from 'http';
import { Agent as HttpsAgent } from 'https';
import { EffectiveValidationPolicy } from '../../../config/validation.config';
import { ResolvedTarget, SafetyPolicyService } from './safety-policy.service';
import { TestCase, TestExecutionResult } from '../types/testing.types';

@Injectable()
export class HttpExecutorService {
  constructor(private readonly safetyPolicy: SafetyPolicyService = new SafetyPolicyService()) {}

  async execute(testCase: TestCase, timeoutMs: number, policy: EffectiveValidationPolicy): Promise<TestExecutionResult> {
    const normalizedTestCase = {
      ...testCase,
      expectedStatuses: [...new Set(testCase.expectedStatuses)],
    };

    if (testCase.skipExecution) {
      return {
        testCase: normalizedTestCase,
        status: 'blocked',
        evidence: testCase.skipReason ?? 'Skipped by safety policy',
      };
    }

    const started = Date.now();
    try {
      const target = await this.safetyPolicy.assertTargetAllowed(normalizedTestCase.url, policy);
      const response = await axios.request({
        method: normalizedTestCase.method,
        url: normalizedTestCase.url,
        headers: this.runtimeHeaders(normalizedTestCase.headers),
        data: normalizedTestCase.body,
        timeout: timeoutMs,
        maxRedirects: 0,
        httpAgent: this.agentFor(target, HttpAgent),
        httpsAgent: this.agentFor(target, HttpsAgent),
        validateStatus: () => true,
      });
      const responseTime = Date.now() - started;
      const statusPassed = normalizedTestCase.expectedStatuses.includes(response.status);
      const headerPassed = this.expectedHeadersPassed(response.headers, normalizedTestCase.expectedHeaders);
      const passed = statusPassed && headerPassed;
      const headerEvidence = headerPassed ? '' : `; missing expected headers ${Object.keys(normalizedTestCase.expectedHeaders ?? {}).join(', ')}`;
      return {
        testCase: normalizedTestCase,
        status: passed ? 'passed' : 'failed',
        responseCode: response.status,
        responseTime,
        evidence: this.evidence(normalizedTestCase, response.status, headerEvidence),
        responseSnapshot: {
          headers: response.headers,
          body: response.data,
        },
      };
    } catch (error) {
      const responseTime = Date.now() - started;
      const message = error instanceof AxiosError ? error.message : 'Request execution failed';
      return {
        testCase: normalizedTestCase,
        status: 'error',
        responseTime,
        evidence: this.errorEvidence(normalizedTestCase, message),
      };
    }
  }

  // The Agent lookup pins the connection to the addresses validated immediately
  // beforehand. This closes the DNS-rebinding window without changing TLS SNI.
  private agentFor(target: ResolvedTarget, Agent: typeof HttpAgent | typeof HttpsAgent) {
    const address = target.addresses[0];
    return new Agent({
      lookup: (_hostname, options, callback) => callback(null, address, address.includes(':') ? 6 : 4),
    });
  }

  private evidence(testCase: TestCase, status: number, headerEvidence: string): string {
    const expected = `expected one of ${testCase.expectedStatuses.join(', ')}`;
    if (testCase.type === 'rate_limit') {
      const sequence =
        testCase.probeDetails?.sequence && testCase.probeDetails?.total
          ? ` ${testCase.probeDetails.sequence}/${testCase.probeDetails.total}`
          : '';
      const signal =
        status === 429
          ? 'Visible throttling was observed for this burst sample.'
          : 'This burst sample completed with a safe response; visible throttling is assessed across all burst samples.';
      return `Rate-limit burst sample${sequence} received ${status}; ${expected}. ${signal}${headerEvidence}`;
    }
    if (testCase.type === 'performance_stability') {
      const sequence =
        testCase.probeDetails?.sequence && testCase.probeDetails?.total
          ? ` ${testCase.probeDetails.sequence}/${testCase.probeDetails.total}`
          : '';
      return `Warm latency sample${sequence} received ${status}; ${expected}. Latency stability is assessed across warm samples.${headerEvidence}`;
    }
    if (testCase.type === 'performance_concurrency') {
      const sequence =
        testCase.probeDetails?.sequence && testCase.probeDetails?.total
          ? ` ${testCase.probeDetails.sequence}/${testCase.probeDetails.total}`
          : '';
      return `Controlled concurrency sample${sequence} received ${status}; ${expected}. Concurrency stability is assessed across the batch.${headerEvidence}`;
    }
    return `Received ${status}; ${expected}${headerEvidence}`;
  }

  private errorEvidence(testCase: TestCase, message: string): string {
    if (testCase.type === 'rate_limit') {
      const sequence =
        testCase.probeDetails?.sequence && testCase.probeDetails?.total
          ? ` ${testCase.probeDetails.sequence}/${testCase.probeDetails.total}`
          : '';
      return `Rate-limit burst sample${sequence} did not receive an HTTP response: ${message}. This is treated as an inconclusive availability/performance signal, not proof that rate limiting failed.`;
    }
    if (testCase.type === 'performance_stability') {
      const sequence =
        testCase.probeDetails?.sequence && testCase.probeDetails?.total
          ? ` ${testCase.probeDetails.sequence}/${testCase.probeDetails.total}`
          : '';
      return `Warm latency sample${sequence} did not receive an HTTP response: ${message}. This is treated as a performance/availability signal.`;
    }
    if (testCase.type === 'performance_concurrency') {
      const sequence =
        testCase.probeDetails?.sequence && testCase.probeDetails?.total
          ? ` ${testCase.probeDetails.sequence}/${testCase.probeDetails.total}`
          : '';
      return `Controlled concurrency sample${sequence} did not receive an HTTP response: ${message}. This is treated as a concurrency stability signal.`;
    }
    return message;
  }

  private expectedHeadersPassed(
    headers: Record<string, unknown>,
    expectedHeaders?: Record<string, string[]>,
  ): boolean {
    if (!expectedHeaders) return true;
    const lower = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)]));
    return Object.entries(expectedHeaders).every(([key, allowedValues]) => {
      const actual = lower[key.toLowerCase()];
      if (!actual) return false;
      if (allowedValues.length === 0) return true;
      return allowedValues.some((value) => actual.toLowerCase().includes(value.toLowerCase()));
    });
  }

  private runtimeHeaders(headers: Record<string, string>): Record<string, string> {
    return {
      'User-Agent': 'PostmanRuntime/7.54.0',
      Accept: '*/*',
      'Cache-Control': 'no-cache',
      'Postman-Token': randomUUID(),
      Connection: 'keep-alive',
      'Accept-Encoding': 'gzip, deflate, br',
      ...headers,
    };
  }
}
