import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Camera,
  CheckCircle2,
  Eye,
  ImagePlus,
  Loader2,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { VisionIdentifyResponse, VisionMatchedProduct } from '../types';
import { useStore } from '../context/StoreContext';
import { ProductVisual } from './ProductVisual';

interface VisualSearchModalProps {
  onOpenProduct: (productId: string) => void;
  onManualSearch: (query: string) => void;
}

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_BYTES = 6 * 1024 * 1024;
const MAX_VISION_DIMENSION = 1280;
const OPTIMIZE_THRESHOLD_BYTES = 350 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

async function optimizeImageForVision(
  file: File
): Promise<{ previewUrl: string; base64: string; mimeType: string }> {
  const originalDataUrl = await readFileAsDataUrl(file);
  const commaIdx = originalDataUrl.indexOf(',');
  const originalBase64 = commaIdx >= 0 ? originalDataUrl.slice(commaIdx + 1) : originalDataUrl;

  if (file.size <= OPTIMIZE_THRESHOLD_BYTES) {
    return { previewUrl: originalDataUrl, base64: originalBase64, mimeType: file.type };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxSide = Math.max(img.width, img.height);
      const scale = maxSide > MAX_VISION_DIMENSION ? MAX_VISION_DIMENSION / maxSide : 1;
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ previewUrl: originalDataUrl, base64: originalBase64, mimeType: file.type });
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const compressedUrl = canvas.toDataURL('image/jpeg', 0.85);
      const compressedComma = compressedUrl.indexOf(',');
      resolve({
        previewUrl: compressedUrl,
        base64: compressedComma >= 0 ? compressedUrl.slice(compressedComma + 1) : compressedUrl,
        mimeType: 'image/jpeg',
      });
    };
    img.onerror = () => {
      resolve({ previewUrl: originalDataUrl, base64: originalBase64, mimeType: file.type });
    };
    img.src = originalDataUrl;
  });
}

