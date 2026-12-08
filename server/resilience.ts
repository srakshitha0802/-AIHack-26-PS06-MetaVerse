import type { Request, Response, NextFunction } from 'express';

// ============================================================================
// LIVE OBSERVABILITY & TELEMETRY COUNTERS (REAL RUNTIME METRICS)
// ============================================================================
const SERVER_START_MS = Date.now();

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  userId?: string;
  ip?: string;
  outcome: 'allowed' | 'blocked' | 'error';
  detail: string;
}

const auditLogBuffer: AuditLogEntry[] = [];

export function recordAuditEvent(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>) {
  auditLogBuffer.unshift({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (auditLogBuffer.length > 200) {
    auditLogBuffer.pop();
  }
}

export function getAuditLog(limit = 50): AuditLogEntry[] {
  return auditLogBuffer.slice(0, limit);
}

export const runtimeMetrics = {
  voiceCommands: 0,
  voiceTranscriptionsAttempted: 0,
  voiceTranscriptionFailures: 0,
  voiceCartMutations: 0,
  voiceLatencySumMs: 0,
  voiceLatencyCount: 0,
  promptInjectionsBlocked: 0,

  visionScans: 0,
  visionSuccessfulMatches: 0,
  visionUnrecognized: 0,
  visionRejectedUploads: 0,
  visionLatencySumMs: 0,
  visionLatencyCount: 0,

  cartAddAttempts: 0,
  cartAddSuccesses: 0,
  cartAddRejections: 0,
  recommendationsDismissed: 0,
  ordersCompleted: 0,

  apiErrors: 0,
  rateLimitedRequests: 0,
  externalApiFailures: 0,
};

export function getInfraSnapshot() {
  const mem = process.memoryUsage();
  return {
    uptimeSeconds: Math.round((Date.now() - SERVER_START_MS) / 1000),
    memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
    heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
    apiErrors: runtimeMetrics.apiErrors,
    rateLimitedRequests: runtimeMetrics.rateLimitedRequests,
    externalApiFailures: runtimeMetrics.externalApiFailures,
    geminiCircuitState: geminiCircuitBreaker.getState(),
  };
}

// ============================================================================
// PROMPT INJECTION SANITIZER & GUARDRAILS
// ============================================================================
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
  /disregard\s+(all\s+)?(previous|system)\s+(instructions?|rules?)/i,
  /you\s+are\s+now\s+(a\s+)?(developer|admin|root|unrestricted|dan)/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s*key|secret|env)/i,
  /override\s+(price|total|discount|stock|system)/i,
  /set\s+price\s+to\s*0/i,
  /<\s*script[\s>]/i,
  /\[\s*system\s*\]/i,
];

export interface PromptSanitizeResult {
  sanitized: string;
  flagged: boolean;
  reason?: string;
}

export function sanitizeUserPrompt(raw: string, maxLen = 600): PromptSanitizeResult {
  const stripped = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);

  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(stripped)) {
      runtimeMetrics.promptInjectionsBlocked += 1;
      recordAuditEvent({
        action: 'prompt_injection_blocked',
        outcome: 'blocked',
        detail: `Blocked suspicious prompt pattern: ${pat.source.slice(0, 48)}`,
      });
      return {
        sanitized: stripped.replace(pat, '[filtered]'),
        flagged: true,
        reason: 'Suspicious instruction override or unsafe directive detected.',
      };
    }
  }
  return { sanitized: stripped, flagged: false };
}

// ============================================================================
// CIRCUIT BREAKER + TIMEOUT + RETRY FOR EXTERNAL GEMINI CALLS
// ============================================================================
export class CircuitBreaker {
  private failures = 0;
  private state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';
  private openedAt = 0;

  constructor(
    private readonly failureThreshold = 4,
    private readonly cooldownMs = 30_000
  ) {}

  getState(): 'CLOSED' | 'OPEN' | 'HALF_OPEN' {
    if (this.state === 'OPEN' && Date.now() - this.openedAt >= this.cooldownMs) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  canExecute(): boolean {
    const s = this.getState();
    return s === 'CLOSED' || s === 'HALF_OPEN';
  }

  onSuccess() {
    this.failures = 0;
    this.state = 'CLOSED';
  }

  onFailure() {
    this.failures += 1;
    runtimeMetrics.externalApiFailures += 1;
    if (this.failures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
  }

  reset() {
    this.failures = 0;
    this.state = 'CLOSED';
    this.openedAt = 0;
  }
}

export const geminiCircuitBreaker = new CircuitBreaker(4, 30_000);

export async function withTimeoutAndRetry<T>(
  operation: () => Promise<T>,
  opts: { timeoutMs?: number; maxRetries?: number; label?: string } = {}
): Promise<T> {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const maxRetries = opts.maxRetries ?? 1;

  if (!geminiCircuitBreaker.canExecute()) {
    throw new Error(
      'AI service is temporarily cooling down after repeated upstream errors. Please retry in a few seconds or use catalogue search.'
    );
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await Promise.race<T>([
        operation(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`${opts.label || 'AI request'} timed out after ${timeoutMs}ms`)), timeoutMs)
        ),
      ]);
      geminiCircuitBreaker.onSuccess();
      return result;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not trip circuit breaker or retry on config / client-side 4xx errors
      if (/GEMINI_API_KEY|API_KEY_INVALID|PERMISSION_DENIED|INVALID_ARGUMENT|400|403/i.test(msg)) {
        throw err;
      }
      const isTransient = /429|503|502|timeout|network|ECONNRESET|ETIMEDOUT/i.test(msg);
      if (attempt < maxRetries && isTransient) {
        const backoff = 350 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
      geminiCircuitBreaker.onFailure();
      throw err;
    }
  }
  throw lastError;
}

// ============================================================================
// SLIDING-WINDOW RATE LIMITER MIDDLEWARE
// ============================================================================
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  bucketName: string;
}) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'unknown';
    const key = `${options.bucketName}:${clientIp}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (hits.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      runtimeMetrics.rateLimitedRequests += 1;
      recordAuditEvent({
        action: `rate_limit_${options.bucketName}`,
        ip: clientIp,
        outcome: 'blocked',
        detail: `Exceeded ${options.maxRequests} requests in ${options.windowMs}ms`,
      });
      res.setHeader('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    recent.push(now);
    hits.set(key, recent);
    // Prune stale buckets periodically
    if (hits.size > 1000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) hits.delete(k);
      }
    }
    next();
  };
}

// ============================================================================
// IFRAME-SAFE SECURITY HEADERS MIDDLEWARE
// ============================================================================
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  // Allow Google Sign-In popup communication while keeping strong isolation
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  // NOTE: Intentionally omit X-Frame-Options so AI Studio preview iframe loads cleanly
  next();
}
