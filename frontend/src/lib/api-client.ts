import { clearSession, getAccessToken, getRefreshToken, setSession } from './storage';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api';

type RequestOptions = {
  method?: string;
  body?: unknown;
  auth?: boolean;
  timeoutMs?: number;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await request(path, options);
  if (response.status !== 401 || !options.auth) {
    return parse<T>(response);
  }

  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    clearSession();
    return parse<T>(response);
  }

  const refreshResponse = await request('/auth/refresh', {
    method: 'POST',
    body: { refreshToken },
    auth: false,
  });
  if (!refreshResponse.ok) {
    clearSession();
    return parse<T>(response);
  }
  const refreshed = await refreshResponse.json();
  setSession({
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    user: refreshed.user ?? {},
  });
  return parse<T>(await request(path, options));
}

async function request(path: string, options: RequestOptions) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 60000);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.auth) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('Request timed out. The target API may be slow or unreachable.', 408);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new ApiError(payload?.message ?? 'Request failed', response.status, payload);
  }
  return payload as T;
}