export const VisualSearchModal: React.FC<VisualSearchModalProps> = ({
  onOpenProduct,
  onManualSearch,
}) => {
  const { visualSearchOpen, setVisualSearchOpen, addToCart, showToast } = useStore();

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('');
  const [hintQuery, setHintQuery] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VisionIdentifyResponse | null>(null);
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});
  const [cameraActive, setCameraActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    if (!visualSearchOpen) {
      stopCamera();
    }
    return () => stopCamera();
  }, [visualSearchOpen]);

  if (!visualSearchOpen) return null;

  const resetAll = () => {
    stopCamera();
    setPreviewUrl(null);
    setImageBase64('');
    setMimeType('');
    setResult(null);
    setError(null);
    setConfirmedIds({});
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    setConfirmedIds({});

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Unsupported format. Please select a JPEG, PNG, or WEBP product image.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('Image is larger than 6 MB. Please upload a smaller photo.');
      return;
    }

    try {
      const optimized = await optimizeImageForVision(file);
      setPreviewUrl(optimized.previewUrl);
      setImageBase64(optimized.base64);
      setMimeType(optimized.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the selected image.');
    }
  };

  const startCamera = async () => {
    setError(null);
    setResult(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Camera capture is unavailable in this browser. Upload a product photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setError('Camera access was blocked or unavailable. You can upload an image file below.');
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const comma = dataUrl.indexOf(',');
    setPreviewUrl(dataUrl);
    setImageBase64(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
    setMimeType('image/jpeg');
    stopCamera();
  };

  const runIdentify = async () => {
    if (!imageBase64 || !mimeType) {
      setError('Please upload or capture a product photo first.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    setResult(null);
    setConfirmedIds({});

    try {
      const res = await fetch('/api/vision/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          hintQuery: hintQuery.trim() || undefined,
        }),
      });
      const rawText = await res.text();
      let data: VisionIdentifyResponse | null = null;
      try {
        data = JSON.parse(rawText) as VisionIdentifyResponse;
      } catch {
        throw new Error(
          res.status === 413
            ? 'Image payload was too large for the server. Please upload a smaller or cropped photo.'
            : 'Visual recognition timed out or returned an unexpected response. Please try again or search manually.'
        );
      }
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Visual recognition could not identify this image.');
      }
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Optical product recognition is unavailable right now. Use manual search below.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAddMatch = (match: VisionMatchedProduct) => {
    if (match.requiresConfirmation && !confirmedIds[match.product.id]) {
      setConfirmedIds((prev) => ({ ...prev, [match.product.id]: true }));
      showToast(`Tap "Confirm & Add" to add ${match.product.shortName} (medium/low visual confidence)`);
      return;
    }
    addToCart(match.product.id, 1, 'visual-search');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-label="Optical Product Recognition Search"
    >
      <div className="bg-white border border-border-subtle rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-fresh-green text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <Camera className="w-4.5 h-4.5 text-warm-yellow" />
            </div>
            <div>
              <h2 className="font-heading font-bold text-base leading-tight">
                Visual Grocery Scanner (AI Vision)
              </h2>
              <p className="text-[11px] text-white/85">
                Upload or scan any grocery pack · OCR, brand, pack size & barcode matching
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopCamera();
              setVisualSearchOpen(false);
            }}
            aria-label="Close visual search"
            className="p-2 rounded-xl hover:bg-white/15 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Capture / Upload Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border-2 border-dashed border-fresh-green/40 bg-soft-mint/50 hover:bg-soft-mint text-fresh-green font-bold text-xs transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload Product Photo (JPEG/PNG/WEBP)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />

            <button
              type="button"
              onClick={() => (cameraActive ? stopCamera() : void startCamera())}
              className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border border-border-subtle bg-bg-light hover:border-fresh-green text-text-primary font-bold text-xs transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4 text-fresh-green" />
              {cameraActive ? 'Stop Camera' : 'Open Live Camera'}
            </button>
          </div>

          {/* Live Camera Feed */}
          {cameraActive && (
            <div className="rounded-2xl overflow-hidden bg-black relative">
              <video ref={videoRef} playsInline muted className="w-full max-h-64 object-cover" />
              <div className="absolute bottom-3 inset-x-0 flex justify-center">
                <button
                  type="button"
                  onClick={captureFromCamera}
                  className="px-5 py-2 rounded-full bg-fresh-green text-white text-xs font-bold shadow-lg cursor-pointer"
                >
                  Capture Snapshot
                </button>
              </div>
            </div>
          )}

          {/* Image Preview & Identify Button */}
          {previewUrl && !cameraActive && (
            <div className="bg-bg-light border border-border-subtle rounded-2xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-4 items-center">
                <img
                  src={previewUrl}
                  alt="Selected grocery item preview"
                  className="w-36 h-36 object-cover rounded-xl border border-border-subtle bg-white shrink-0"
                />
                <div className="flex-1 w-full space-y-2.5">
                  <label className="block text-[11px] font-bold text-text-muted">
                    Optional hint (e.g. brand or weight if label is angled)
                  </label>
                  <input
                    type="text"
                    value={hintQuery}
                    onChange={(e) => setHintQuery(e.target.value)}
                    placeholder="e.g. Amul 500ml, Daawat rice, Maggi..."
                    className="w-full px-3 py-2 rounded-xl bg-white border border-border-subtle text-xs focus:outline-none focus:border-fresh-green"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void runIdentify()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fresh-green hover:bg-fresh-green-dark disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {analyzing ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Identifying & Validating...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          Identify Products
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={resetAll}
                      className="px-3 py-2 rounded-xl bg-white border border-border-subtle text-xs font-semibold text-text-muted hover:text-text-primary cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Error Banner + Manual Fallback */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVisualSearchOpen(false);
                  onManualSearch(hintQuery.trim());
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 font-bold text-[11px] cursor-pointer"
              >
                <Search className="w-3 h-3" />
                Switch to Manual Catalogue Search
              </button>
            </div>
          )}

          {/* Visual Recognition Results */}
          {result && (
            <div className="space-y-4">
              {/* Quality & OCR Telemetry Strip */}
              <div className="p-3.5 rounded-2xl bg-bg-light border border-border-subtle space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-text-primary">
                    <Eye className="w-3.5 h-3.5 text-fresh-green" />
                    Image Quality:{' '}
                    <span
                      className={
                        result.imageQuality === 'good'
                          ? 'text-fresh-green'
                          : result.imageQuality === 'fair'
                          ? 'text-amber-600'
                          : 'text-red-600'
                      }
                    >
                      {result.imageQuality.toUpperCase()}
                    </span>
                  </span>
                  <span className="text-[11px] text-text-muted font-mono">
                    {result.latencyMs} ms · Validated against catalogue
                  </span>
                </div>
                {result.qualityFeedback && (
                  <p className="text-[11px] text-text-muted">{result.qualityFeedback}</p>
                )}
                {result.detectedBarcodes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Barcode className="w-3.5 h-3.5 text-fresh-green" />
                    {result.detectedBarcodes.map((bc) => (
                      <span
                        key={bc}
                        className="px-2 py-0.5 rounded bg-white border border-border-subtle font-mono text-[10px] font-bold"
                      >
                        {bc}
                      </span>
                    ))}
                  </div>
                )}
                {result.extractedText.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {result.extractedText.slice(0, 8).map((txt, idx) => (
                      <span
                        key={`${txt}-${idx}`}
                        className="px-2 py-0.5 rounded bg-white border border-border-subtle text-[10px] text-text-muted"
                      >
                        OCR: {txt}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Matched Items */}
              {result.items.length === 0 ? (
                <div className="p-6 rounded-2xl bg-bg-light border border-border-subtle text-center space-y-3">
                  <ImagePlus className="w-8 h-8 text-text-muted mx-auto" />
                  <p className="text-xs font-bold text-text-primary">
                    No recognizable grocery packaging matched our catalogue.
                  </p>
                  <p className="text-[11px] text-text-muted">
                    Try capturing a clearer photo with good lighting or search manually.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setVisualSearchOpen(false);
                      onManualSearch(result.fallbackSearchSuggestion || hintQuery || '');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fresh-green text-white text-xs font-bold cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Search Manually{result.fallbackSearchSuggestion ? ` for “${result.fallbackSearchSuggestion}”` : ''}
                  </button>
                </div>
              ) : (
                result.items.map((det, idx) => (
                  <div
                    key={`${det.label}-${idx}`}
                    className="border border-border-subtle rounded-2xl p-4 space-y-3 bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-text-primary">
                          Detected: {det.brand ? `${det.brand} ` : ''}
                          {det.label}
                          {det.packSize ? ` (${det.packSize})` : ''}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          Visual confidence: {Math.round(det.confidence * 100)}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setVisualSearchOpen(false);
                          onManualSearch(det.brand || det.label);
                        }}
                        className="text-[11px] font-bold text-fresh-green hover:underline cursor-pointer"
                      >
                        Manual search →
                      </button>
                    </div>

                    {det.matches.length > 0 ? (
                      <div className="space-y-2.5">
                        {det.matches.map((m) => {
                          const awaitingConfirm =
                            m.requiresConfirmation && confirmedIds[m.product.id];
                          const isValid = m.validationStatus === 'VALID';
                          return (
                            <div
                              key={m.product.id}
                              className="p-3 rounded-xl bg-bg-light border border-border-subtle flex flex-col sm:flex-row sm:items-center gap-3"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setVisualSearchOpen(false);
                                  onOpenProduct(m.product.id);
                                }}
                                className="w-14 h-14 rounded-xl overflow-hidden bg-white border border-border-subtle shrink-0 cursor-pointer"
                              >
                                <ProductVisual product={m.product} />
                              </button>
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVisualSearchOpen(false);
                                      onOpenProduct(m.product.id);
                                    }}
                                    className="font-heading font-bold text-xs text-text-primary hover:text-fresh-green truncate cursor-pointer"
                                  >
                                    {m.product.name}
                                  </button>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      m.matchConfidence === 'high'
                                        ? 'bg-soft-mint text-fresh-green'
                                        : 'bg-amber-50 text-amber-700'
                                    }`}
                                  >
                                    {Math.round(m.matchScore * 100)}% match
                                  </span>
                                </div>
                                <p className="text-[11px] text-text-muted mt-0.5">
                                  {m.product.brand} · {m.product.packSize} ·{' '}
                                  <strong className="text-text-primary">₹{m.product.price}</strong>
                                </p>
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {m.matchedBy.map((tag) => (
                                    <span
                                      key={tag}
                                      className="px-1.5 py-0.5 rounded bg-white border border-border-subtle text-[10px] text-text-muted"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={!isValid}
                                onClick={() => handleAddMatch(m)}
                                className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                                  !isValid
                                    ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                                    : awaitingConfirm
                                    ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                    : 'bg-fresh-green hover:bg-fresh-green-dark text-white'
                                }`}
                              >
                                {isValid ? (
                                  awaitingConfirm ? (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Confirm & Add
                                    </>
                                  ) : (
                                    <>
                                      <ShoppingCart className="w-3.5 h-3.5" />
                                      {m.requiresConfirmation ? 'Verify & Add' : 'Add'}
                                    </>
                                  )
                                ) : (
                                  'Unavailable'
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-text-muted">
                        No exact catalogue SKU matched. Try manual search to browse similar items.
                      </p>
                    )}

                    {/* Similar Alternatives */}
                    {det.similarAlternatives.length > 0 && (
                      <div className="pt-2 border-t border-border-subtle">
                        <p className="text-[11px] font-bold text-text-muted mb-1.5">
                          Similar Products in FreshCart
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {det.similarAlternatives.map((alt) => (
                            <button
                              key={alt.id}
                              type="button"
                              onClick={() => {
                                setVisualSearchOpen(false);
                                onOpenProduct(alt.id);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-soft-mint/60 hover:bg-soft-mint text-[11px] font-semibold text-fresh-green-dark cursor-pointer"
                            >
                              {alt.shortName} · ₹{alt.price}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* Safety & Privacy Note */}
          <div className="flex items-start gap-2 p-3 rounded-xl bg-soft-mint/45 border border-fresh-green/15 text-[11px] text-fresh-green-dark">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-fresh-green" />
            <span>
              All visual matches are strictly verified through our Product Validation Engine for
              authoritative ₹ pricing, active status, and real-time stock. Uncertain detections
              always require your explicit confirmation before adding to cart.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
