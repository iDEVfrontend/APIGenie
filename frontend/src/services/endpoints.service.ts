import { apiRequest } from '@/lib/api-client';
import { Endpoint } from '@/lib/types';

export function listEndpoints(projectId: string) {
  return apiRequest<Endpoint[]>(`/endpoints?projectId=${encodeURIComponent(projectId)}`, { auth: true });
}

export function createEndpoint(input: { projectId: string; name?: string; curlRaw: string }) {
  return apiRequest<Endpoint>('/endpoints', { method: 'POST', body: input, auth: true });
}

export function updateEndpoint(id: string, input: { name?: string; curlRaw?: string }) {
  return apiRequest<Endpoint>(`/endpoints/${id}`, { method: 'PATCH', body: input, auth: true });
}

export function deleteEndpoint(id: string) {
  return apiRequest<{ id: string; deleted: boolean }>(`/endpoints/${id}`, { method: 'DELETE', auth: true });
}
