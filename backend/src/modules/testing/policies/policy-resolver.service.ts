import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { defaultValidationPolicy, EffectiveValidationPolicy } from '../../../config/validation.config';

@Injectable()
export class PolicyResolverService {
  resolve(policyRules?: Prisma.JsonValue | null): EffectiveValidationPolicy {
    if (!policyRules || typeof policyRules !== 'object' || Array.isArray(policyRules)) {
      return defaultValidationPolicy;
    }
    const rules = policyRules as Partial<EffectiveValidationPolicy>;
    const responseSchema = {
      ...defaultValidationPolicy.responseSchema,
      ...(rules.responseSchema ?? {}),
    };
    const contractRequiredFields = this.nonNullableFieldsFromContract(responseSchema.contract);
    responseSchema.nonNullableFields = [
      ...new Set([...(responseSchema.nonNullableFields ?? []), ...contractRequiredFields]),
    ];
    const requestSchema = {
      ...defaultValidationPolicy.requestSchema,
      ...(rules.requestSchema ?? {}),
    };
    requestSchema.requiredFields = this.normalizeRequiredInputFields([
      ...(requestSchema.requiredFields ?? []),
      ...this.requiredBodyFieldsFromContract(requestSchema.bodyContract),
    ]);

    return {
      ...defaultValidationPolicy,
      ...rules,
      executionConcurrency: this.clampedNumber(
        rules.executionConcurrency,
        defaultValidationPolicy.executionConcurrency,
        1,
        rules.performanceChecks?.allowDisruptive ? 10 : 4,
      ),
      rateLimitBurstSize: this.clampedNumber(
        rules.rateLimitBurstSize,
        defaultValidationPolicy.rateLimitBurstSize,
        1,
        rules.performanceChecks?.allowDisruptive ? 20 : 5,
      ),
      performanceChecks: this.performanceChecks(rules),
      authSetup: { ...defaultValidationPolicy.authSetup, ...(rules.authSetup ?? {}) },
      realisticTestData: {
        ...defaultValidationPolicy.realisticTestData,
        ...(rules.realisticTestData ?? {}),
        alternateValues: {
          ...(defaultValidationPolicy.realisticTestData?.alternateValues ?? {}),
          ...(rules.realisticTestData?.alternateValues ?? {}),
        },
      },
      requestSchema,
      responseSchema,
      headerRecoveryHints: rules.headerRecoveryHints ?? defaultValidationPolicy.headerRecoveryHints,
      businessRules: Array.isArray(rules.businessRules) ? rules.businessRules : [],
    };
  }

  private performanceChecks(rules: Partial<EffectiveValidationPolicy>): NonNullable<EffectiveValidationPolicy['performanceChecks']> {
    const allowDisruptive = rules.performanceChecks?.allowDisruptive === true;
    return {
      ...defaultValidationPolicy.performanceChecks,
      ...(rules.performanceChecks ?? {}),
      allowDisruptive,
      warmProbeCount: this.clampedNumber(
        rules.performanceChecks?.warmProbeCount,
        defaultValidationPolicy.performanceChecks?.warmProbeCount ?? 2,
        0,
        allowDisruptive ? 10 : 3,
      ),
      concurrencyProbeCount: this.clampedNumber(
        rules.performanceChecks?.concurrencyProbeCount,
        defaultValidationPolicy.performanceChecks?.concurrencyProbeCount ?? 2,
        0,
        allowDisruptive ? 10 : 3,
      ),
    };
  }

  private clampedNumber(value: unknown, fallback: number, min: number, max: number): number {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(numeric)));
  }

  private normalizeRequiredInputFields(
    fields: Array<{ name: string; location: 'header' | 'query' | 'body' }>,
  ): Array<{ name: string; location: 'header' | 'query' | 'body' }> {
    const seen = new Set<string>();
    return fields
      .filter((field) => field && typeof field.name === 'string' && this.isInputLocation(field.location))
      .map((field) => ({ name: field.name.trim(), location: field.location }))
      .filter((field) => {
        if (!field.name) return false;
        const key = `${field.location}:${field.name.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  private isInputLocation(location: unknown): location is 'header' | 'query' | 'body' {
    return location === 'header' || location === 'query' || location === 'body';
  }

  private requiredBodyFieldsFromContract(contract: unknown): Array<{ name: string; location: 'body' }> {
    const schema = this.unwrapSchema(contract);
    if (!schema) return [];
    return this.requiredPaths(schema).map((name) => ({ name, location: 'body' as const }));
  }

  private nonNullableFieldsFromContract(contract: unknown): string[] {
    const schema = this.unwrapSchema(contract);
    if (!schema) return [];
    return this.requiredPaths(schema);
  }

  private unwrapSchema(contract: unknown): Record<string, unknown> | null {
    if (!contract || typeof contract !== 'object' || Array.isArray(contract)) return null;
    const record = contract as Record<string, unknown>;
    const schema = record.schema ?? record.responseSchema ?? record;
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return null;
    return schema as Record<string, unknown>;
  }

  private requiredPaths(schema: Record<string, unknown>, prefix = ''): string[] {
    const paths: string[] = [];
    const required = Array.isArray(schema.required) ? schema.required.filter((entry): entry is string => typeof entry === 'string') : [];
    const properties = schema.properties;
    if (properties && typeof properties === 'object' && !Array.isArray(properties)) {
      for (const [name, property] of Object.entries(properties as Record<string, unknown>)) {
        if (!property || typeof property !== 'object' || Array.isArray(property)) continue;
        const propertySchema = property as Record<string, unknown>;
        const path = prefix ? `${prefix}.${name}` : name;
        if (required.includes(name) && !this.allowsNull(propertySchema)) {
          paths.push(path);
        }
        paths.push(...this.requiredPaths(propertySchema, path));
      }
    }

    const items = schema.items;
    if (items && typeof items === 'object' && !Array.isArray(items)) {
      paths.push(...this.requiredPaths(items as Record<string, unknown>, `${prefix || 'response'}[]`));
    }
    return paths;
  }

  private allowsNull(schema: Record<string, unknown>): boolean {
    if (schema.nullable === true) return true;
    return Array.isArray(schema.type) && schema.type.includes('null');
  }
}
