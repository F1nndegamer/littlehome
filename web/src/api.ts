/** API client for the LittleHome backend. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Opts = { method?: string; body?: unknown; formData?: FormData; signal?: AbortSignal };

export async function api<T = any>(path: string, opts: Opts = {}): Promise<T> {
  const init: RequestInit = {
    method: opts.method ?? (opts.body !== undefined || opts.formData ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: {},
    signal: opts.signal,
  };
  if (opts.formData) {
    init.body = opts.formData;
  } else if (opts.body !== undefined) {
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'Cannot reach the LittleHome server. Check your connection.');
  }
  const text = await res.text();
  let data: any = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new Event('lh:unauthorized'));
    }
    const msg = (data && typeof data === 'object' && (data.error || data.message)) || `Request failed (${res.status})`;
    throw new ApiError(res.status, String(msg));
  }
  return data as T;
}

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

export async function uploadFile(file: File, itemType?: string | null, itemId?: string | null) {
  const fd = new FormData();
  fd.append('file', file);
  if (itemType) fd.append('itemType', itemType);
  if (itemId) fd.append('itemId', itemId);
  const res = await api<{ item: any }>('/api/files', { formData: fd });
  return res.item;
}
