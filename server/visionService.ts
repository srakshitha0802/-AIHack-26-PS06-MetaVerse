import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  Product,
  VisionDetectedItem,
  VisionIdentifyResponse,
  VisionMatchedProduct,
} from '../src/types';
import { PRODUCTS } from '../src/data/products';
import { getSimilarProducts } from '../src/engine/recommender';
import { validateProductOperation } from '../src/engine/productValidator';
import { recordAuditEvent, runtimeMetrics, withTimeoutAndRetry } from './resilience';
import { requireGeminiApiKey } from './geminiConfig';

const VISION_MODEL = 'gemini-3.1-flash-lite';
const FALLBACK_VISION_MODEL = 'gemini-4-hydrogen';
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB
const MIN_IMAGE_BYTES = 64;

let cachedVisionApiKey: string | null = null;
let cachedVisionAi: GoogleGenAI | null = null;

function getVisionAiClient(): GoogleGenAI {
  const apiKey = requireGeminiApiKey('visual product recognition');
  if (!cachedVisionAi || cachedVisionApiKey !== apiKey) {
    cachedVisionApiKey = apiKey;
    cachedVisionAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedVisionAi;
}

export interface ImageValidationOutcome {
  ok: boolean;
  error?: string;
  normalizedMime?: 'image/jpeg' | 'image/png' | 'image/webp';
  byteLength?: number;
}

/**
 * Validates image MIME type, base64 structure, size limits, and binary magic-byte header
 * to reject spoofed, corrupted, oversized, or malicious uploads.
 */
export function validateImagePayload(
  imageBase64: string,
  declaredMimeType: string
): ImageValidationOutcome {
  const cleanMime = String(declaredMimeType || '').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_IMAGE_MIMES.has(cleanMime)) {
    runtimeMetrics.visionRejectedUploads += 1;
    recordAuditEvent({
      action: 'vision_upload_rejected',
      outcome: 'blocked',
      detail: `Unsupported image MIME type: ${cleanMime}`,
    });
    return {
      ok: false,
      error: 'Unsupported image format. Please upload a JPEG, PNG, or WEBP photo.',
    };
  }

  const stripped = String(imageBase64 || '')
    .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')
    .replace(/\s+/g, '');

  if (!stripped || !/^[A-Za-z0-9+/=]+$/.test(stripped)) {
    runtimeMetrics.visionRejectedUploads += 1;
    return {
      ok: false,
      error: 'Invalid base64 image payload.',
    };
  }

  const buf = Buffer.from(stripped, 'base64');
  if (buf.length < MIN_IMAGE_BYTES) {
    runtimeMetrics.visionRejectedUploads += 1;
    return {
      ok: false,
      error: 'Image file is empty or too small to analyze.',
    };
  }
  if (buf.length > MAX_IMAGE_BYTES) {
    runtimeMetrics.visionRejectedUploads += 1;
    recordAuditEvent({
      action: 'vision_upload_rejected',
      outcome: 'blocked',
      detail: `Oversized image upload (${buf.length} bytes)`,
    });
    return {
      ok: false,
      error: 'Image exceeds the 6 MB maximum upload size. Please capture or upload a smaller photo.',
    };
  }

  // Magic-byte signature check
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    runtimeMetrics.visionRejectedUploads += 1;
    recordAuditEvent({
      action: 'vision_upload_rejected',
      outcome: 'blocked',
      detail: 'File magic bytes did not match JPEG, PNG, or WEBP',
    });
    return {
      ok: false,
      error: 'Image file failed signature verification. Please upload a valid JPEG, PNG, or WEBP image.',
    };
  }

  const normalizedMime: 'image/jpeg' | 'image/png' | 'image/webp' = isPng
    ? 'image/png'
    : isWebp
    ? 'image/webp'
    : 'image/jpeg';

  return { ok: true, normalizedMime, byteLength: buf.length };
}

