/**
 * Runtime HTTP client for the internal Python FastAPI recommendation-service.
 *
 * Reads `process.env.RECSYS_SERVICE_URL` dynamically inside functions so Vercel
 * service bindings resolve at request runtime (never during builds or middleware).
 */

export interface RecsysHealthResponse {
  configured: boolean;
  reachable: boolean;
  status?: string;
  active_model_version?: string | null;
  cache_hits?: number;
  cache_misses?: number;
  error?: string;
}

export interface RecsysPopularItem {
  product_id: string;
  product_name?: string;
  score: number;
}

export interface RecsysFbtItem {
  product_id: string;
  product_name?: string;
  score: number;
  support?: number;
  confidence?: number;
  lift?: number;
  matched_antecedents?: string[];
}

const REQUEST_TIMEOUT_MS = 1500;
const FAILURE_COOLDOWN_MS = 15_000;
let cooldownUntilMs = 0;

/**
 * Returns the bound `recommendation-service` base URL at runtime, or null when unset.
 */
export function getRecsysServiceBaseUrl(): string | null {
  const raw = (process.env.RECSYS_SERVICE_URL || '').trim();
  if (!raw) return null;
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function buildRecsysUrl(relativePath: string, query?: Record<string, string | number | undefined>): URL | null {
  const baseUrl = getRecsysServiceBaseUrl();
  if (!baseUrl) return null;

  const cleanPath = relativePath.replace(/^\/+/, '');
  const url = new URL(cleanPath, baseUrl);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url;
}

async function requestRecsys<T>(
  relativePath: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    query?: Record<string, string | number | undefined>;
    bypassCooldown?: boolean;
  } = {}
): Promise<T | null> {
  if (!options.bypassCooldown && Date.now() < cooldownUntilMs) {
    return null;
  }

  const url = buildRecsysUrl(relativePath, options.query);
  if (!url) return null;

  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      return null;
    }

    cooldownUntilMs = 0;
    return (await res.json()) as T;
  } catch {
    cooldownUntilMs = Date.now() + FAILURE_COOLDOWN_MS;
    return null;
  }
}

export async function fetchRecsysHealth(): Promise<RecsysHealthResponse> {
  const url = buildRecsysUrl('api/v1/recsys/health');
  if (!url) {
    return { configured: false, reachable: false };
  }

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!res.ok) {
      return {
        configured: true,
        reachable: false,
        error: `HTTP ${res.status}`,
      };
    }
    const payload = (await res.json()) as {
      status?: string;
      active_model_version?: string | null;
      cache_hits?: number;
      cache_misses?: number;
    };
    cooldownUntilMs = 0;
    return {
      configured: true,
      reachable: true,
      status: payload.status,
      active_model_version: payload.active_model_version,
      cache_hits: payload.cache_hits,
      cache_misses: payload.cache_misses,
    };
  } catch (err) {
    cooldownUntilMs = Date.now() + FAILURE_COOLDOWN_MS;
    return {
      configured: true,
      reachable: false,
      error: err instanceof Error ? err.message : 'Unreachable',
    };
  }
}

export async function fetchRecsysPopular(params: {
  limit: number;
  category?: string;
}): Promise<{ model_version: string; items: RecsysPopularItem[] } | null> {
  return requestRecsys<{ model_version: string; items: RecsysPopularItem[] }>('api/v1/recsys/popular', {
    query: {
      limit: params.limit,
      category: params.category || undefined,
    },
  });
}

export async function fetchRecsysFbt(params: {
  productIds: string[];
  limit: number;
}): Promise<{ model_version: string; items: RecsysFbtItem[] } | null> {
  if (params.productIds.length === 0) return null;
  return requestRecsys<{ model_version: string; items: RecsysFbtItem[] }>('api/v1/recsys/fbt', {
    method: 'POST',
    body: {
      product_ids: params.productIds,
      limit: params.limit,
    },
  });
}

export async function reloadRecsysModels(): Promise<{ status: string; active_model_version: string } | null> {
  return requestRecsys<{ status: string; active_model_version: string }>('api/v1/recsys/models/reload', {
    method: 'POST',
    bypassCooldown: true,
  });
}

export async function rollbackRecsysModels(): Promise<{ status: string; registry: unknown } | null> {
  return requestRecsys<{ status: string; registry: unknown }>('api/v1/recsys/models/rollback', {
    method: 'POST',
    bypassCooldown: true,
  });
}
