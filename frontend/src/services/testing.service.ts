import { apiRequest } from '@/lib/api-client';
import { AiStatus, ApiContractTranslation, BusinessRuleTranslation, TestRun } from '@/lib/types';

export function runValidation(endpointId: string) {
  return apiRequest<TestRun>('/testing/run', { method: 'POST', body: { endpointId }, auth: true, timeoutMs: 90000 });
}

export function getLatestValidationRun(endpointId: string) {
  return apiRequest<TestRun | null>(`/testing/latest/${encodeURIComponent(endpointId)}`, { auth: true });
}

export function clearValidationResults(endpointId: string) {
  return apiRequest<{ endpointId: string; deleted: number }>(`/testing/results/${encodeURIComponent(endpointId)}`, {
    method: 'DELETE',
    auth: true,
  });
}

export function translateBusinessRequirements(endpointId: string, requirements: string) {
  return apiRequest<BusinessRuleTranslation>('/testing/business-rules/translate', {
    method: 'POST',
    body: { endpointId, requirements },
    auth: true,
    timeoutMs: 60000,
  });
}

export function translateApiContract(endpointId: string, contractText: string) {
  return apiRequest<ApiContractTranslation>('/testing/api-contract/translate', {
    method: 'POST',
    body: { endpointId, contractText },
    auth: true,
    timeoutMs: 60000,
  });
}

export function getBusinessRuleAiStatus() {
  return apiRequest<AiStatus>('/testing/business-rules/ai-status', { auth: true });
}
