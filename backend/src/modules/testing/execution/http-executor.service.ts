import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { randomUUID } from 'crypto';
import { TestCase, TestExecutionResult } from '../types/testing.types';

@Injectable()
export class HttpExecutorService {
  async execute(testCase: TestCase, timeoutMs: number): Promise<TestExecutionResult> {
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
      const response = await axios.request({
        method: normalizedTestCase.method,
        url: normalizedTestCase.url,
        headers: this.runtimeHeaders(normalizedTestCase.headers),
        data: normalizedTestCase.body,
        timeout: timeoutMs,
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
        evidence: `Received ${response.status}; expected one of ${normalizedTestCase.expectedStatuses.join(', ')}${headerEvidence}`,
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
        evidence: message,
      };
    }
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
