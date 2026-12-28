export interface User {
  id: string;
  username: string;
  displayName: string;
  role: 'conductor' | 'section_lead' | 'member';
  section: string | null;
  memberId: string | null;
}

export class ApiError extends Error {
  status: number;
  code: string;
  payload: unknown;

  constructor(message: string, status: number, code: string, payload: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export interface ApiInit {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export async function apiFetch<T>(path: string, init: ApiInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.body);
  }
  const response = await fetch(path, {
    method: init.method ?? 'GET',
    headers,
    body,
    credentials: 'same-origin'
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const payload = data as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(
      payload?.error?.message ?? `请求失败（HTTP ${response.status}）`,
      response.status,
      payload?.error?.code ?? 'request_failed',
      data
    );
  }
  return data as T;
}
