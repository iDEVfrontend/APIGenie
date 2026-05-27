import { apiRequest } from '@/lib/api-client';
import { AiStatus, BusinessRuleTranslation, TestRun } from '@/lib/types';

export function runValidation(endpointId: string) {
  return apiRequest<TestRun>('/testing/run', { method: 'POST', body: { endpointId }, auth: true, timeoutMs: 90000 });
}

export function translateBusinessRequirements(endpointId: string, requirements: string) {
  return apiRequest<BusinessRuleTranslation>('/testing/business-rules/translate', {
    method: 'POST',
    body: { endpointId, requirements },
    auth: true,
    timeoutMs: 60000,
  });
}

export function getBusinessRuleAiStatus() {
  return apiRequest<AiStatus>('/testing/business-rules/ai-status', { auth: true });
}
