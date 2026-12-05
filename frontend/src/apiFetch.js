import { API_BASE_URL } from './config';

const TOKEN_KEY = 'fitbreak.access_token';
let refreshRequest;
let sessionVersion = 0;

export function getToken() {
  const current = sessionStorage.getItem(TOKEN_KEY);
  if (current) return current;
  const legacy = localStorage.getItem('token') || localStorage.getItem('access_token');
  if (legacy) saveToken(legacy);
  return legacy;
}

export function saveToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
  localStorage.removeItem('token');
  localStorage.removeItem('access_token');
}

export function clearSession() {
  sessionVersion += 1;
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem('token');
  localStorage.removeItem('access_token');
  localStorage.removeItem('user');
}

export async function apiFetch(url, options = {}) {
  const { timeout, signal, ...request } = options;
  const longRequest = /\/(chatbot\/ask|food-suggest)$/.test(url);
  const deadline = AbortSignal.timeout(timeout ?? (longRequest ? 65000 : 15000));
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const endpoint = new URL(url, window.location.href);
  const isApiOrigin = endpoint.origin === new URL(API_BASE_URL).origin;
  const isAuth = ['/login', '/register', '/logout', '/session/logout', '/session/refresh'].includes(endpoint.pathname);
  const headers = new Headers(request.headers);
  const token = isApiOrigin && !isAuth ? getToken() : null;
  const version = sessionVersion;
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const config = { ...request, headers, signal: requestSignal };
  try {
    const response = await fetch(url, config);
    if (response.status !== 401 || !isApiOrigin || isAuth || !localStorage.getItem('user')) {
      return response;
    }
    const refreshed = await refreshSession(token);
    if (!refreshed || version !== sessionVersion || requestSignal.aborted) return response;
    headers.set('Authorization', `Bearer ${refreshed}`);
    return await fetch(url, config);
  } catch (error) {
    if (deadline.aborted && !signal?.aborted) {
      throw new Error('Máy chủ phản hồi quá chậm. Vui lòng thử lại.', { cause: error });
    }
    throw error;
  }
}

function refreshSession(previousToken) {
  const current = getToken();
  if (current && current !== previousToken) return Promise.resolve(current);
  if (!refreshRequest) {
    const version = sessionVersion;
    const refresh = async () => {
      const response = await fetch(`${API_BASE_URL}/session/refresh`, {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(8000),
      });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error('Dịch vụ xác thực tạm thời không khả dụng.');
      const { access_token: token, user_id: userId } = await response.json();
      if (!token || version !== sessionVersion) return null;
      const identity = JSON.parse(localStorage.getItem('user') || 'null');
      if (!identity || identity.id !== userId) return null;
      saveToken(token);
      return token;
    };
    refreshRequest = (navigator.locks ? navigator.locks.request('fitbreak-session-refresh', refresh) : refresh())
      .finally(() => { refreshRequest = null; });
  }
  return refreshRequest;
}
