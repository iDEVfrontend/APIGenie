import { Injectable } from '@nestjs/common';
import OpenAI from 'openai';

@Injectable()
export class AiService {
  private readonly client: OpenAI | null;
  private lastError: string | null = null;

  constructor() {
    const apiKey = this.clean(process.env.OPENAI_API_KEY);
    this.client = apiKey ? new OpenAI({ apiKey }) : null;
  }

  isConfigured(): boolean {
    return Boolean(this.client);
  }

  status() {
    return {
      configured: Boolean(this.client),
      model: process.env.OPENAI_MODEL ?? 'gpt-5-mini',
      lastError: this.lastError,
    };
  }

  async suggestScenarioDefaults(input: unknown): Promise<Record<string, unknown> | null> {
    if (!this.client) return null;
    try {
      return await this.createJsonResponse('apigenie_scenario_defaults', {
        instructions:
          'Suggest safe API validation defaults from sanitized context. Never enable destructive tests. Return only configuration suggestions.',
        input,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            expectedSuccessStatus: { type: 'array', items: { type: 'number' } },
            expectedAuthFailureStatus: { type: 'array', items: { type: 'number' } },
            expectedForbiddenStatus: { type: 'array', items: { type: 'number' } },
            detectedFields: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  name: { type: 'string' },
                  category: { type: 'string' },
                  confidence: { type: 'string' },
                },
                required: ['name', 'category', 'confidence'],
              },
            },
            recommendedMaxRequests: { type: 'number' },
            destructiveTestRecommendation: { type: 'string' },
            reasoning: { type: 'string' },
          },
          required: [
            'expectedSuccessStatus',
            'expectedAuthFailureStatus',
            'expectedForbiddenStatus',
            'detectedFields',
            'recommendedMaxRequests',
            'destructiveTestRecommendation',
            'reasoning',
          ],
        },
      });
    } catch (caught) {
      this.lastError = caught instanceof Error ? caught.message : 'OpenAI scenario-default call failed';
      return null;
    }
  }

  async analyzeFinding(input: unknown): Promise<Record<string, unknown> | null> {
    if (!this.client) return null;
    try {
      return await this.createJsonResponse('apigenie_finding_analysis', {
        instructions:
          'Explain sanitized API QA/security findings. Do not infer secrets. Keep remediation practical, server-side, and concise.',
        input,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            issue: { type: 'string' },
            severity: { type: 'string' },
            impact: { type: 'string' },
            recommendation: { type: 'string' },
            explanation: { type: 'string' },
            confidence: { type: 'string' },
          },
          required: ['issue', 'severity', 'impact', 'recommendation', 'explanation', 'confidence'],
        },
      });
    } catch (caught) {
      this.lastError = caught instanceof Error ? caught.message : 'OpenAI finding analysis call failed';
      return null;
    }
  }

  async reviewFindingEvidence(input: unknown): Promise<Record<string, unknown> | null> {
    if (!this.client) return null;
    try {
      return await this.createJsonResponse('apigenie_finding_evidence_review', {
        instructions:
          'Review sanitized API validation evidence for false-positive risk. Do not request secrets or raw private data. Treat backend validator output as primary evidence. Return advisory JSON only; do not mark tests passed or failed. Use direct evidence-based language. Avoid vague words such as may, might, could, possibly, appears, seems, likely unless confidence is inconclusive.',
        input,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            confidence: {
              type: 'string',
              enum: ['confirmed', 'likely', 'inconclusive', 'false_positive_risk'],
            },
            falsePositiveRisk: {
              type: 'string',
              enum: ['low', 'medium', 'high'],
            },
            recommendedSeverity: {
              type: 'string',
              enum: ['Critical', 'Major', 'Minor', 'Informational'],
            },
            reason: { type: 'string' },
            recommendedNextStep: { type: 'string' },
          },
          required: ['confidence', 'falsePositiveRisk', 'recommendedSeverity', 'reason', 'recommendedNextStep'],
        },
      });
    } catch (caught) {
      this.lastError = caught instanceof Error ? caught.message : 'OpenAI finding review call failed';
      return null;
    }
  }

  async translateBusinessRequirements(input: unknown): Promise<Record<string, unknown> | null> {
    if (!this.client) return null;
    try {
      return await this.createJsonResponse('apigenie_business_requirement_rules', {
        instructions:
          'Convert sanitized plain-English API business requirements into safe APIGenie business validation rules. Do not include secrets. Do not create destructive tests. Prefer conservative expected statuses. Return only rules the backend can execute. If a requirement is too vague, include it in warnings instead of inventing behavior.',
        input,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            rules: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  name: { type: 'string' },
                  type: {
                    type: 'string',
                    enum: [
                      'required_field',
                      'negative_case',
                      'numeric_boundary',
                      'mass_assignment',
                      'response_assertion',
                      'list_pagination',
                      'no_nested_lists',
                    ],
                  },
                  enabled: { type: 'boolean' },
                  field: { type: ['string', 'null'] },
                  fieldLocation: {
                    type: ['string', 'null'],
                    enum: ['header', 'query', 'body', 'response', 'any', null],
                  },
                  removeField: { type: ['string', 'null'] },
                  addFieldsJson: { type: ['string', 'null'] },
                  testValuesJson: { type: ['string', 'null'] },
                  expectedStatuses: { type: 'array', items: { type: 'number' } },
                  expectedBodyContainsAny: { type: 'array', items: { type: 'string' } },
                  mustContainFields: { type: 'array', items: { type: 'string' } },
                  mustNotContainFields: { type: 'array', items: { type: 'string' } },
                  summary: { type: 'string' },
                },
                required: [
                  'name',
                  'type',
                  'enabled',
                  'field',
                  'fieldLocation',
                  'removeField',
                  'addFieldsJson',
                  'testValuesJson',
                  'expectedStatuses',
                  'expectedBodyContainsAny',
                  'mustContainFields',
                  'mustNotContainFields',
                  'summary',
                ],
              },
            },
            warnings: { type: 'array', items: { type: 'string' } },
          },
          required: ['rules', 'warnings'],
        },
      });
    } catch (caught) {
      this.lastError = caught instanceof Error ? caught.message : 'OpenAI business requirement translation failed';
      return null;
    }
  }

  async translateApiContract(input: unknown): Promise<Record<string, unknown> | null> {
    if (!this.client) return null;
    try {
      return await this.createJsonResponse('apigenie_api_contract_policy', {
        instructions:
          'Convert sanitized plain-text API contract documentation into an APIGenie validation policy fragment. Do not include secrets. Do not invent required fields that are documented as optional. Only mark response fields non-nullable when the contract explicitly says required and non-nullable. Convert enum and min/max constraints into business validation rules. Return JSON only.',
        input,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            expectedSuccessStatuses: { type: 'array', items: { type: 'number' } },
            expectedAuthFailureStatuses: { type: 'array', items: { type: 'number' } },
            expectedAuthorizationFailureStatuses: { type: 'array', items: { type: 'number' } },
            expectedValidationFailureStatuses: { type: 'array', items: { type: 'number' } },
            maxRequestsPerRun: { type: 'number' },
            requiredFields: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  name: { type: 'string' },
                  location: { type: 'string', enum: ['header', 'query', 'body'] },
                },
                required: ['name', 'location'],
              },
            },
            nullableFields: { type: 'array', items: { type: 'string' } },
            nonNullableFields: { type: 'array', items: { type: 'string' } },
            businessRules: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  name: { type: 'string' },
                  type: {
                    type: 'string',
                    enum: [
                      'required_field',
                      'negative_case',
                      'numeric_boundary',
                      'mass_assignment',
                      'conditional_required',
                      'response_assertion',
                      'list_pagination',
                      'no_nested_lists',
                    ],
                  },
                  enabled: { type: 'boolean' },
                  field: { type: ['string', 'null'] },
                  fieldLocation: { type: ['string', 'null'], enum: ['header', 'query', 'body', 'response', 'any', null] },
                  removeField: { type: ['string', 'null'] },
                  removeFields: { type: 'array', items: { type: 'string' } },
                  setFieldsJson: { type: ['string', 'null'] },
                  addFieldsJson: { type: ['string', 'null'] },
                  testValuesJson: { type: ['string', 'null'] },
                  expectedStatuses: { type: 'array', items: { type: 'number' } },
                  expectedBodyContainsAny: { type: 'array', items: { type: 'string' } },
                  mustContainFields: { type: 'array', items: { type: 'string' } },
                  mustNotContainFields: { type: 'array', items: { type: 'string' } },
                  summary: { type: 'string' },
                },
                required: [
                  'name',
                  'type',
                  'enabled',
                  'field',
                  'fieldLocation',
                  'removeField',
                  'removeFields',
                  'setFieldsJson',
                  'addFieldsJson',
                  'testValuesJson',
                  'expectedStatuses',
                  'expectedBodyContainsAny',
                  'mustContainFields',
                  'mustNotContainFields',
                  'summary',
                ],
              },
            },
            warnings: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'expectedSuccessStatuses',
            'expectedAuthFailureStatuses',
            'expectedAuthorizationFailureStatuses',
            'expectedValidationFailureStatuses',
            'maxRequestsPerRun',
            'requiredFields',
            'nullableFields',
            'nonNullableFields',
            'businessRules',
            'warnings',
          ],
        },
      });
    } catch (caught) {
      this.lastError = caught instanceof Error ? caught.message : 'OpenAI API contract translation failed';
      return null;
    }
  }

  private async createJsonResponse(
    name: string,
    options: { instructions: string; input: unknown; schema: Record<string, unknown> },
  ): Promise<Record<string, unknown>> {
    const response = await this.client!.responses.create({
      model: process.env.OPENAI_MODEL ?? 'gpt-5-mini',
      instructions: options.instructions,
      input: JSON.stringify(options.input),
      text: {
        format: {
          type: 'json_schema',
          name,
          strict: true,
          schema: options.schema,
        },
      },
    });
    this.lastError = null;
    return JSON.parse(response.output_text) as Record<string, unknown>;
  }

  private clean(value?: string): string | undefined {
    const cleaned = value?.trim().replace(/^["']|["']$/g, '');
    return cleaned || undefined;
  }
}
