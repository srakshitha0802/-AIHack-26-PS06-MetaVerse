import {
  AppRoute,
  CartItem,
  CartSummary,
  Order,
  ProductAnalysisResult,
  VoiceLanguage,
  VoiceToolTrace,
} from '../types';
import type { RegularBrandSummary } from '../context/StoreContext';

export type LiveConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface LiveVoiceCallbacks {
  onStatusChange?: (status: LiveConnectionStatus) => void;
  onSpeakingChange?: (speaking: boolean) => void;
  onInputLevel?: (level: number) => void;
  onOutputLevel?: (level: number) => void;
  onInputTranscript?: (text: string, finished: boolean) => void;
  onOutputTranscript?: (text: string, finished: boolean) => void;
  onTurnComplete?: () => void;
  onInterrupted?: () => void;
  onAnalysis?: (analysis: ProductAnalysisResult) => void;
  onCartUpdate?: (payload: {
    actionLabel: string;
    cart: CartItem[];
    cartSummary: CartSummary;
    orders?: Order[];
    orderPlacedId?: string;
    regularBrands?: RegularBrandSummary[];
  }) => void;
  onToolTraces?: (
    toolsUsed: VoiceToolTrace[],
    suggestedActions: Array<{ label: string; command: string }>
  ) => void;
  onNavigate?: (route: AppRoute) => void;
  onWarning?: (warning: string) => void;
  onConnectionUnavailable?: () => void;
  onError?: (error: string) => void;
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === 16000) return input;
  const ratio = inputSampleRate / 16000;
  const outputLength = Math.floor(input.length / ratio);
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    output[i] = count > 0 ? sum / count : input[start] || 0;
  }
  return output;
}

function float32ToPcm16Base64(samples: Float32Array): string {
  const buf = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 3.8);
}

/**
 * Real-time Gemini Live voice client:
 * - Captures microphone audio at 16kHz 16-bit LE PCM
 * - Streams bidirectionally over WebSocket to /ws/voice-live
 * - Plays back 24kHz PCM chunks gaplessly with nextStartTime scheduling
 * - Supports instant barge-in interruption, mic mute, speaker mute, and text turns
 */
