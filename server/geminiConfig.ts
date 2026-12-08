export const MISSING_GEMINI_KEY_MESSAGE =
  'GEMINI_API_KEY is not configured on the server. Please check or add GEMINI_API_KEY in Settings > Secrets.';

/**
 * Resolves the server-side Gemini API key from environment variables.
 * Never returns placeholder values like "MY_GEMINI_API_KEY".
 */
export function getConfiguredGeminiApiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.API_KEY,
    process.env.GOOGLE_API_KEY,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (trimmed && trimmed !== 'MY_GEMINI_API_KEY') {
      return trimmed;
    }
  }
  return null;
}

export function isGeminiApiKeyConfigured(): boolean {
  return getConfiguredGeminiApiKey() !== null;
}

export function requireGeminiApiKey(featureDescription?: string): string {
  const key = getConfiguredGeminiApiKey();
  if (!key) {
    throw new Error(
      featureDescription
        ? `${MISSING_GEMINI_KEY_MESSAGE} (${featureDescription})`
        : MISSING_GEMINI_KEY_MESSAGE
    );
  }
  return key;
}

export function isMissingGeminiKeyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return msg.includes('GEMINI_API_KEY is not configured');
}

export function isTransientOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /\b503\b|UNAVAILABLE|high demand|overloaded|try again later/i.test(msg);
}

function extractReadableMessage(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string; status?: string; code?: number };
        message?: string;
      };
      if (parsed?.error?.message) return parsed.error.message;
      if (parsed?.message) return parsed.message;
    } catch {
      // Not valid JSON; fall through
    }
  }
  return trimmed;
}

export function formatGeminiApiError(err: unknown, fallback: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : String(err || '');

  const msg = extractReadableMessage(raw);
  if (!msg) return fallback;

  if (msg.includes('GEMINI_API_KEY is not configured')) {
    return msg;
  }

  if (/API_KEY_INVALID|PERMISSION_DENIED|invalid api key|api key not valid/i.test(msg)) {
    return 'Your Gemini API key was rejected or lacks permission. Please check your GEMINI_API_KEY in Settings > Secrets.';
  }

  if (/RESOURCE_EXHAUSTED|quota|rate limit|429/i.test(msg)) {
    return 'Gemini API quota was reached. Wait a moment and retry, or select a billing-enabled API key in Settings > Secrets.';
  }

  if (isTransientOverloadError(msg)) {
    return 'Gemini is momentarily busy due to high demand. Please retry in a few seconds or use Start Live Voice.';
  }

  return msg;
}
