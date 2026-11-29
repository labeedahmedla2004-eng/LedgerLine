import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Trash2,
} from 'lucide-react';
import { Invoice } from '../types/invoice';
import { calculateInvoiceTotals, formatCurrency, isInvoiceOverdue } from '../utils/calculations';
import { AudioTranscribeButton } from './AudioTranscribeButton';

type ChatMode = 'general' | 'fast' | 'reasoning' | 'search' | 'maps';

interface SearchSource {
  title: string;
  uri: string;
}

interface MapsSource {
  title: string;
  uri: string;
  snippets: string[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  mode?: ChatMode;
  model?: string;
  searchSources?: SearchSource[];
  mapsSources?: MapsSource[];
  timestamp: string;
}

interface LiveTranscriptEntry {
  id: string;
  speaker: 'you' | 'assistant';
  text: string;
}

interface AssistantWorkspaceProps {
  invoices: Invoice[];
}

const CHAT_STORAGE_KEY = 'ledgerline_chat_history_v1';

const MODE_OPTIONS: { key: ChatMode; label: string; hint: string }[] = [
  { key: 'general', label: 'General', hint: 'Balanced advice (Hydrogen)' },
  { key: 'fast', label: 'Fast', hint: 'Quick drafts & edits (Flash Lite)' },
  { key: 'reasoning', label: 'Deep Analysis', hint: 'Extended reasoning (Hydrogen High)' },
  { key: 'search', label: 'Web Search', hint: 'Live web grounding (Google Search)' },
  { key: 'maps', label: 'Maps & Places', hint: 'Local place grounding (Google Maps)' },
];

const QUICK_PROMPTS: { label: string; mode: ChatMode; prompt: string }[] = [
  {
    label: 'Summarize receivables & overdue risk',
    mode: 'reasoning',
    prompt:
      'Review my current Draft, Sent, and Paid invoices. Which clients have pending or overdue balances, and what polite follow-up steps should I take?',
  },
  {
    label: 'Check 2026 freelance quarterly tax rules',
    mode: 'search',
    prompt:
      'What are the current IRS estimated quarterly tax payment deadlines and safe harbor rules for independent contractors in 2026?',
  },
  {
    label: 'Find coworking / client meeting spaces nearby',
    mode: 'maps',
    prompt: 'Find quiet coworking spaces or coffee shops with meeting rooms near my location.',
  },
];

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i += 1) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function AssistantWorkspace({ invoices }: AssistantWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<'chat' | 'voice'>('chat');

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const raw = localStorage.getItem(CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [chatInput, setChatInput] = useState('');
  const [chatMode, setChatMode] = useState<ChatMode>('general');
  const [includeInvoiceContext, setIncludeInvoiceContext] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Live voice state
  const [liveStatus, setLiveStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );
  const [voiceName, setVoiceName] = useState('Zephyr');
  const [isMuted, setIsMuted] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveTranscripts, setLiveTranscripts] = useState<LiveTranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const mutedRef = useRef(false);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const voiceScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore
    }
  }, [messages]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, isSending]);

  useEffect(() => {
    if (voiceScrollRef.current) {
      voiceScrollRef.current.scrollTop = voiceScrollRef.current.scrollHeight;
    }
  }, [liveTranscripts]);

  useEffect(() => {
    mutedRef.current = isMuted;
  }, [isMuted]);

  const invoiceContextSummary = useMemo(() => {
    if (invoices.length === 0) return 'No invoices created yet.';
    return invoices
      .slice(0, 12)
      .map((inv) => {
        const totals = calculateInvoiceTotals(inv);
        const overdue = isInvoiceOverdue(inv) ? ' (OVERDUE)' : '';
        return `- ${inv.invoiceNumber}: ${inv.billTo.name || 'Unnamed Client'} | ${inv.status.toUpperCase()}${overdue} | Due ${inv.dueDate} | Total ${formatCurrency(totals.total, inv.currency)}`;
      })
      .join('\n');
  }, [invoices]);

  const getCurrentCoords = (): Promise<{ latitude: number; longitude: number } | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          }),
        () => resolve(null),
        { timeout: 3500 }
      );
    });
  };

  const handleSendMessage = async (overrideText?: string, overrideMode?: ChatMode) => {
    const text = (overrideText ?? chatInput).trim();
    const modeToUse = overrideMode ?? chatMode;
    if (!text || isSending) return;

    setChatError(null);
    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      role: 'user',
      text,
      mode: modeToUse,
      timestamp: new Date().toISOString(),
    };

    const priorHistory = messages.slice(-16).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setChatInput('');
    setIsSending(true);

    try {
      let userLocation: { latitude: number; longitude: number } | null = null;
      if (modeToUse === 'maps') {
        userLocation = await getCurrentCoords();
      }

      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: priorHistory,
          mode: modeToUse,
          invoiceContext: includeInvoiceContext ? invoiceContextSummary : undefined,
          userLocation,
        }),
      });

      const data = (await response.json()) as {
        text?: string;
        model?: string;
        searchSources?: SearchSource[];
        mapsSources?: MapsSource[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || 'Failed to get response.');
      }

      const modelMsg: ChatMessage = {
        id: `msg_${Date.now()}_model`,
        role: 'model',
        text: data.text || '(No response returned)',
        mode: modeToUse,
        model: data.model,
        searchSources: data.searchSources,
        mapsSources: data.mapsSources,
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, modelMsg]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach assistant.');
    } finally {
      setIsSending(false);
    }
  };

  const stopLiveSession = () => {
    try {
      wsRef.current?.close();
    } catch {
      // Ignore
    }
    wsRef.current = null;

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close();
      inputAudioCtxRef.current = null;
    }
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close();
      outputAudioCtxRef.current = null;
    }
    nextStartTimeRef.current = 0;
    setLiveStatus('disconnected');
  };

  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, []);

  const scheduleAudioPlayback = (base64Audio: string) => {
    const outCtx = outputAudioCtxRef.current;
    if (!outCtx) return;

    const float32 = pcm16Base64ToFloat32(base64Audio);
    const audioBuffer = outCtx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(new Float32Array(float32), 0);

    const source = outCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
  };

  const appendLiveTranscript = (speaker: 'you' | 'assistant', chunk: string) => {
    if (!chunk) return;
    setLiveTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text}${chunk}`,
        };
        return updated;
      }
      return [...prev, { id: `tr_${Date.now()}_${Math.random()}`, speaker, text: chunk }];
    });
  };

  const startLiveSession = async () => {
    if (liveStatus !== 'disconnected') return;
    setLiveError(null);
    setLiveStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await inputCtx.resume();
      await outputCtx.resume();
      inputAudioCtxRef.current = inputCtx;
      outputAudioCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        voice: voiceName,
        context: invoiceContextSummary,
      });
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live?${params.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
          };
          if (msg.type === 'ready') {
            setLiveStatus('connected');
          } else if (msg.type === 'audio' && msg.data) {
            scheduleAudioPlayback(msg.data);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendLiveTranscript('you', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendLiveTranscript('assistant', msg.text);
          } else if (msg.type === 'interrupted') {
            for (const src of activeSourcesRef.current) {
              try {
                src.stop();
              } catch {
                // Ignore
              }
            }
            activeSourcesRef.current.clear();
            if (outputAudioCtxRef.current) {
              nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
            }
          } else if (msg.type === 'error') {
            setLiveError(msg.message || 'Voice session error.');
            stopLiveSession();
          } else if (msg.type === 'closed') {
            stopLiveSession();
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onerror = () => {
        setLiveError('WebSocket connection error with Live Voice service.');
        stopLiveSession();
      };

      ws.onclose = () => {
        stopLiveSession();
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN || mutedRef.current) return;
        const pcmBase64 = float32ToPcm16Base64(e.inputBuffer.getChannelData(0));
        activeWs.send(JSON.stringify({ audio: pcmBase64 }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    } catch (err) {
      setLiveError(
        err instanceof Error ? err.message : 'Microphone access denied or unavailable.'
      );
      stopLiveSession();
    }
  };

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-6 lg:px-8 py-4 sm:py-8 flex-1 flex flex-col min-h-0">
      <div className="bg-card border border-line rounded-lg overflow-hidden flex flex-col flex-1 min-h-[480px] sm:min-h-[600px]">
        {/* Header & Mode Switch */}
        <div className="px-4 sm:px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-ink tracking-tight">
              Billing Assistant & Live Voice
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Multi-turn Gemini chat with Search & Maps grounding, voice dictation, and real-time
              Live API voice conversations.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Assistant mode"
            className="inline-flex max-w-full overflow-x-auto items-center p-0.5 bg-muted-surface rounded-md border border-line"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'chat'}
              onClick={() => setActiveTab('chat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'chat'
                  ? 'bg-card text-ink shadow-2xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Chat & Grounding</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'voice'}
              onClick={() => setActiveTab('voice')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'voice'
                  ? 'bg-card text-ink shadow-2xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Live Voice</span>
            </button>
          </div>
        </div>

        {activeTab === 'chat' ? (
          <div className="flex flex-col flex-1 min-h-0">
            {/* Chat Mode & Context Bar */}
            <div className="px-4 sm:px-6 py-3 bg-subtle border-b border-line flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {MODE_OPTIONS.map((opt) => {
                  const active = chatMode === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      title={opt.hint}
                      onClick={() => setChatMode(opt.key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-card text-ink-secondary border-line hover:border-line-strong hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeInvoiceContext}
                    onChange={(e) => setIncludeInvoiceContext(e.target.checked)}
                    className="rounded border-line-strong text-blue-700 focus:ring-blue-600"
                  />
                  <span>Include invoice context</span>
                </label>

                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMessages([])}
                    className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-red-600 dark:hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Thread */}
            <div
              ref={chatScrollRef}
              className="flex-1 overflow-y-auto studio-scroll px-4 sm:px-6 py-4 sm:py-5 space-y-5"
            >
              {messages.length === 0 ? (
                <div className="py-8 max-w-2xl mx-auto">
                  <h2 className="font-display text-sm font-semibold text-ink">
                    Ask about your invoices, tax rules, or client locations
                  </h2>
                  <p className="text-xs text-ink-muted mt-1 mb-5">
                    Choose a reasoning, Search-grounded, or Google Maps-grounded mode above, or
                    dictate directly using your microphone.
                  </p>
                  <div className="grid grid-cols-1 gap-2.5">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp.label}
                        type="button"
                        onClick={() => {
                          setChatMode(qp.mode);
                          void handleSendMessage(qp.prompt, qp.mode);
                        }}
                        className="text-left px-4 py-3 rounded-md border border-line hover:border-brand-border hover:bg-brand-soft transition-colors"
                      >
                        <div className="text-xs font-semibold text-ink">{qp.label}</div>
                        <div className="text-xs text-ink-muted mt-0.5 line-clamp-1">
                          {qp.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-lg px-4 py-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-blue-700 text-white'
                          : 'bg-subtle border border-line text-ink'
                      }`}
                    >
                      <div className="whitespace-pre-wrap break-words">{msg.text}</div>

                      {/* Google Search Grounding Sources */}
                      {msg.searchSources && msg.searchSources.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-line space-y-1.5">
                          <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                            <Globe className="w-3 h-3" aria-hidden="true" />
                            <span>Google Search Sources</span>
                          </div>
                          <ul className="space-y-1">
                            {msg.searchSources.map((src) => (
                              <li key={src.uri}>
                                <a
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 max-w-full text-xs text-brand-ink hover:opacity-80 underline underline-offset-2"
                                >
                                  <span className="truncate max-w-[200px] sm:max-w-md">{src.title}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Google Maps Grounding Sources (Mandatory URI display) */}
                      {msg.mapsSources && msg.mapsSources.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-line space-y-2">
                          <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                            <MapPin className="w-3 h-3" aria-hidden="true" />
                            <span>Google Maps Places</span>
                          </div>
                          <ul className="space-y-2">
                            {msg.mapsSources.map((src) => (
                              <li key={src.uri} className="text-xs">
                                <a
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-brand-ink hover:opacity-80 underline underline-offset-2"
                                >
                                  <span>{src.title}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                </a>
                                {src.snippets.length > 0 && (
                                  <p className="text-[11px] text-ink-secondary mt-0.5 pl-2 border-l border-line-strong">
                                    “{src.snippets[0]}”
                                  </p>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {msg.role === 'model' && msg.model && (
                      <span className="mt-1 text-[11px] text-ink-faint font-mono">
                        {msg.model}
                      </span>
                    )}
                  </div>
                ))
              )}

              {isSending && (
                <div className="flex items-center gap-2 text-xs text-ink-muted">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-ink" aria-hidden="true" />
                  <span>Generating response...</span>
                </div>
              )}
            </div>

            {/* Chat Error */}
            {chatError && (
              <div className="mx-4 sm:mx-6 mb-3 px-3.5 py-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-md">
                {chatError}
              </div>
            )}

            {/* Chat Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-line bg-card flex flex-wrap sm:flex-nowrap items-end gap-2.5"
            >
              <div className="flex-1 w-full sm:w-auto min-w-0">
                <label htmlFor="assistant-chat-input" className="sr-only">
                  Ask Gemini assistant
                </label>
                <textarea
                  id="assistant-chat-input"
                  rows={2}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  placeholder={`Ask (${MODE_OPTIONS.find((m) => m.key === chatMode)?.hint})...`}
                  className="w-full rounded-md border border-line bg-subtle px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-blue-600 focus:bg-input focus:outline-none focus:ring-2 focus:ring-blue-600/15 resize-none"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <AudioTranscribeButton
                  label="Voice"
                  onTranscribed={(transcript) =>
                    setChatInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
                  }
                  onError={(msg) => setChatError(msg)}
                />

                <button
                  type="submit"
                  disabled={isSending || !chatInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Send</span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          /* Real-Time Live Voice Tab */
          <div className="flex flex-col flex-1 min-h-0">
            <div className="px-4 sm:px-6 py-4 bg-subtle border-b border-line flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
                <label htmlFor="live-voice-select" className="text-xs font-medium text-ink-secondary">
                  Voice
                </label>
                <select
                  id="live-voice-select"
                  value={voiceName}
                  disabled={liveStatus !== 'disconnected'}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="rounded-md border border-line bg-input px-2.5 py-1.5 text-xs font-medium text-ink-secondary disabled:opacity-50 focus:border-blue-600 focus:outline-none"
                >
                  {['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>

                <span className="text-xs text-ink-muted">
                  {liveStatus === 'connected'
                    ? 'Live audio session active (16kHz in / 24kHz out)'
                    : liveStatus === 'connecting'
                      ? 'Connecting to Gemini Live...'
                      : 'Ready to start real-time voice conversation'}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                {liveStatus === 'connected' && (
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      isMuted
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                        : 'bg-card border-line text-ink-secondary hover:bg-surface-hover'
                    }`}
                  >
                    {isMuted ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Muted</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                        <span>Mic On</span>
                      </>
                    )}
                  </button>
                )}

                {liveStatus === 'disconnected' ? (
                  <button
                    type="button"
                    onClick={() => void startLiveSession()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Start Voice Conversation</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopLiveSession}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <PhoneOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>End Conversation</span>
                  </button>
                )}
              </div>
            </div>

            {liveError && (
              <div className="mx-4 sm:mx-6 mt-4 px-3.5 py-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-md">
                {liveError}
              </div>
            )}

            <div
              ref={voiceScrollRef}
              className="flex-1 overflow-y-auto studio-scroll px-4 sm:px-6 py-5 sm:py-6 space-y-4"
            >
              {liveTranscripts.length === 0 ? (
                <div className="py-12 text-center max-w-md mx-auto">
                  <p className="text-sm font-medium text-ink">
                    Real-Time Voice Conversation
                  </p>
                  <p className="text-xs text-ink-muted mt-1.5 leading-relaxed">
                    Start a voice session to talk hands-free with Gemini Live about overdue
                    invoices, pricing hourly vs. fixed retainers, or drafting client follow-ups.
                    Spoken transcripts appear here in real time.
                  </p>
                </div>
              ) : (
                liveTranscripts.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex flex-col ${
                      entry.speaker === 'you' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <span className="text-[11px] font-medium text-ink-faint mb-1">
                      {entry.speaker === 'you' ? 'You' : 'Gemini Live'}
                    </span>
                    <div
                      className={`max-w-[82%] rounded-lg px-4 py-2.5 text-sm leading-relaxed ${
                        entry.speaker === 'you'
                          ? 'bg-blue-700 text-white'
                          : 'bg-subtle border border-line text-ink'
                      }`}
                    >
                      {entry.text}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
