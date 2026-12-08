import http from 'http';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { AppRoute, VoiceLanguage, VoiceToolTrace } from '../src/types';
import { getCustomerRegularBrands, getOrInitSession } from './store';
import {
  buildVoiceSystemInstruction,
  executeVoiceToolCall,
  VOICE_TOOLS,
} from './voiceAgent';
import { runtimeMetrics, sanitizeUserPrompt } from './resilience';
import {
  formatGeminiApiError,
  getConfiguredGeminiApiKey,
  isMissingGeminiKeyError,
  MISSING_GEMINI_KEY_MESSAGE,
  requireGeminiApiKey,
} from './geminiConfig';

const LIVE_MODEL = 'gemini-4-live';
const SUPPORTED_LANGUAGES: VoiceLanguage[] = ['en-IN', 'hi-IN', 'te-IN', 'ta-IN', 'kn-IN'];
const VALID_USER_ID = /^[a-zA-Z0-9_-]{1,128}$/;

let cachedLiveKey: string | null = null;
let cachedLiveAi: GoogleGenAI | null = null;

function getLiveAiClient(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  if (!cachedLiveAi || cachedLiveKey !== apiKey) {
    cachedLiveKey = apiKey;
    // Live API (BidiGenerateContent) requires v1beta on @google/genai >= 3.0.0
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveVoiceServer(httpServer: http.Server) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws/voice-live') {
        return; // Let Vite or other upgrade handlers manage other paths
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs, request) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const rawUserId = (url.searchParams.get('userId') || 'maya').trim();
    const userId = VALID_USER_ID.test(rawUserId) ? rawUserId : 'maya';
    const rawLang = url.searchParams.get('language') || 'en-IN';
    let language: VoiceLanguage = SUPPORTED_LANGUAGES.includes(rawLang as VoiceLanguage)
      ? (rawLang as VoiceLanguage)
      : 'en-IN';
    const activeProductId = url.searchParams.get('activeProductId') || undefined;
    const voiceName = url.searchParams.get('voiceName') || 'Zephyr';

    let closed = false;
    let sessionRef: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let sessionReady = false;
    let awaitingPostToolReply = false;
    const pendingAudioChunks: string[] = [];

    const closeAll = () => {
      if (closed) return;
      closed = true;
      try {
        sessionRef?.close();
      } catch {
        // Ignore close races
      }
      sessionRef = null;
    };

    if (!getConfiguredGeminiApiKey()) {
      console.warn('[LiveVoice Config]', MISSING_GEMINI_KEY_MESSAGE);
      sendJson(clientWs, {
        type: 'error',
        code: 'MISSING_API_KEY',
        error: MISSING_GEMINI_KEY_MESSAGE,
      });
      closed = true;
      setTimeout(() => {
        try {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close(1000, 'missing_api_key');
          }
        } catch {
          // Ignore close race
        }
      }, 25);
      return;
    }

    try {
      const liveAi = getLiveAiClient();
      const systemInstruction = buildVoiceSystemInstruction({
        userId,
        language,
        activeProductId,
        isLiveVoice: true,
      });

      const session = await liveAi.live.connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: VOICE_TOOLS }],
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            // Handshake opened; ready event is emitted once sessionRef is assigned below
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;

            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              sendJson(clientWs, {
                type: 'input_transcript',
                text: content.inputTranscription.text,
                finished: Boolean(content.inputTranscription.finished),
              });
            }

            let emittedOutputInFrame = false;

            if (content?.outputTranscription?.text) {
              emittedOutputInFrame = true;
              awaitingPostToolReply = false;
              sendJson(clientWs, {
                type: 'output_transcript',
                text: content.outputTranscription.text,
                finished: Boolean(content.outputTranscription.finished),
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                emittedOutputInFrame = true;
                awaitingPostToolReply = false;
                sendJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              awaitingPostToolReply = false;
              sendJson(clientWs, { type: 'interrupted' });
            }

            if (content?.turnComplete) {
              // Suppress intermediate turnComplete emitted immediately after a toolCall
              // before the model speaks its response to sendToolResponse.
              if (!awaitingPostToolReply || emittedOutputInFrame) {
                awaitingPostToolReply = false;
                sendJson(clientWs, { type: 'turn_complete' });
              }
            }

            const functionCalls = message.toolCall?.functionCalls;
            if (functionCalls && functionCalls.length > 0 && sessionRef) {
              awaitingPostToolReply = true;
              runtimeMetrics.voiceCommands += 1;
              const activeSession = sessionRef;

              void (async () => {
                const toolsUsed: VoiceToolTrace[] = [];
                const suggestedActions: Array<{ label: string; command: string }> = [];

                try {
                  const functionResponses = await Promise.all(
                    functionCalls.map(async (fc) => {
                      const toolName = fc.name || '';
                      const toolArgs = (fc.args as Record<string, unknown>) || {};
                      const result = await executeVoiceToolCall(
                        {
                          userId,
                          activeProductId,
                          toolsUsed,
                          suggestedActions,
                          onAnalysis: (analysis) => {
                            sendJson(clientWs, {
                              type: 'analysis',
                              analysis,
                            });
                          },
                          onCartMutated: (info) => {
                            const latest = getOrInitSession(userId);
                            sendJson(clientWs, {
                              type: 'cart_update',
                              actionLabel: info.actionLabel,
                              cart: latest.cart,
                              cartSummary: info.cartSummary,
                              orders: latest.orders,
                              orderPlacedId: info.orderPlacedId,
                              regularBrands: getCustomerRegularBrands(userId),
                            });
                          },
                          onNavigate: (route: AppRoute) => {
                            sendJson(clientWs, { type: 'navigate', route });
                          },
                        },
                        toolName,
                        toolArgs
                      );

                      return {
                        ...(fc.id ? { id: fc.id } : {}),
                        name: toolName,
                        response: result,
                      };
                    })
                  );

                  if (closed) return;

                  if (toolsUsed.length > 0) {
                    sendJson(clientWs, {
                      type: 'tool_traces',
                      toolsUsed,
                      suggestedActions: suggestedActions.slice(0, 4),
                    });
                  }

                  activeSession.sendToolResponse({ functionResponses });
                } catch (err) {
                  awaitingPostToolReply = false;
                  console.warn(
                    '[LiveVoice] async tool execution failed:',
                    err instanceof Error ? err.message : String(err)
                  );
                }
              })();
            }
          },
          onerror: (err) => {
            const msg = formatGeminiApiError(
              err,
              'Gemini Live voice session encountered an error.'
            );
            console.warn('[LiveVoice] Gemini Live error:', msg);
            sendJson(clientWs, { type: 'error', error: msg });
          },
          onclose: (ev) => {
            if (!closed) {
              const reason =
                ev && typeof ev === 'object' && 'reason' in ev && (ev as { reason?: string }).reason
                  ? String((ev as { reason?: string }).reason)
                  : undefined;
              sendJson(clientWs, {
                type: 'closed',
                reason: reason || 'Live voice session ended.',
              });
            }
            closed = true;
            sessionRef = null;
          },
        },
      });

      if (closed) {
        try {
          session.close();
        } catch {
          // Ignore close race
        }
        return;
      }

      sessionRef = session;
      sessionReady = true;

      // Flush any audio buffered while Live session was finishing handshake
      while (pendingAudioChunks.length > 0 && !closed) {
        const chunk = pendingAudioChunks.shift()!;
        try {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {
          break;
        }
      }

      sendJson(clientWs, {
        type: 'ready',
        model: LIVE_MODEL,
        voiceName,
        language,
      });
    } catch (err) {
      runtimeMetrics.apiErrors += 1;
      const msg = formatGeminiApiError(err, 'Failed to start Gemini Live voice session.');
      if (isMissingGeminiKeyError(err)) {
        console.warn('[LiveVoice Config]', msg);
      } else {
        console.error('[LiveVoice Connect Error]', msg);
      }
      sendJson(clientWs, { type: 'error', error: msg });
      closed = true;
      setTimeout(() => {
        try {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close(1000, 'connect_error');
          }
        } catch {
          // Ignore close race
        }
      }, 25);
      return;
    }

    clientWs.on('message', (raw) => {
      if (closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          language?: VoiceLanguage;
        };

        if (msg.type === 'audio' && typeof msg.audio === 'string' && msg.audio.length > 0) {
          if (sessionRef && sessionReady) {
            try {
              sessionRef.sendRealtimeInput({
                audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
              });
            } catch {
              // Session closed mid-stream
            }
          } else if (pendingAudioChunks.length < 30) {
            pendingAudioChunks.push(msg.audio);
          }
          return;
        }

        if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          const clean = sanitizeUserPrompt(msg.text.trim(), 500);
          if (clean.flagged) {
            sendJson(clientWs, {
              type: 'error',
              error: 'I can only help with grocery shopping, product prices, and your FreshCart basket.',
            });
            return;
          }
          if (sessionRef && sessionReady) {
            try {
              sessionRef.sendClientContent({
                turns: [{ role: 'user', parts: [{ text: clean.sanitized }] }],
                turnComplete: true,
              });
            } catch {
              // Session closed mid-turn
            }
          }
          return;
        }

        if (msg.type === 'set_language' && msg.language && SUPPORTED_LANGUAGES.includes(msg.language)) {
          language = msg.language;
          if (sessionRef && sessionReady) {
            try {
              const updatedInstruction = buildVoiceSystemInstruction({
                userId,
                language,
                activeProductId,
                isLiveVoice: true,
              });
              sessionRef.sendContextUpdate({ systemInstruction: updatedInstruction });
            } catch {
              // Session closed mid-update
            }
          }
          return;
        }

        if (msg.type === 'sync_context' && sessionRef && sessionReady) {
          try {
            const updatedInstruction = buildVoiceSystemInstruction({
              userId,
              language,
              activeProductId,
              isLiveVoice: true,
            });
            sessionRef.sendContextUpdate({ systemInstruction: updatedInstruction });
          } catch {
            // Session closed mid-update
          }
        }
      } catch (err) {
        console.warn('[LiveVoice] Client message parse/dispatch skipped:', err instanceof Error ? err.message : String(err));
      }
    });

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);
  });

  return wss;
}
