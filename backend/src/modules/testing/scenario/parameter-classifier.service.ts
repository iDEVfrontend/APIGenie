import { Injectable } from '@nestjs/common';
import { defaultValidationPolicy } from '../../../config/validation.config';
import { ClassifiedParameter } from '../types/testing.types';

@Injectable()
export class ParameterClassifierService {
  classify(input: {
    headers: Record<string, string>;
    queryParams: Record<string, string>;
    body?: unknown;
  }): ClassifiedParameter[] {
    const parameters: ClassifiedParameter[] = [];

    for (const [name, value] of Object.entries(input.headers)) {
      parameters.push(this.toParameter(name, value, 'header'));
    }
    for (const [name, value] of Object.entries(input.queryParams)) {
      parameters.push(this.toParameter(name, value, 'query'));
    }
    for (const [name, value] of Object.entries(this.flattenBody(input.body))) {
      parameters.push(this.toParameter(name, value, 'body'));
    }

    return parameters;
  }

  private toParameter(name: string, value: unknown, location: ClassifiedParameter['location']): ClassifiedParameter {
    return {
      name,
      location,
      category: this.categoryFor(name),
      valueShape: this.shapeFor(value),
    };
  }

  private categoryFor(name: string): string {
    const lower = name.toLowerCase();
    const matches = (patterns: string[]) => patterns.some((pattern) => lower.includes(pattern.toLowerCase()));
    if (matches(defaultValidationPolicy.sensitiveFieldPatterns)) return 'sensitive';
    if (matches(defaultValidationPolicy.tenantFieldPatterns)) return 'tenant_identifier';
    if (matches(defaultValidationPolicy.userFieldPatterns)) return 'user_identifier';
    if (matches(defaultValidationPolicy.accountFieldPatterns)) return 'resource_owner_identifier';
    if (matches(defaultValidationPolicy.roleFieldPatterns)) return 'authorization';
    if (matches(defaultValidationPolicy.financialFieldPatterns)) return 'financial';
    return 'general';
  }

  private shapeFor(value: unknown): string {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value;
  }

  private flattenBody(body: unknown, prefix = ''): Record<string, unknown> {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return {};
    }
    return Object.entries(body as Record<string, unknown>).reduce<Record<string, unknown>>((acc, [key, value]) => {
      const name = prefix ? `${prefix}.${key}` : key;
      acc[name] = value;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        Object.assign(acc, this.flattenBody(value, name));
      }
      return acc;
    }, {});
  }
}
