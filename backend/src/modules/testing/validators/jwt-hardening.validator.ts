import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class JwtHardeningValidator implements Validator {
  name = 'jwt_hardening';

  generate(context: ValidationContext): TestCase[] {
    if (context.scenario.endpointType === 'authentication' && context.scenario.authRequired === false) return [];
    const authHeader = Object.keys(context.headers).find((key) => key.toLowerCase() === 'authorization');
    if (!authHeader) return [];
    const token = this.bearerToken(context.headers[authHeader]);
    if (!token || token.split('.').length !== 3) return [];

    return [
      {
        type: this.name,
        scenario: 'Expired JWT token',
        method: context.method,
        url: context.url,
        headers: { ...context.headers, [authHeader]: `Bearer ${this.withJwtPayload(token, { exp: 1 })}` },
        body: context.body,
        expectedStatuses: context.policy.expectedAuthFailureStatuses,
      },
      {
        type: this.name,
        scenario: 'JWT invalid signature',
        method: context.method,
        url: context.url,
        headers: { ...context.headers, [authHeader]: `Bearer ${this.invalidSignature(token)}` },
        body: context.body,
        expectedStatuses: context.policy.expectedAuthFailureStatuses,
      },
      {
        type: this.name,
        scenario: 'JWT alg none',
        method: context.method,
        url: context.url,
        headers: { ...context.headers, [authHeader]: `Bearer ${this.algNoneToken(token)}` },
        body: context.body,
        expectedStatuses: context.policy.expectedAuthFailureStatuses,
      },
      ...this.claimMismatchTests(context, authHeader, token),
    ];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    if (result.status === 'passed') return [];
    return [
      {
        issue: 'JWT hardening validation failed',
        severity: 'Critical',
        category: 'Authentication / JWT Hardening',
        summary: 'Endpoint did not return the configured authentication failure response for a manipulated JWT.',
        evidence: result.evidence,
        impact: 'Malformed, expired, or manipulated tokens may reach business logic or trigger internal errors.',
        recommendation: 'Reject expired, unsigned, tampered, and claim-mismatched JWTs in authentication middleware with a consistent 401 response.',
        expectedBehaviour: 'The API should reject manipulated JWTs with the configured authentication failure status.',
        retestCriteria: 'Repeat the JWT manipulation and confirm that the API returns the configured authentication failure response.',
        scenario: result.testCase.scenario,
      },
    ];
  }

  private claimMismatchTests(context: ValidationContext, authHeader: string, token: string): TestCase[] {
    const payload = this.decodePayload(token);
    if (!payload) return [];
    return ['tenantCode', 'mvnoId', 'mvneId', 'role']
      .filter((claim) => payload[claim] !== undefined)
      .slice(0, 3)
      .map((claim) => ({
        type: this.name,
        scenario: `JWT claim mismatch ${claim}`,
        method: context.method,
        url: context.url,
        headers: { ...context.headers, [authHeader]: `Bearer ${this.withJwtPayload(token, { [claim]: this.mismatchedValue(payload[claim]) })}` },
        body: context.body,
        expectedStatuses: [...new Set([...context.policy.expectedAuthFailureStatuses, ...context.policy.expectedAuthorizationFailureStatuses])],
      }));
  }

  private bearerToken(value: string): string | null {
    const match = value.match(/^Bearer\s+(.+)$/i);
    return match?.[1] ?? null;
  }

  private decodePayload(token: string): Record<string, unknown> | null {
    try {
      return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  private withJwtPayload(token: string, patch: Record<string, unknown>): string {
    const [header, payload, signature] = token.split('.');
    const nextPayload = { ...(this.decodePayload(token) ?? {}), ...patch };
    return [header, Buffer.from(JSON.stringify(nextPayload)).toString('base64url'), signature].join('.');
  }

  private invalidSignature(token: string): string {
    const [header, payload] = token.split('.');
    return [header, payload, 'invalidsignature'].join('.');
  }

  private algNoneToken(token: string): string {
    const payload = token.split('.')[1];
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    return [header, payload, ''].join('.');
  }

  private mismatchedValue(value: unknown): string | number {
    if (typeof value === 'number') return value + 999999;
    if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value) + 999999;
    return 'APIGENIE_MISMATCH';
  }
}