export class GeminiLiveVoiceClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private silentGainNode: GainNode | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private micMuted = false;
  private speakerMuted = false;
  private isSpeaking = false;
  private disposed = false;
  private receivedExplicitError = false;
  private receivedReady = false;
  private pendingTexts: string[] = [];
  private callbacks: LiveVoiceCallbacks;

  constructor(callbacks: LiveVoiceCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(params: {
    userId: string;
    language: VoiceLanguage;
    voiceName?: string;
    activeProductId?: string;
    initialText?: string;
  }): Promise<void> {
    this.disconnect();
    this.disposed = false;
    this.receivedExplicitError = false;
    this.receivedReady = false;
    this.pendingTexts = params.initialText ? [params.initialText] : [];
    this.callbacks.onStatusChange?.('connecting');

    // 1. Unlock AudioContexts synchronously inside the user gesture handler
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    try {
      this.outputCtx = new AudioCtx({ sampleRate: 24000 });
    } catch {
      this.outputCtx = new AudioCtx();
    }
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume().catch(() => {});
    }

    // 2. Request microphone permission with echo cancellation for clean barge-in.
    // If mic is unavailable or denied, still connect in speaker-only live mode so
    // the user can type or tap prompts and hear real-time Gemini Live voice replies.
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        try {
          this.inputCtx = new AudioCtx({ sampleRate: 16000 });
        } catch {
          this.inputCtx = new AudioCtx();
        }
        if (this.inputCtx.state === 'suspended') {
          await this.inputCtx.resume().catch(() => {});
        }
        this.mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        this.micMuted = false;
      } catch (err) {
        this.micMuted = true;
        if (this.inputCtx) {
          void this.inputCtx.close().catch(() => {});
          this.inputCtx = null;
        }
        const name = err instanceof DOMException ? err.name : '';
        const msg =
          name === 'NotAllowedError' || name === 'PermissionDeniedError'
            ? 'Microphone permission denied — Live Voice audio is on; type or tap a prompt below to hear Gemini reply.'
            : 'No microphone detected — Live Voice audio is on; type or tap a prompt below to hear Gemini reply.';
        this.callbacks.onWarning?.(msg);
      }
    } else {
      this.micMuted = true;
      this.callbacks.onWarning?.(
        'Microphone is unavailable in this browser — Live Voice audio is on; type or tap a prompt below.'
      );
    }

    if (this.disposed) {
      this.cleanupAudio();
      return;
    }

    // 3. Connect WebSocket to backend Gemini Live bridge
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({
      userId: params.userId,
      language: params.language,
      voiceName: params.voiceName || 'Zephyr',
    });
    if (params.activeProductId) {
      qs.set('activeProductId', params.activeProductId);
    }

    const wsUrl = `${protocol}//${window.location.host}/ws/voice-live?${qs.toString()}`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.disposed) {
        ws.close();
      }
    };

    ws.onmessage = (event) => {
      if (this.disposed) return;
      try {
        const msg = JSON.parse(String(event.data));
        switch (msg.type) {
          case 'ready':
            this.receivedReady = true;
            this.startMicPipeline();
            this.callbacks.onStatusChange?.('connected');
            while (this.pendingTexts.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
              const queued = this.pendingTexts.shift()!;
              this.ws.send(JSON.stringify({ type: 'text', text: queued }));
            }
            break;

          case 'audio':
            if (typeof msg.data === 'string' && !this.speakerMuted) {
              this.enqueueAudioChunk(msg.data);
            }
            break;

          case 'interrupted':
            this.flushPlayback();
            this.callbacks.onInterrupted?.();
            break;

          case 'input_transcript':
            if (typeof msg.text === 'string') {
              this.callbacks.onInputTranscript?.(msg.text, Boolean(msg.finished));
            }
            break;

          case 'output_transcript':
            if (typeof msg.text === 'string') {
              this.callbacks.onOutputTranscript?.(msg.text, Boolean(msg.finished));
            }
            break;

          case 'turn_complete':
            this.callbacks.onTurnComplete?.();
            break;

          case 'analysis':
            if (msg.analysis) {
              this.callbacks.onAnalysis?.(msg.analysis as ProductAnalysisResult);
            }
            break;

          case 'cart_update':
            this.callbacks.onCartUpdate?.({
              actionLabel: String(msg.actionLabel || 'Cart updated'),
              cart: msg.cart || [],
              cartSummary: msg.cartSummary,
              orders: msg.orders,
              orderPlacedId: msg.orderPlacedId,
              regularBrands: msg.regularBrands,
            });
            break;

          case 'tool_traces':
            this.callbacks.onToolTraces?.(msg.toolsUsed || [], msg.suggestedActions || []);
            break;

          case 'navigate':
            if (msg.route) {
              this.callbacks.onNavigate?.(msg.route as AppRoute);
            }
            break;

          case 'error':
            this.receivedExplicitError = true;
            this.cleanupAudio();
            this.callbacks.onError?.(String(msg.error || 'Voice connection error.'));
            this.callbacks.onStatusChange?.('error');
            break;

          case 'closed':
            if (!this.disposed) {
              this.disconnect();
            }
            break;
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      if (!this.disposed && !this.receivedExplicitError) {
        if (!this.receivedReady && this.callbacks.onConnectionUnavailable) {
          this.receivedExplicitError = true;
          this.cleanupAudio();
          this.callbacks.onStatusChange?.('disconnected');
          this.callbacks.onConnectionUnavailable();
          return;
        }
        this.callbacks.onError?.(
          'Could not connect to Live Voice server. Please check your connection and try again.'
        );
        this.callbacks.onStatusChange?.('error');
      }
    };

    ws.onclose = () => {
      if (!this.disposed) {
        this.cleanupAudio();
        if (!this.receivedReady && !this.receivedExplicitError && this.callbacks.onConnectionUnavailable) {
          this.receivedExplicitError = true;
          this.callbacks.onStatusChange?.('disconnected');
          this.callbacks.onConnectionUnavailable();
          return;
        }
        if (!this.receivedExplicitError) {
          this.callbacks.onStatusChange?.('disconnected');
        }
        this.callbacks.onSpeakingChange?.(false);
        this.callbacks.onInputLevel?.(0);
        this.callbacks.onOutputLevel?.(0);
      }
    };
  }

  private startMicPipeline() {
    if (!this.inputCtx || !this.mediaStream) return;

    const source = this.inputCtx.createMediaStreamSource(this.mediaStream);
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);

    this.sourceNode = source;
    this.processorNode = processor;
    this.silentGainNode = silentGain;

    const nativeRate = this.inputCtx.sampleRate;

    processor.onaudioprocess = (event) => {
      if (this.disposed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (this.micMuted) {
        this.callbacks.onInputLevel?.(0);
        return;
      }

      const raw = event.inputBuffer.getChannelData(0);
      const level = computeRms(raw);
      this.callbacks.onInputLevel?.(level);

      const resampled = downsampleTo16k(raw, nativeRate);
      const base64 = float32ToPcm16Base64(resampled);
      this.ws.send(JSON.stringify({ type: 'audio', audio: base64 }));
    };
  }

  private enqueueAudioChunk(base64Pcm: string) {
    if (!this.outputCtx) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }

    const samples = pcm16Base64ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const level = computeRms(samples);
    this.callbacks.onOutputLevel?.(level);

    // Output from Gemini Live is 24kHz mono 16-bit PCM
    const buffer = this.outputCtx.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    if (!this.isSpeaking) {
      this.isSpeaking = true;
      this.callbacks.onSpeakingChange?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.isSpeaking = false;
        this.callbacks.onSpeakingChange?.(false);
        this.callbacks.onOutputLevel?.(0);
      }
    };
  }

  flushPlayback() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.callbacks.onSpeakingChange?.(false);
      this.callbacks.onOutputLevel?.(0);
    }
  }

  sendText(text: string): boolean {
    if (!this.ws) return false;
    if (this.ws.readyState === WebSocket.CONNECTING) {
      this.pendingTexts.push(text);
      return true;
    }
    if (this.ws.readyState !== WebSocket.OPEN) return false;
    this.flushPlayback();
    this.ws.send(JSON.stringify({ type: 'text', text }));
    return true;
  }

  setLanguage(language: VoiceLanguage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'set_language', language }));
    }
  }

  syncContext() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'sync_context' }));
    }
  }

  setMicMuted(muted: boolean) {
    this.micMuted = muted;
    if (muted) {
      this.callbacks.onInputLevel?.(0);
    }
  }

  setSpeakerMuted(muted: boolean) {
    this.speakerMuted = muted;
    if (muted) {
      this.flushPlayback();
    }
  }

  isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  private cleanupAudio() {
    this.flushPlayback();
    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // Ignore
      }
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }
    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // Ignore
      }
      this.silentGainNode = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
  }

  disconnect() {
    this.disposed = true;
    this.cleanupAudio();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.callbacks.onStatusChange?.('disconnected');
    this.callbacks.onSpeakingChange?.(false);
    this.callbacks.onInputLevel?.(0);
    this.callbacks.onOutputLevel?.(0);
  }
}
