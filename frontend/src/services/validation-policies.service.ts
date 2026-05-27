import { apiRequest } from '@/lib/api-client';
import { RequestReadiness, ValidationPolicy } from '@/lib/types';

export function listValidationPolicies(projectId: string) {
  return apiRequest<ValidationPolicy[]>(`/validation-policies?projectId=${encodeURIComponent(projectId)}`, {
    auth: true,
  });
}

export function upsertValidationPolicy(input: {
  id?: string;
  projectId?: string;
  endpointId?: string;
  name: string;
  scope: 'project' | 'endpoint';
  rules: Record<string, unknown>;
  isActive?: boolean;
}) {
  return apiRequest<ValidationPolicy>('/validation-policies', { method: 'POST', body: input, auth: true });
}

export function getRequestReadiness(endpointId: string) {
  return apiRequest<RequestReadiness>(`/testing/readiness/${endpointId}`, { auth: true });
}
