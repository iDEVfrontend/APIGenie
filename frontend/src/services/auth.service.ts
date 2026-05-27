import { apiRequest } from '@/lib/api-client';
import { AuthResponse } from '@/lib/types';

export function login(input: { email: string; password: string }) {
  return apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: input });
}

export function register(input: { email: string; password: string; fullName?: string }) {
  return apiRequest<AuthResponse>('/auth/register', { method: 'POST', body: input });
}

export function logout(refreshToken: string) {
  return apiRequest<{ success: boolean }>('/auth/logout', { method: 'POST', body: { refreshToken } });
}
