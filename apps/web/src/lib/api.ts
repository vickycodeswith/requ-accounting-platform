const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1';

type Tokens = { accessToken: string; refreshToken: string };

const STORAGE_KEY = 'requ.session';
const BRANCH_KEY = 'requ.branch';

export const session = {
  read(): Tokens | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Tokens) : null;
    } catch {
      return null;
    }
  },
  write(tokens: Tokens) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
  },
  clear() {
    localStorage.removeItem(STORAGE_KEY);
  },
};

export const activeBranch = {
  get: () => localStorage.getItem(BRANCH_KEY) ?? '',
  set: (branchId: string) =>
    branchId ? localStorage.setItem(BRANCH_KEY, branchId) : localStorage.removeItem(BRANCH_KEY),
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

let refreshInFlight: Promise<Tokens | null> | null = null;

/**
 * Single fetch wrapper for the whole app. On a 401 it refreshes once and
 * retries; concurrent callers share one refresh so a page with six queries
 * does not burn six refresh tokens.
 */
export async function api<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  const send = async (token?: string): Promise<Response> =>
    fetch(`${BASE_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(activeBranch.get() ? { 'X-Branch-Id': activeBranch.get() } : {}),
        ...options.headers,
      },
    });

  const tokens = session.read();
  let response = await send(options.skipAuth ? undefined : tokens?.accessToken);

  if (response.status === 401 && !options.skipAuth && tokens?.refreshToken) {
    refreshInFlight ??= refreshSession(tokens.refreshToken).finally(() => {
      refreshInFlight = null;
    });
    const refreshed = await refreshInFlight;
    if (!refreshed) {
      session.clear();
      window.location.href = '/login';
      throw new ApiError('Session expired', 401, 'UNAUTHORIZED');
    }
    response = await send(refreshed.accessToken);
  }

  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = (payload as { error?: { message: string; code: string; details?: unknown } }).error;
    throw new ApiError(
      error?.message ?? 'Request failed',
      response.status,
      error?.code ?? 'UNKNOWN',
      error?.details,
    );
  }
  return payload as T;
}

async function refreshSession(refreshToken: string): Promise<Tokens | null> {
  try {
    const response = await fetch(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return null;
    const tokens = (await response.json()) as Tokens;
    session.write(tokens);
    return tokens;
  } catch {
    return null;
  }
}