export interface RawVisualDetection {
  label: string;
  brand?: string;
  packSize?: string;
  categoryGuess?: string;
  ocrText?: string;
  barcode?: string;
  confidence: number;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches extracted visual/OCR/barcode detections against the authoritative FreshCart catalogue
 * and runs every candidate through the Centralized Product Validation Engine.
 */
export function matchVisualDetectionsToCatalogue(
  detections: RawVisualDetection[],
  catalogue: Product[] = PRODUCTS
): VisionDetectedItem[] {
  return detections.map((det) => {
    const cleanBarcode = det.barcode ? det.barcode.replace(/\D/g, '') : '';
    const brandNorm = norm(det.brand || '');
    const labelNorm = norm(det.label || '');
    const packNorm = norm(det.packSize || '').replace(/\s+/g, '');
    const ocrNorm = norm(det.ocrText || '');
    const queryTokens = Array.from(
      new Set(`${brandNorm} ${labelNorm} ${ocrNorm}`.split(' ').filter((t) => t.length >= 2))
    );

    const scored: Array<{ product: Product; score: number; matchedBy: string[] }> = [];

    for (const prod of catalogue) {
      if (prod.status !== 'active') continue;
      let score = 0;
      const matchedBy: string[] = [];

      if (cleanBarcode && prod.barcode && prod.barcode === cleanBarcode) {
        score += 180;
        matchedBy.push(`Exact barcode (${cleanBarcode})`);
      }

      const pName = norm(prod.name);
      const pShort = norm(prod.shortName);
      const pBrand = norm(prod.brand);
      const pPack = norm(prod.packSize).replace(/\s+/g, '');
      const pCat = norm(prod.category);

      if (brandNorm && (pBrand.includes(brandNorm) || brandNorm.includes(pBrand))) {
        score += 48;
        matchedBy.push(`Brand (${prod.brand})`);
      }

      if (labelNorm && (pName.includes(labelNorm) || pShort.includes(labelNorm))) {
        score += 60;
        matchedBy.push('Product name');
      }

      if (packNorm && pPack && (pPack === packNorm || pPack.includes(packNorm) || packNorm.includes(pPack))) {
        score += 22;
        matchedBy.push(`Pack size (${prod.packSize})`);
      }

      let tokenHits = 0;
      for (const tok of queryTokens) {
        if (pName.includes(tok) || pShort.includes(tok)) {
          score += 16;
          tokenHits += 1;
        } else if (prod.aliases.some((a) => norm(a).includes(tok))) {
          score += 14;
          tokenHits += 1;
        } else if (prod.tags.some((t) => norm(t).includes(tok))) {
          score += 8;
          tokenHits += 1;
        } else if (pCat.includes(tok)) {
          score += 5;
        }
      }
      if (tokenHits > 0 && !matchedBy.includes('Product name')) {
        matchedBy.push(`Visual & OCR tokens (${tokenHits})`);
      }

      if (score >= 16) {
        scored.push({ product: prod, score, matchedBy });
      }
    }

    scored.sort((a, b) => b.score - a.score || b.product.popularityScore - a.product.popularityScore);
    const topMatches = scored.slice(0, 4);

    const validatedMatches: VisionMatchedProduct[] = topMatches.map((entry) => {
      const validation = validateProductOperation(
        {
          productId: entry.product.id,
          requestedQuantity: 1,
          source: 'visual-search',
        },
        catalogue
      );

      const normalizedScore = Math.min(0.99, Number((entry.score / 135).toFixed(2)));
      const combinedConf = Math.min(0.99, Number((normalizedScore * 0.65 + det.confidence * 0.35).toFixed(2)));
      const matchConfidence: 'high' | 'medium' | 'low' =
        combinedConf >= 0.78 && entry.score >= 70
          ? 'high'
          : combinedConf >= 0.48
          ? 'medium'
          : 'low';

      return {
        product: entry.product,
        matchScore: combinedConf,
        matchConfidence,
        // Never allow silent cart additions on medium/low confidence or non-VALID items
        requiresConfirmation: matchConfidence !== 'high' || !validation.ok,
        validationStatus: validation.code,
        matchedBy: entry.matchedBy,
      };
    });

    const similarAlternatives =
      validatedMatches.length > 0
        ? getSimilarProducts(validatedMatches[0].product.id, 3)
        : [];

    return {
      label: det.label,
      brand: det.brand,
      packSize: det.packSize,
      categoryGuess: det.categoryGuess,
      ocrText: det.ocrText,
      barcode: cleanBarcode || undefined,
      confidence: Number(Math.max(0, Math.min(1, det.confidence)).toFixed(2)),
      matches: validatedMatches,
      similarAlternatives,
    };
  });
}

export async function identifyGroceryImage(params: {
  imageBase64: string;
  mimeType: string;
  hintQuery?: string;
}): Promise<VisionIdentifyResponse> {
  const t0 = performance.now();
  runtimeMetrics.visionScans += 1;

  const check = validateImagePayload(params.imageBase64, params.mimeType);
  if (!check.ok || !check.normalizedMime) {
    return {
      ok: false,
      imageQuality: 'poor',
      extractedText: [],
      detectedBarcodes: [],
      items: [],
      latencyMs: Number((performance.now() - t0).toFixed(1)),
      error: check.error,
    };
  }

  const strippedBase64 = params.imageBase64
    .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')
    .replace(/\s+/g, '');

  const ai = getVisionAiClient();

  const prompt = `Analyze this grocery/supermarket product photo carefully.
Perform:
1. Image quality assessment (blur, low lighting, glare, partial occlusion).
2. OCR text extraction from packaging labels.
3. Barcode / EAN number detection if clearly visible (do NOT guess digits).
4. Product identification for every visible grocery item (brand, product name/variant, pack size like 500ml / 1kg / 200g, category guess, and honest confidence 0.0–1.0).
If no grocery product is visible or the image is too blurry, set imageQuality to "poor" and return an empty items array with helpful qualityFeedback.${
    params.hintQuery ? `\nShopper hint: "${params.hintQuery.slice(0, 120)}"` : ''
  }`;

  const runVisionCall = async (model: string, timeoutMs: number): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: check.normalizedMime!,
                data: strippedBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          abortSignal: controller.signal,
          ...(model === FALLBACK_VISION_MODEL
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              imageQuality: { type: Type.STRING, description: 'One of: good, fair, poor' },
              qualityFeedback: { type: Type.STRING },
              extractedText: { type: Type.ARRAY, items: { type: Type.STRING } },
              detectedBarcodes: { type: Type.ARRAY, items: { type: Type.STRING } },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    brand: { type: Type.STRING },
                    packSize: { type: Type.STRING },
                    categoryGuess: { type: Type.STRING },
                    ocrText: { type: Type.STRING },
                    barcode: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                  },
                  required: ['label', 'confidence'],
                },
              },
            },
            required: ['imageQuality', 'extractedText', 'detectedBarcodes', 'items'],
          },
        },
      });
      return response.text || '{}';
    } catch (err) {
      if (controller.signal.aborted) {
        throw new Error(`Gemini Vision Recognition (${model}) timed out after ${timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  let rawJsonText: string;
  try {
    rawJsonText = await withTimeoutAndRetry(() => runVisionCall(VISION_MODEL, 16_000), {
      timeoutMs: 17_000,
      maxRetries: 0,
      label: 'Gemini Vision Recognition',
    });
  } catch (primaryErr) {
    const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
    if (/GEMINI_API_KEY|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
      throw primaryErr;
    }
    rawJsonText = await withTimeoutAndRetry(() => runVisionCall(FALLBACK_VISION_MODEL, 18_000), {
      timeoutMs: 19_000,
      maxRetries: 0,
      label: 'Gemini Vision Recognition (Fallback)',
    });
  }

  let parsed: {
    imageQuality?: string;
    qualityFeedback?: string;
    extractedText?: string[];
    detectedBarcodes?: string[];
    items?: RawVisualDetection[];
  };
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    parsed = {
      imageQuality: 'poor',
      qualityFeedback: 'Could not parse visual detection output. Please try again or search manually.',
      extractedText: [],
      detectedBarcodes: [],
      items: [],
    };
  }

  const imageQuality: 'good' | 'fair' | 'poor' =
    parsed.imageQuality === 'good' || parsed.imageQuality === 'fair' ? parsed.imageQuality : 'poor';
  const rawItems = Array.isArray(parsed.items) ? parsed.items.slice(0, 6) : [];
  const matchedItems = matchVisualDetectionsToCatalogue(rawItems);

  const hasCatalogueMatch = matchedItems.some((it) => it.matches.length > 0);
  if (hasCatalogueMatch) {
    runtimeMetrics.visionSuccessfulMatches += 1;
  } else {
    runtimeMetrics.visionUnrecognized += 1;
  }

  const latencyMs = Number((performance.now() - t0).toFixed(1));
  runtimeMetrics.visionLatencySumMs += latencyMs;
  runtimeMetrics.visionLatencyCount += 1;

  const fallbackSearchSuggestion =
    rawItems[0]?.brand || rawItems[0]?.label || (parsed.extractedText || [])[0] || undefined;

  return {
    ok: true,
    imageQuality,
    qualityFeedback: parsed.qualityFeedback,
    extractedText: (parsed.extractedText || []).slice(0, 12),
    detectedBarcodes: (parsed.detectedBarcodes || []).slice(0, 5),
    items: matchedItems,
    latencyMs,
    fallbackSearchSuggestion,
  };
}
