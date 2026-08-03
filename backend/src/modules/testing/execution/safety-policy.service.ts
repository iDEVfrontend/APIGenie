import { BadRequestException, Injectable } from '@nestjs/common';
import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { EffectiveValidationPolicy } from '../../../config/validation.config';
import { TestCase } from '../types/testing.types';

@Injectable()
export class SafetyPolicyService {
  async assertTargetAllowed(url: string, policy: EffectiveValidationPolicy): Promise<ResolvedTarget> {
    const parsed = new URL(url);
    if (!policy.allowedProtocols.includes(parsed.protocol)) {
      throw new BadRequestException(`Protocol ${parsed.protocol} is not allowed by policy`);
    }
    const hostname = parsed.hostname.replace(/\.$/, '').toLowerCase();
    const allowedDomains = policy.allowedDomains.map((domain) => domain.replace(/\.$/, '').toLowerCase());
    if (allowedDomains.length > 0 && !allowedDomains.includes(hostname)) {
      throw new BadRequestException('Target domain is not allowed by policy');
    }
    if (policy.blockPrivateNetworks && this.isPrivateTarget(hostname)) {
      throw new BadRequestException('Private or localhost targets are blocked by policy');
    }

    const addresses = await this.resolve(hostname);
    if (policy.blockPrivateNetworks && addresses.some((address) => this.isPrivateTarget(address))) {
      throw new BadRequestException('Target resolves to a private, reserved, or localhost address');
    }
    return { protocol: parsed.protocol, hostname, addresses };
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
    if (lower === 'localhost' || lower.endsWith('.localhost')) return true;
    if (isIP(lower) === 0) return false;
    if (lower.includes(':')) {
      const normalized = lower.replace(/^::ffff:/, '');
      if (normalized !== lower) return this.isPrivateTarget(normalized);
      return lower === '::' || lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:');
    }
    const [first = 0, second = 0] = lower.split('.').map(Number);
    return (
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 100 && second >= 64 && second <= 127) ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      (first === 198 && (second === 18 || second === 19)) ||
      first >= 224
    );
  }

  private async resolve(hostname: string): Promise<string[]> {
    if (isIP(hostname) !== 0) return [hostname];
    try {
      const records = await lookup(hostname, { all: true, verbatim: true });
      if (records.length === 0) throw new Error('No DNS records');
      return [...new Set(records.map((record) => record.address))];
    } catch {
      throw new BadRequestException('Target hostname could not be resolved safely');
    }
  }
}

export type ResolvedTarget = { protocol: string; hostname: string; addresses: string[] };
