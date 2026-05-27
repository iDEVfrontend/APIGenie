const keys = {
  accessToken: 'apigenie.accessToken',
  refreshToken: 'apigenie.refreshToken',
  user: 'apigenie.user',
};

export function getAccessToken() {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(keys.accessToken);
}

export function getRefreshToken() {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(keys.refreshToken);
}

export function setSession(input: { accessToken: string; refreshToken: string; user: unknown }) {
  window.localStorage.setItem(keys.accessToken, input.accessToken);
  window.localStorage.setItem(keys.refreshToken, input.refreshToken);
  window.localStorage.setItem(keys.user, JSON.stringify(input.user));
}

export function clearSession() {
  window.localStorage.removeItem(keys.accessToken);
  window.localStorage.removeItem(keys.refreshToken);
  window.localStorage.removeItem(keys.user);
}

export function getStoredUser<T>() {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(keys.user);
  return raw ? (JSON.parse(raw) as T) : null;
}
