import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Globe,
  Mic,
  MicOff,
  Minus,
  PhoneOff,
  Plus,
  RotateCcw,
  Send,
  ShoppingBag,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  AppRoute,
  ProductAnalysisOption,
  ProductAnalysisResult,
  VoiceLanguage,
  VoiceToolTrace,
} from '../types';
import { GeminiLiveVoiceClient, LiveConnectionStatus } from '../lib/liveAudioClient';
import {
  HttpMicCaptureHandle,
  HttpTtsPlaybackHandle,
  speakViaHttpTts,
  startHttpMicCapture,
  transcribeAudioClip,
} from '../lib/httpVoiceClient';
import { OrbVisualState, VoiceOrb } from '../components/VoiceOrb';
import { ProductAnalysisCard } from '../components/ProductAnalysisCard';
import { ProductVisual } from '../components/ProductVisual';

interface VoiceStudioPageProps {
  activeProductId?: string;
  onNavigate: (route: AppRoute) => void;
  onOpenProduct: (productId: string) => void;
}

const LANGUAGE_OPTIONS: Array<{ code: VoiceLanguage; label: string; native: string }> = [
  { code: 'en-IN', label: 'English', native: 'EN' },
  { code: 'hi-IN', label: 'Hindi', native: 'हिन्दी' },
  { code: 'te-IN', label: 'Telugu', native: 'తెలుగు' },
  { code: 'ta-IN', label: 'Tamil', native: 'தமிழ்' },
  { code: 'kn-IN', label: 'Kannada', native: 'ಕನ್ನಡ' },
];

const VOICE_PRESETS = ['Zephyr', 'Kore', 'Aoede', 'Puck'] as const;

const STARTER_PROMPTS: Record<VoiceLanguage, string[]> = {
  'en-IN': [
    'I want 2 kgs of tomatoes',
    'Ingredients for tomato curry',
    'What did I buy together last time?',
    'How much is 1 kg onions?',
    'What is in my cart right now?',
  ],
  'hi-IN': [
    'मुझे 2 किलो टमाटर चाहिए, कीमत बताओ',
    '1 किलो प्याज कितने का है?',
    '2 लीटर दूध की कीमत बताओ',
    'मेरे कार्ट का कुल कितना है?',
  ],
  'te-IN': [
    '2 కిలోల టమాటాలు కావాలి, ధర ఎంత?',
    '1 కిలో ఉల్లిపాయలు ధర చెప్పండి',
    '2 లీటర్ల పాలు ఎంత?',
    'నా కార్ట్ మొత్తం ఎంత?',
  ],
  'ta-IN': [
    '2 கிலோ தக்காளி வேண்டும், விலை என்ன?',
    '1 கிலோ வெங்காயம் விலை என்ன?',
    'என் கார்ட் மொத்தம் எவ்வளவு?',
  ],
  'kn-IN': [
    '2 ಕೆಜಿ ಟೊಮೆಟೊ ಬೇಕು, ಬೆಲೆ ಎಷ್ಟು?',
    '1 ಕೆಜಿ ಈರುಳ್ಳಿ ಬೆಲೆ ಎಷ್ಟು?',
    'ನನ್ನ ಕಾರ್ಟ್ ಒಟ್ಟು ಎಷ್ಟು?',
  ],
};

