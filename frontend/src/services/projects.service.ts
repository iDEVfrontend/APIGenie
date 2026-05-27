import { apiRequest } from '@/lib/api-client';
import { Project } from '@/lib/types';

export function listProjects() {
  return apiRequest<Project[]>('/projects', { auth: true });
}

export function createProject(input: { name: string; description?: string; environment: string; baseUrl: string }) {
  return apiRequest<Project>('/projects', { method: 'POST', body: input, auth: true });
}

export function updateProject(
  projectId: string,
  input: Partial<{ name: string; description: string; environment: string; baseUrl: string }>,
) {
  return apiRequest<Project>(`/projects/${projectId}`, { method: 'PATCH', body: input, auth: true });
}

export function deleteProject(projectId: string) {
  return apiRequest<{ id: string; deleted: boolean }>(`/projects/${projectId}`, { method: 'DELETE', auth: true });
}
