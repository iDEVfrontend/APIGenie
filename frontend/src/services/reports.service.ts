import { apiRequest } from '@/lib/api-client';
import { Report } from '@/lib/types';

export function createReport(input: { projectId: string; format: 'html' | 'pdf'; excludedEndpointIds?: string[] }) {
  return apiRequest<Report>('/reports', { method: 'POST', body: input, auth: true });
}

export function listReports(projectId: string) {
  return apiRequest<Report[]>(`/reports?projectId=${encodeURIComponent(projectId)}`, { auth: true });
}
