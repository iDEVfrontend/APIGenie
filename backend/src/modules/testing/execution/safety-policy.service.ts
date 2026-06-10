import { BadRequestException, Injectable } from '@nestjs/common';
import { isIP } from 'net';
import { EffectiveValidationPolicy } from '../../../config/validation.config';
import { TestCase } from '../types/testing.types';

@Injectable()
export class SafetyPolicyService {
  assertTargetAllowed(url: string, policy: EffectiveValidationPolicy) {
    const parsed = new URL(url);
    if (!policy.allowedProtocols.includes(parsed.protocol)) {
      throw new BadRequestException(`Protocol ${parsed.protocol} is not allowed by policy`);
    }
    if (policy.allowedDomains.length > 0 && !policy.allowedDomains.includes(parsed.hostname)) {
      throw new BadRequestException('Target domain is not allowed by policy');
    }
    if (policy.blockPrivateNetworks && this.isPrivateTarget(parsed.hostname)) {
      throw new BadRequestException('Private or localhost targets are blocked by policy');
    }
  }

  apply(testCases: TestCase[], policy: EffectiveValidationPolicy): TestCase[] {
    return [...testCases].sort((a, b) => this.priority(a.type) - this.priority(b.type)).slice(0, policy.maxRequestsPerRun).map((testCase) => {
      if (!policy.destructiveMethodsAllowed && ['DELETE'].includes(testCase.method.toUpperCase())) {
        return { ...testCase, skipExecution: true, skipReason: 'Destructive method blocked by policy' };
      }
      return testCase;
    });
  }

  private priority(type: string): number {
    const priorities: Record<string, number> = {
      baseline: 0,
      business_rule: 1,
      authentication: 2,
      jwt_hardening: 3,
      authorization: 4,
      required_fields: 5,
      input_validation: 6,
      http_method: 7,
      injection: 8,
      abuse_probes: 9,
      cors_preflight: 10,
      content_negotiation: 11,
      graphql: 12,
      prompt_injection: 13,
      resource_consumption: 14,
      rate_limit: 15,
      performance_concurrency: 16,
      performance_stability: 17,
    };
    return priorities[type] ?? 99;
  }

  private isPrivateTarget(hostname: string): boolean {
    const lower = hostname.toLowerCase();
    if (['localhost', '127.0.0.1', '::1'].includes(lower)) return true;
    if (isIP(lower) === 0) return false;
    if (lower.startsWith('10.')) return true;
    if (lower.startsWith('192.168.')) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;
    return lower.startsWith('169.254.');
  }
}