export const VoiceStudioPage: React.FC<VoiceStudioPageProps> = ({
  activeProductId,
  onNavigate,
  onOpenProduct,
}) => {
  const {
    effectiveUserId,
    customerName,
    customerLocation,
    voiceLanguage,
    setVoiceLanguage,
    voiceState,
    setVoiceState,
    voiceError,
    setVoiceError,
    voiceMessages,
    appendVoiceMessage,
    applyLiveCartSync,
    sendVoiceCommand,
    clearVoiceHistory,
    cart,
    cartSummary,
    basketSuggestions,
    addToCart,
    addMultipleToCart,
    updateQuantity,
    removeFromCart,
    undoLastCartAction,
    lastCartUndo,
    placeOrder,
  } = useStore();

  const [liveStatus, setLiveStatus] = useState<LiveConnectionStatus>('disconnected');
  const [liveSpeaking, setLiveSpeaking] = useState(false);
  const [awaitingLiveReply, setAwaitingLiveReply] = useState(false);
  const [httpRecording, setHttpRecording] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState<(typeof VOICE_PRESETS)[number]>('Zephyr');
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [liveUserCaption, setLiveUserCaption] = useState('');
  const [liveAiCaption, setLiveAiCaption] = useState('');
  const [activeAnalysis, setActiveAnalysis] = useState<ProductAnalysisResult | null>(null);
  const [inputText, setInputText] = useState('');
  const [recentAddedId, setRecentAddedId] = useState<string | null>(null);

  const liveClientRef = useRef<GeminiLiveVoiceClient | null>(null);
  const httpMicRef = useRef<HttpMicCaptureHandle | null>(null);
  const activeTtsStopRef = useRef<HttpTtsPlaybackHandle | null>(null);
  const userTranscriptBufRef = useRef('');
  const aiTranscriptBufRef = useRef('');
  const pendingAnalysisRef = useRef<ProductAnalysisResult | null>(null);
  const pendingToolsRef = useRef<VoiceToolTrace[]>([]);
  const pendingSuggestedRef = useRef<Array<{ label: string; command: string }>>([]);
  const pendingCartMutatedRef = useRef(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const voiceLangRef = useRef<VoiceLanguage>(voiceLanguage);
  const speakerMutedRef = useRef(speakerMuted);

  useEffect(() => {
    voiceLangRef.current = voiceLanguage;
    liveClientRef.current?.setLanguage(voiceLanguage);
  }, [voiceLanguage]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
    liveClientRef.current?.setSpeakerMuted(speakerMuted);
    if (speakerMuted) {
      activeTtsStopRef.current?.stop();
      activeTtsStopRef.current = null;
    }
  }, [speakerMuted]);

  useEffect(() => {
    liveClientRef.current?.setMicMuted(micMuted);
  }, [micMuted]);

  // Keep active Gemini Live session synchronized after manual cart edits settle on backend
  useEffect(() => {
    if (liveStatus !== 'connected') return;
    const t = window.setTimeout(() => {
      if (liveClientRef.current?.isConnected()) {
        liveClientRef.current.syncContext();
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [liveStatus, cartSummary.itemCount, cartSummary.total]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [voiceMessages, liveUserCaption, liveAiCaption, activeAnalysis, awaitingLiveReply]);

  useEffect(() => {
    if (!recentAddedId) return;
    const t = window.setTimeout(() => setRecentAddedId(null), 2600);
    return () => window.clearTimeout(t);
  }, [recentAddedId]);

  // Clean up Live audio and HTTP mic/TTS on unmount
  useEffect(() => {
    return () => {
      liveClientRef.current?.disconnect();
      liveClientRef.current = null;
      httpMicRef.current?.cancel();
      httpMicRef.current = null;
      activeTtsStopRef.current?.stop();
      activeTtsStopRef.current = null;
    };
  }, []);

  const cartQuantities = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cart) {
      map[item.productId] = item.quantity;
    }
    return map;
  }, [cart]);

  const flushUserTranscriptToHistory = () => {
    const text = userTranscriptBufRef.current.trim();
    if (!text) return;
    userTranscriptBufRef.current = '';
    setLiveUserCaption('');
    appendVoiceMessage({
      id: `lu_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      role: 'user',
      text,
      timestamp: Date.now(),
      language: voiceLangRef.current,
      isLive: true,
    });
  };

  const flushAiTranscriptToHistory = (force = false) => {
    const text = aiTranscriptBufRef.current.trim();
    const analysis = pendingAnalysisRef.current || undefined;
    const toolsUsed = [...pendingToolsRef.current];
    const suggestedActions = [...pendingSuggestedRef.current];
    const cartMutated = pendingCartMutatedRef.current;

    // Wait for Gemini's spoken transcript before finalizing a post-tool bubble unless ending session
    if (!text && !force) return;
    if (!text && !analysis && toolsUsed.length === 0) return;

    aiTranscriptBufRef.current = '';
    pendingAnalysisRef.current = null;
    pendingToolsRef.current = [];
    pendingSuggestedRef.current = [];
    pendingCartMutatedRef.current = false;
    setLiveAiCaption('');

    appendVoiceMessage({
      id: `la_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      role: 'assistant',
      text: text || (analysis?.message ?? 'Updated your basket.'),
      timestamp: Date.now(),
      language: voiceLangRef.current,
      analysis,
      toolsUsed: toolsUsed.length > 0 ? toolsUsed : undefined,
      suggestedActions: suggestedActions.length > 0 ? suggestedActions : undefined,
      cartMutated,
      backendConfirmed: true,
      isLive: true,
    });
  };

  const speakAssistantReply = (text: string) => {
    activeTtsStopRef.current?.stop();
    activeTtsStopRef.current = null;
    if (speakerMutedRef.current || !text.trim()) return;
    activeTtsStopRef.current = speakViaHttpTts({
      text,
      language: voiceLangRef.current,
      voiceName: selectedVoice,
      onStart: () => setVoiceState('speaking'),
      onLevel: (lvl) => setOutputLevel(lvl),
      onEnd: () => {
        setOutputLevel(0);
        setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
      },
    });
  };

  const runHttpVoiceCommand = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    activeTtsStopRef.current?.stop();
    activeTtsStopRef.current = null;
    const assistantMsg = await sendVoiceCommand(clean, {
      activeProductId,
      onNavigate,
    });
    if (assistantMsg?.analysis) {
      setActiveAnalysis(assistantMsg.analysis);
    }
    if (assistantMsg?.text) {
      speakAssistantReply(assistantMsg.text);
    }
  };

  const cancelHttpVoiceCapture = () => {
    httpMicRef.current?.cancel();
    httpMicRef.current = null;
    setHttpRecording(false);
    setInputLevel(0);
    setVoiceState('idle');
  };

  const finishHttpVoiceCapture = async () => {
    const handle = httpMicRef.current;
    httpMicRef.current = null;
    setHttpRecording(false);
    setInputLevel(0);
    if (!handle) {
      setVoiceState('idle');
      return;
    }

    setVoiceState('processing');
    setVoiceError(null);
    try {
      const clip = await handle.stop();
      const transcript = await transcribeAudioClip({
        ...clip,
        language: voiceLangRef.current,
      });
      if (!transcript) {
        setVoiceState('idle');
        setVoiceError('Could not hear clear speech. Please try speaking again or type your request below.');
        return;
      }
      await runHttpVoiceCommand(transcript);
    } catch (err) {
      setVoiceState('error');
      setVoiceError(
        err instanceof Error
          ? err.message
          : 'Could not transcribe voice input. Please try again or type below.'
      );
    }
  };

  const startHttpVoiceCapture = async () => {
    activeTtsStopRef.current?.stop();
    activeTtsStopRef.current = null;
    setVoiceError(null);
    try {
      const handle = await startHttpMicCapture((lvl) => setInputLevel(lvl));
      httpMicRef.current = handle;
      setHttpRecording(true);
      setVoiceState('listening');
    } catch (err) {
      setHttpRecording(false);
      setInputLevel(0);
      setVoiceState('error');
      setVoiceError(
        err instanceof Error
          ? `${err.message} You can still type or tap a prompt below.`
          : 'Microphone unavailable — type or tap a prompt below.'
      );
    }
  };

  const startLiveSession = async (options?: { initialText?: string }) => {
    setVoiceError(null);
    setMicMuted(false);
    activeTtsStopRef.current?.stop();
    activeTtsStopRef.current = null;

    // Fast pre-flight check so an unconfigured GEMINI_API_KEY or serverless deployment
    // switches cleanly without failing on an unavailable WebSocket endpoint.
    let wsSupported = true;
    try {
      const healthRes = await fetch('/api/health');
      if (healthRes.ok) {
        const health = await healthRes.json();
        if (health && health.geminiConfigured === false) {
          setLiveStatus('error');
          setVoiceState('error');
          setAwaitingLiveReply(false);
          setVoiceError(
            'GEMINI_API_KEY is not configured on the server yet. Please add GEMINI_API_KEY in Vercel Project Environment Variables (or .env locally), then try again.'
          );
          return;
        }
        if (health && health.liveVoiceWsSupported === false) {
          wsSupported = false;
        }
      }
    } catch {
      // Proceed and allow WebSocket fallback if health pre-check could not be reached
    }

    if (!wsSupported) {
      setAwaitingLiveReply(false);
      if (options?.initialText) {
        await runHttpVoiceCommand(options.initialText);
      } else {
        await startHttpVoiceCapture();
      }
      return;
    }

    setAwaitingLiveReply(Boolean(options?.initialText));
    userTranscriptBufRef.current = '';
    aiTranscriptBufRef.current = '';
    setLiveUserCaption('');
    setLiveAiCaption('');

    const client = new GeminiLiveVoiceClient({
      onStatusChange: (status) => {
        setLiveStatus(status);
        if (status === 'connected') {
          setVoiceState('listening');
        } else if (status === 'disconnected') {
          setVoiceState('idle');
          setAwaitingLiveReply(false);
        } else if (status === 'error') {
          setVoiceState('error');
          setAwaitingLiveReply(false);
        }
      },
      onSpeakingChange: (speaking) => {
        setLiveSpeaking(speaking);
        if (speaking) {
          setAwaitingLiveReply(false);
          flushUserTranscriptToHistory();
        }
      },
      onInputLevel: (lvl) => setInputLevel(lvl),
      onOutputLevel: (lvl) => setOutputLevel(lvl),
      onInputTranscript: (chunk, finished) => {
        userTranscriptBufRef.current = (userTranscriptBufRef.current + chunk).replace(/\s+/g, ' ');
        setLiveUserCaption(userTranscriptBufRef.current.trim());
        if (finished) {
          flushUserTranscriptToHistory();
        }
      },
      onOutputTranscript: (chunk) => {
        setAwaitingLiveReply(false);
        if (userTranscriptBufRef.current.trim()) {
          flushUserTranscriptToHistory();
        }
        aiTranscriptBufRef.current = (aiTranscriptBufRef.current + chunk).replace(/\s+/g, ' ');
        setLiveAiCaption(aiTranscriptBufRef.current.trim());
      },
      onInterrupted: () => {
        setAwaitingLiveReply(false);
        flushAiTranscriptToHistory();
      },
      onTurnComplete: () => {
        setAwaitingLiveReply(false);
        flushUserTranscriptToHistory();
        flushAiTranscriptToHistory();
      },
      onAnalysis: (analysis) => {
        setActiveAnalysis(analysis);
        pendingAnalysisRef.current = analysis;
      },
      onCartUpdate: (payload) => {
        pendingCartMutatedRef.current = true;
        if (payload.cart.length > 0) {
          setRecentAddedId(payload.cart[payload.cart.length - 1].productId);
        }
        applyLiveCartSync({
          cart: payload.cart,
          orders: payload.orders,
          orderPlacedId: payload.orderPlacedId,
          regularBrands: payload.regularBrands,
          actionLabel: payload.actionLabel,
        });
      },
      onToolTraces: (toolsUsed, suggestedActions) => {
        pendingToolsRef.current = [...pendingToolsRef.current, ...toolsUsed];
        if (suggestedActions.length > 0) {
          pendingSuggestedRef.current = suggestedActions;
        }
      },
      onNavigate: (route) => {
        if (route !== 'voice') {
          onNavigate(route);
        }
      },
      onWarning: (warning) => {
        setMicMuted(true);
        setVoiceError(warning);
      },
      onConnectionUnavailable: () => {
        liveClientRef.current = null;
        setAwaitingLiveReply(false);
        if (options?.initialText) {
          void runHttpVoiceCommand(options.initialText);
        } else {
          void startHttpVoiceCapture();
        }
      },
      onError: (err) => {
        setAwaitingLiveReply(false);
        setVoiceError(err);
      },
    });

    liveClientRef.current = client;
    client.setSpeakerMuted(speakerMutedRef.current);
    await client.connect({
      userId: effectiveUserId,
      language: voiceLanguage,
      voiceName: selectedVoice,
      activeProductId,
      initialText: options?.initialText,
    });
  };

  const stopLiveSession = () => {
    flushUserTranscriptToHistory();
    flushAiTranscriptToHistory(true);
    liveClientRef.current?.disconnect();
    liveClientRef.current = null;
    setLiveStatus('disconnected');
    setLiveSpeaking(false);
    setAwaitingLiveReply(false);
    setInputLevel(0);
    setOutputLevel(0);
    setVoiceState('idle');
  };

  const handleOrbClick = () => {
    if (liveStatus === 'connected' || liveStatus === 'connecting') {
      stopLiveSession();
    } else if (httpRecording) {
      void finishHttpVoiceCapture();
    } else if (voiceState === 'speaking') {
      activeTtsStopRef.current?.stop();
      activeTtsStopRef.current = null;
      setVoiceState('idle');
    } else {
      void startLiveSession();
    }
  };

  const handleSendText = async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    setInputText('');
    setVoiceError(null);

    if (liveStatus === 'connected' && liveClientRef.current?.sendText(text)) {
      setAwaitingLiveReply(true);
      appendVoiceMessage({
        id: `lu_${Date.now()}`,
        role: 'user',
        text,
        timestamp: Date.now(),
        language: voiceLanguage,
        isLive: true,
      });
      return;
    }

    await runHttpVoiceCommand(text);
  };

  const handleAddAnalyzedOption = (option: ProductAnalysisOption) => {
    const ok = addToCart(option.productId, option.packsNeeded, 'voice-agent');
    if (ok) {
      setRecentAddedId(option.productId);
    }
  };

  const orbState: OrbVisualState =
    liveStatus === 'connecting'
      ? 'connecting'
      : liveStatus === 'connected'
      ? micMuted
        ? 'muted'
        : liveSpeaking
        ? 'speaking'
        : 'listening'
      : httpRecording || voiceState === 'listening'
      ? 'listening'
      : voiceState === 'processing'
      ? 'processing'
      : voiceState === 'speaking'
      ? 'speaking'
      : 'idle';

  const statusHeadline =
    liveStatus === 'connecting'
      ? 'Connecting to Gemini Live Voice...'
      : liveStatus === 'connected'
      ? liveSpeaking
        ? 'Speaking — interrupt anytime by talking'
        : micMuted
        ? 'Microphone muted — tap Unmute to speak'
        : 'Listening live — ask for any grocery item'
      : httpRecording
      ? 'Listening — tap the orb or Send Voice when done'
      : voiceState === 'processing'
      ? 'Analyzing catalogue & prices...'
      : voiceState === 'speaking'
      ? 'Speaking response — tap orb to stop'
      : 'Tap the orb to talk, or type below';

  const freeDeliveryRemaining = Math.max(
    0,
    cartSummary.freeDeliveryThreshold - cartSummary.subtotal
  );

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-5 sm:py-7">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* PRIMARY FOCUS: INTERACTIVE GEMINI LIVE VOICE AGENT STUDIO */}
        <section className="lg:col-span-8 bg-white border border-border-subtle rounded-3xl shadow-sm overflow-hidden flex flex-col">
          {/* Top Controls Bar */}
          <div className="px-5 py-3.5 border-b border-border-subtle bg-bg-light/70 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-heading font-bold text-lg text-text-primary leading-tight">
                FreshCart Live Voice Agent
              </h1>
              <p className="text-xs text-text-muted mt-0.5">
                {customerName.split(' ')[0]} · {customerLocation} · Ask for any item to analyze price & add directly
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Language Segmented Selector */}
              <div
                className="flex items-center gap-0.5 p-1 rounded-xl bg-white border border-border-subtle"
                role="group"
                aria-label="Voice language"
              >
                <Globe className="w-3.5 h-3.5 text-text-muted ml-1.5 mr-1 shrink-0" />
                {LANGUAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setVoiceLanguage(opt.code)}
                    title={opt.label}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      voiceLanguage === opt.code
                        ? 'bg-fresh-green text-white'
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    {opt.native}
                  </button>
                ))}
              </div>

              {/* Voice Persona Selector (when idle) */}
              <select
                aria-label="Assistant voice"
                value={selectedVoice}
                disabled={liveStatus === 'connected' || liveStatus === 'connecting'}
                onChange={(e) => setSelectedVoice(e.target.value as (typeof VOICE_PRESETS)[number])}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-border-subtle text-xs font-medium text-text-primary focus:outline-none focus:border-fresh-green disabled:opacity-50"
              >
                {VOICE_PRESETS.map((v) => (
                  <option key={v} value={v}>
                    Voice: {v}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setActiveAnalysis(null);
                  clearVoiceHistory();
                }}
                title="Reset conversation"
                className="p-2 rounded-xl bg-white border border-border-subtle text-text-muted hover:text-text-primary hover:border-fresh-green transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* GEMINI-STYLE LIVE VOICE ORB STAGE */}
          <div className="px-5 py-6 sm:py-8 bg-gradient-to-b from-soft-mint/45 via-white to-white border-b border-border-subtle flex flex-col items-center text-center">
            <VoiceOrb
              state={orbState}
              inputLevel={inputLevel}
              outputLevel={outputLevel}
              onClick={handleOrbClick}
              disabled={voiceState === 'processing' && liveStatus === 'disconnected'}
            />

            <p className="mt-2 font-heading font-semibold text-base text-text-primary">
              {statusHeadline}
            </p>

            {/* Live Streaming Subtitles */}
            {(liveUserCaption || liveAiCaption) ? (
              <div className="mt-3 max-w-xl w-full px-4 py-2.5 rounded-2xl bg-bg-light border border-border-subtle text-sm text-text-primary leading-relaxed">
                {liveUserCaption && (
                  <p className="text-text-muted">
                    <span className="font-semibold text-text-primary">You: </span>
                    {liveUserCaption}
                  </p>
                )}
                {liveAiCaption && (
                  <p className={liveUserCaption ? 'mt-1.5 text-text-primary' : 'text-text-primary'}>
                    <span className="font-semibold text-fresh-green">FreshCart AI: </span>
                    {liveAiCaption}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-text-muted max-w-md leading-relaxed">
                Try saying: <strong className="text-text-primary">“I want 2 kgs of tomatoes”</strong> — I’ll analyze quality & price (₹90) and add them straight to your cart when you say yes.
              </p>
            )}

            {/* Live Session Controls Row */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {liveStatus === 'connected' || liveStatus === 'connecting' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setMicMuted((m) => !m)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      micMuted
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-white text-text-primary border-border-subtle hover:border-fresh-green'
                    }`}
                  >
                    {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-fresh-green" />}
                    {micMuted ? 'Unmute Mic' : 'Mute Mic'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSpeakerMuted((m) => !m)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      speakerMuted
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-white text-text-primary border-border-subtle hover:border-fresh-green'
                    }`}
                  >
                    {speakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-fresh-green" />}
                    {speakerMuted ? 'Audio Muted' : 'Audio On'}
                  </button>

                  <button
                    type="button"
                    onClick={stopLiveSession}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                    End Live Voice
                  </button>
                </>
              ) : httpRecording ? (
                <>
                  <button
                    type="button"
                    onClick={() => void finishHttpVoiceCapture()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Send Voice
                  </button>

                  <button
                    type="button"
                    onClick={cancelHttpVoiceCapture}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void startLiveSession()}
                    disabled={voiceState === 'processing'}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    Start Live Voice
                  </button>

                  <button
                    type="button"
                    onClick={() => setSpeakerMuted((m) => !m)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-text-primary text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {speakerMuted ? <VolumeX className="w-4 h-4 text-text-muted" /> : <Volume2 className="w-4 h-4 text-fresh-green" />}
                    {speakerMuted ? 'Voice Replies Off' : 'Voice Replies On'}
                  </button>
                </>
              )}
            </div>

            {voiceError && (
              <div className="mt-4 max-w-lg w-full px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2 text-left">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1 leading-snug">{voiceError}</span>
                <button
                  type="button"
                  onClick={() => setVoiceError(null)}
                  className="text-red-500 hover:text-red-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* ACTIVE PRODUCT ANALYSIS SPOTLIGHT (e.g., 2 kgs of tomatoes -> ₹90) */}
          {activeAnalysis && activeAnalysis.found && (
            <div className="px-5 pt-4">
              <ProductAnalysisCard
                analysis={activeAnalysis}
                cartQuantities={cartQuantities}
                onAddOption={handleAddAnalyzedOption}
              />
            </div>
          )}

          {/* CONVERSATION TRANSCRIPT */}
          <div className="px-5 py-4 space-y-3.5 max-h-[340px] overflow-y-auto">
            {voiceMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-fresh-green text-white rounded-br-sm'
                      : 'bg-bg-light border border-border-subtle text-text-primary rounded-bl-sm'
                  }`}
                >
                  <p>{msg.text}</p>

                  {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-border-subtle/70 space-y-1">
                      {msg.toolsUsed.map((tool, idx) => (
                        <div
                          key={`${tool.name}-${idx}`}
                          className="flex items-center gap-1.5 text-[11px] text-text-muted"
                        >
                          <CheckCircle2
                            className={`w-3 h-3 shrink-0 ${
                              tool.ok ? 'text-fresh-green' : 'text-warm-yellow'
                            }`}
                          />
                          <span className="truncate">{tool.summary}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Inline Quick Reply / Confirmation / Undo Actions */}
                {(msg.suggestedActions?.length || msg.cartMutated) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 max-w-[92%]">
                    {msg.suggestedActions?.map((act) => (
                      <button
                        key={act.label}
                        type="button"
                        onClick={() => void handleSendText(act.command)}
                        disabled={voiceState === 'processing' && liveStatus === 'disconnected'}
                        className="px-3 py-1.5 rounded-xl bg-soft-mint text-fresh-green border border-fresh-green/25 text-xs font-semibold hover:bg-fresh-green hover:text-white transition-colors cursor-pointer"
                      >
                        {act.label}
                      </button>
                    ))}
                    {msg.cartMutated && (
                      <button
                        type="button"
                        onClick={() => void handleSendText('Undo my last cart action')}
                        disabled={voiceState === 'processing' && liveStatus === 'disconnected'}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white text-text-muted border border-border-subtle text-xs font-semibold hover:border-fresh-green hover:text-fresh-green transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Undo
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {(awaitingLiveReply || (voiceState === 'processing' && liveStatus === 'disconnected')) && !liveAiCaption && (
              <div className="flex items-start">
                <div className="bg-bg-light border border-border-subtle rounded-2xl rounded-bl-sm px-4 py-2.5 text-xs text-text-muted">
                  Analyzing catalogue & preparing voice response...
                </div>
              </div>
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Starter Prompts + Type Input Bar */}
          <div className="px-5 py-3.5 bg-bg-light/70 border-t border-border-subtle space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {STARTER_PROMPTS[voiceLanguage].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void handleSendText(prompt)}
                  disabled={voiceState === 'processing' && liveStatus === 'disconnected'}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-white border border-border-subtle hover:border-fresh-green hover:text-fresh-green text-xs font-medium text-text-primary transition-colors cursor-pointer"
                >
                  “{prompt}”
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendText(inputText);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={voiceState === 'processing' && liveStatus === 'disconnected'}
                placeholder={
                  liveStatus === 'connected'
                    ? 'Speak naturally above, or type a message into this live session...'
                    : 'Ask for any item (e.g. "I want 2 kgs of tomatoes") or say "Yes, add it"...'
                }
                className="flex-1 bg-white border border-border-subtle rounded-xl px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-fresh-green"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || (voiceState === 'processing' && liveStatus === 'disconnected')}
                aria-label="Send message"
                className="px-4 py-2.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </section>

        {/* RIGHT PANEL: LIVE SYNCED BASKET (UPDATES IN REAL TIME AS VOICE ADDS ITEMS) */}
        <aside className="lg:col-span-4 bg-white border border-border-subtle rounded-3xl shadow-sm overflow-hidden lg:sticky lg:top-20">
          <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-soft-mint text-fresh-green flex items-center justify-center">
                <ShoppingBag className="w-4.5 h-4.5" />
              </div>
              <div>
                <h2 className="font-heading font-bold text-base text-text-primary leading-tight">
                  Live Basket
                </h2>
                <p className="text-xs text-text-muted tabular-nums">
                  {cartSummary.itemCount} item{cartSummary.itemCount === 1 ? '' : 's'} · ₹{cartSummary.total}
                </p>
              </div>
            </div>

            {lastCartUndo && (
              <button
                type="button"
                onClick={undoLastCartAction}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-bg-light hover:bg-soft-mint text-xs font-semibold text-text-primary hover:text-fresh-green border border-border-subtle transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Undo
              </button>
            )}
          </div>

          {/* Cart Items */}
          {cartSummary.items.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-2">
              <p className="font-heading font-semibold text-sm text-text-primary">
                Your basket is empty
              </p>
              <p className="text-xs text-text-muted leading-relaxed">
                Ask the voice agent for 2 kgs of tomatoes, milk, or onions — items you approve appear here instantly.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border-subtle max-h-[380px] overflow-y-auto">
              {cartSummary.items.map((item) => {
                const isHighlighted = recentAddedId === item.product.id;
                return (
                  <div
                    key={item.product.id}
                    className={`px-4 py-3 flex items-center gap-3 transition-colors ${
                      isHighlighted ? 'bg-soft-mint/70' : 'bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProduct(item.product.id)}
                      className="w-12 h-12 rounded-xl overflow-hidden bg-bg-light border border-border-subtle shrink-0 cursor-pointer"
                    >
                      <ProductVisual product={item.product} />
                    </button>

                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenProduct(item.product.id)}
                        className="text-left font-semibold text-xs text-text-primary hover:text-fresh-green truncate block w-full cursor-pointer"
                      >
                        {item.product.shortName}
                      </button>
                      <p className="text-[11px] text-text-muted tabular-nums mt-0.5">
                        ₹{item.product.price} × {item.quantity} ·{' '}
                        <strong className="text-text-primary">₹{item.lineTotal}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.product.shortName}`}
                        onClick={() => updateQuantity(item.product.id, item.quantity - 1)}
                        className="w-7 h-7 rounded-lg bg-bg-light hover:bg-soft-mint border border-border-subtle flex items-center justify-center text-text-primary cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.product.shortName}`}
                        onClick={() => updateQuantity(item.product.id, item.quantity + 1)}
                        className="w-7 h-7 rounded-lg bg-bg-light hover:bg-soft-mint border border-border-subtle flex items-center justify-center text-text-primary cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${item.product.shortName}`}
                        onClick={() => removeFromCart(item.product.id)}
                        className="ml-0.5 p-1.5 rounded-lg text-text-muted hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Deterministic Totals & Actions */}
          <div className="px-5 py-4 bg-bg-light/70 border-t border-border-subtle space-y-2.5">
            {cartSummary.items.length > 0 && (
              <>
                {freeDeliveryRemaining > 0 ? (
                  <p className="text-[11px] text-text-muted">
                    Add <strong className="text-text-primary tabular-nums">₹{freeDeliveryRemaining}</strong> more for free delivery
                  </p>
                ) : (
                  <p className="text-[11px] font-semibold text-fresh-green">
                    Free delivery unlocked
                  </p>
                )}

                <div className="space-y-1 text-xs pt-1">
                  <div className="flex justify-between text-text-muted">
                    <span>Subtotal</span>
                    <span className="tabular-nums">₹{cartSummary.subtotal}</span>
                  </div>
                  {cartSummary.discount > 0 && (
                    <div className="flex justify-between text-fresh-green font-medium">
                      <span>Discount</span>
                      <span className="tabular-nums">-₹{cartSummary.discount}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-text-muted">
                    <span>Delivery</span>
                    <span className="tabular-nums">
                      {cartSummary.deliveryFee === 0 ? 'FREE' : `₹${cartSummary.deliveryFee}`}
                    </span>
                  </div>
                  <div className="flex justify-between font-heading font-bold text-base text-text-primary pt-2 border-t border-border-subtle">
                    <span>Total</span>
                    <span className="tabular-nums">₹{cartSummary.total}</span>
                  </div>
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const order = placeOrder();
                      if (order) {
                        onNavigate('cart');
                      }
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <span>Checkout · ₹{cartSummary.total}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('cart')}
                    className="w-full py-2 px-4 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-text-primary text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Open Full Cart
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => onNavigate('catalogue')}
              className="w-full py-2 px-4 rounded-xl text-xs font-semibold text-fresh-green hover:bg-soft-mint transition-colors cursor-pointer"
            >
              Browse Full Grocery Catalogue
            </button>
          </div>

          {/* Frequently Bought Together (Learned Live from Previous Orders + FP-Growth) */}
          {basketSuggestions.length > 0 && (
            <div className="px-5 py-4 border-t border-border-subtle bg-white space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading font-bold text-sm text-text-primary leading-tight">
                    Frequently Bought Together
                  </h3>
                  <p className="text-[11px] text-text-muted mt-0.5">
                    {basketSuggestions.some((s) => s.fromPreviousOrder)
                      ? 'Updated from your previous orders & FP-Growth'
                      : 'Paired with your current basket'}
                  </p>
                </div>
                {basketSuggestions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      addMultipleToCart(
                        basketSuggestions.map((s) => s.product.id),
                        'basket-completion'
                      );
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-soft-mint text-fresh-green hover:bg-fresh-green hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    Add All
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {basketSuggestions.slice(0, 4).map((sugg) => (
                  <div
                    key={sugg.product.id}
                    className="flex items-center gap-2.5 p-2 rounded-xl border border-border-subtle bg-bg-light/60"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProduct(sugg.product.id)}
                      className="w-10 h-10 rounded-lg overflow-hidden bg-white border border-border-subtle shrink-0 cursor-pointer"
                    >
                      <ProductVisual product={sugg.product} />
                    </button>
                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenProduct(sugg.product.id)}
                        className="text-left font-semibold text-xs text-text-primary hover:text-fresh-green truncate block w-full cursor-pointer"
                      >
                        {sugg.product.shortName}
                      </button>
                      <p className="text-[11px] text-text-muted tabular-nums truncate">
                        ₹{sugg.product.price} ·{' '}
                        {sugg.fromPreviousOrder && sugg.sourceOrderId
                          ? `Order ${sugg.sourceOrderId}`
                          : `Conf ${Math.round(sugg.confidence * 100)}%`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const ok = addToCart(sugg.product.id, 1, 'basket-completion');
                        if (ok) setRecentAddedId(sugg.product.id);
                      }}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white border border-border-subtle hover:border-fresh-green hover:text-fresh-green text-[11px] font-bold text-text-primary transition-colors cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
