import { VoiceLanguage } from '../types';

export interface HttpMicCaptureHandle {
  stop: () => Promise<{ audioBase64: string; mimeType: string }>;
  cancel: () => void;
}

export interface HttpTtsPlaybackHandle {
  stop: () => void;
}

const PREFERRED_RECORDING_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/mp4',
];

function selectSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  return PREFERRED_RECORDING_MIMES.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Captures a single spoken turn from the microphone over standard browser APIs
 * (`MediaRecorder` + `AnalyserNode`) for stateless HTTP transcription on Vercel.
 */
export async function startHttpMicCapture(
  onLevel?: (level: number) => void
): Promise<HttpMicCaptureHandle> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error('Microphone recording is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const mimeType = selectSupportedRecorderMime();
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];

  let rafId = 0;
  let audioCtx: AudioContext | null = null;
  let cancelled = false;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const samples = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (cancelled) return;
        analyser.getByteTimeDomainData(samples);
        let sumSq = 0;
        for (let i = 0; i < samples.length; i++) {
          const normalized = (samples[i] - 128) / 128;
          sumSq += normalized * normalized;
        }
        const rms = Math.min(1, Math.sqrt(sumSq / samples.length) * 4);
        onLevel?.(rms);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }
  } catch {
    // Metering is optional; recording still proceeds
  }

  const cleanup = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    onLevel?.(0);
    stream.getTracks().forEach((track) => track.stop());
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.start(200);

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        if (recorder.state === 'inactive') {
          cleanup();
          reject(new Error('No audio was recorded.'));
          return;
        }
        recorder.onstop = async () => {
          cleanup();
          if (cancelled) {
            reject(new Error('Recording cancelled.'));
            return;
          }
          try {
            const rawMime = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0].trim();
            const blob = new Blob(chunks, { type: rawMime || 'audio/webm' });
            const buffer = await blob.arrayBuffer();
            if (buffer.byteLength < 100) {
              reject(new Error('Audio clip was too short. Please hold or speak a bit longer.'));
              return;
            }
            resolve({
              audioBase64: arrayBufferToBase64(buffer),
              mimeType: rawMime || 'audio/webm',
            });
          } catch (err) {
            reject(err instanceof Error ? err : new Error('Failed to process recorded audio.'));
          }
        };
        recorder.onerror = () => {
          cleanup();
          reject(new Error('Microphone recording failed.'));
        };
        recorder.stop();
      }),
    cancel: () => {
      cancelled = true;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore stop race
        }
      }
      cleanup();
    },
  };
}

export async function transcribeAudioClip(params: {
  audioBase64: string;
  mimeType: string;
  language: VoiceLanguage;
}): Promise<string> {
  const res = await fetch('/api/voice/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { ok?: boolean; transcript?: string; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Could not transcribe voice input.');
  }
  return String(data.transcript || '').trim();
}

function speakWithBrowserFallback(
  text: string,
  language: VoiceLanguage,
  onStart?: () => void,
  onEnd?: () => void
): HttpTtsPlaybackHandle {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return { stop: () => {} };
  }
  try {
    window.speechSynthesis.cancel();
    const clean = text.replace(/₹/g, 'rupees ').replace(/\*\*/g, '');
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = language;
    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
    return {
      stop: () => {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
        onEnd?.();
      },
    };
  } catch {
    onEnd?.();
    return { stop: () => {} };
  }
}

/**
 * Synthesizes and plays spoken reply audio via `/api/voice/tts` with Web Speech fallback.
 */
export function speakViaHttpTts(params: {
  text: string;
  language: VoiceLanguage;
  voiceName?: string;
  onStart?: () => void;
  onLevel?: (level: number) => void;
  onEnd?: () => void;
}): HttpTtsPlaybackHandle {
  let stopped = false;
  let audioEl: HTMLAudioElement | null = null;
  let fallbackHandle: HttpTtsPlaybackHandle | null = null;
  let meterTimer = 0;

  const finish = () => {
    if (meterTimer) {
      window.clearInterval(meterTimer);
      meterTimer = 0;
    }
    params.onLevel?.(0);
    params.onEnd?.();
  };

  void (async () => {
    try {
      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: params.text,
          language: params.language,
          voiceName: params.voiceName,
        }),
      });
      if (!res.ok || stopped) {
        throw new Error('TTS HTTP error');
      }
      const data = (await res.json()) as { ok?: boolean; audioBase64?: string; mimeType?: string };
      if (!data.ok || !data.audioBase64 || stopped) {
        throw new Error('Empty TTS payload');
      }

      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      audioEl = audio;
      audio.onplay = () => {
        params.onStart?.();
        meterTimer = window.setInterval(() => {
          if (!stopped && !audio.paused) {
            params.onLevel?.(0.35 + Math.random() * 0.4);
          }
        }, 120);
      };
      audio.onended = () => {
        if (!stopped) finish();
      };
      audio.onerror = () => {
        if (!stopped) finish();
      };
      await audio.play();
    } catch {
      if (stopped) return;
      fallbackHandle = speakWithBrowserFallback(
        params.text,
        params.language,
        params.onStart,
        finish
      );
    }
  })();

  return {
    stop: () => {
      stopped = true;
      if (meterTimer) {
        window.clearInterval(meterTimer);
        meterTimer = 0;
      }
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.currentTime = 0;
        } catch {
          // Ignore
        }
        audioEl = null;
      }
      fallbackHandle?.stop();
      params.onLevel?.(0);
      params.onEnd?.();
    },
  };
}
