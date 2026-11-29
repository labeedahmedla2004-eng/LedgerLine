import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  type GenerateContentResponse,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type ChatMode = 'general' | 'fast' | 'reasoning' | 'search' | 'maps';

interface ChatHistoryMessage {
  role: 'user' | 'model';
  text: string;
}

interface ChatRequestBody {
  message?: string;
  history?: ChatHistoryMessage[];
  mode?: ChatMode;
  invoiceContext?: string;
  userLocation?: { latitude: number; longitude: number } | null;
}

interface SearchSource {
  title: string;
  uri: string;
}

interface MapsSource {
  title: string;
  uri: string;
  snippets: string[];
}

function extractGroundingSources(response: GenerateContentResponse): {
  searchSources: SearchSource[];
  mapsSources: MapsSource[];
} {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const searchSources: SearchSource[] = [];
  const mapsSources: MapsSource[] = [];
  const seenSearch = new Set<string>();
  const seenMaps = new Set<string>();

  for (const chunk of chunks as Array<{
    web?: { uri?: string; title?: string };
    maps?: {
      uri?: string;
      title?: string;
      placeAnswerSources?: {
        reviewSnippets?: Array<{ content?: string; text?: string }>;
      };
    };
  }>) {
    if (chunk.web?.uri && !seenSearch.has(chunk.web.uri)) {
      seenSearch.add(chunk.web.uri);
      searchSources.push({
        title: chunk.web.title || chunk.web.uri,
        uri: chunk.web.uri,
      });
    }
    if (chunk.maps?.uri && !seenMaps.has(chunk.maps.uri)) {
      seenMaps.add(chunk.maps.uri);
      const snippets = (chunk.maps.placeAnswerSources?.reviewSnippets ?? [])
        .map((s) => s.content || s.text || '')
        .filter(Boolean);
      mapsSources.push({
        title: chunk.maps.title || 'View on Google Maps',
        uri: chunk.maps.uri,
        snippets,
      });
    }
  }

  return { searchSources, mapsSources };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/config', (_req, res) => {
    const mapsApiKey =
      process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({ mapsApiKey });
  });

  app.post('/api/gemini/chat', async (req, res) => {
    try {
      const body = req.body as ChatRequestBody;
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const mode: ChatMode = body.mode ?? 'general';
      const history = Array.isArray(body.history) ? body.history : [];
      const invoiceContext =
        typeof body.invoiceContext === 'string' && body.invoiceContext.trim()
          ? `\n\nCurrent workspace billing summary:\n${body.invoiceContext.trim()}`
          : '';

      const systemInstruction =
        'You are the Ledgerline Billing & Freelance Operations Assistant. Help freelancers draft professional invoice descriptions, analyze Draft/Sent/Paid cash flow, advise on payment terms, look up tax or business information, and find client locations. Keep responses clear, structured, concise, and practical.' +
        invoiceContext;

      const ai = getAiClient();

      let model = 'gemini-4-hydrogen';
      const config: Record<string, unknown> = {
        systemInstruction,
      };

      if (mode === 'fast') {
        model = 'gemini-3.1-flash-lite';
      } else if (mode === 'reasoning') {
        model = 'gemini-4-hydrogen';
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
      } else if (mode === 'search') {
        model = 'gemini-4-hydrogen';
        config.tools = [{ googleSearch: {} }];
      } else if (mode === 'maps') {
        model = 'gemini-4-hydrogen';
        config.tools = [{ googleMaps: {} }];
        if (
          body.userLocation &&
          typeof body.userLocation.latitude === 'number' &&
          typeof body.userLocation.longitude === 'number'
        ) {
          config.toolConfig = {
            retrievalConfig: {
              latLng: {
                latitude: body.userLocation.latitude,
                longitude: body.userLocation.longitude,
              },
            },
          };
        }
      }

      const formattedHistory = history
        .filter(
          (item): item is ChatHistoryMessage =>
            (item.role === 'user' || item.role === 'model') &&
            typeof item.text === 'string' &&
            item.text.trim().length > 0
        )
        .map((item) => ({
          role: item.role,
          parts: [{ text: item.text }],
        }));

      const chat = ai.chats.create({
        model,
        history: formattedHistory,
        config,
      });

      const response = await chat.sendMessage({ message });
      const { searchSources, mapsSources } = extractGroundingSources(response);

      res.json({
        text: response.text ?? '',
        model,
        searchSources,
        mapsSources,
      });
    } catch (err) {
      console.error('Gemini chat error:', err);
      const errMessage = err instanceof Error ? err.message : 'Failed to generate response.';
      res.status(500).json({ error: errMessage });
    }
  });

  app.post('/api/gemini/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType, prompt } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        prompt?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Audio data is required for transcription.' });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'audio/webm',
                data: audioBase64,
              },
            },
            {
              text:
                prompt ||
                'Transcribe this audio accurately in plain text. Preserve exact numbers, rates, hours, currency values, and client or project names.',
            },
          ],
        },
      });

      res.json({
        transcript: (response.text ?? '').trim(),
      });
    } catch (err) {
      console.error('Gemini transcribe error:', err);
      const errMessage = err instanceof Error ? err.message : 'Audio transcription failed.';
      res.status(500).json({ error: errMessage });
    }
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/api/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req: http.IncomingMessage) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let closed = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const voiceName = reqUrl.searchParams.get('voice') || 'Zephyr';
      const contextSummary = reqUrl.searchParams.get('context') || '';

      const ai = getAiClient();
      const systemInstruction =
        'You are the Ledgerline Voice Assistant, helping a freelancer manage invoices, client billing, payment follow-ups, and rates in real time. Speak clearly and concisely.' +
        (contextSummary ? `\n\nCurrent billing context:\n${contextSummary}` : '');

      liveSession = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            sendSafe({ type: 'ready' });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendSafe({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              sendSafe({ type: 'outputTranscript', text: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ type: 'audio', data: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              sendSafe({ type: 'interrupted' });
            }
            if (content?.turnComplete) {
              sendSafe({ type: 'turnComplete' });
            }
          },
          onerror: (err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Live session error.';
            sendSafe({ type: 'error', message: msg });
          },
          onclose: () => {
            sendSafe({ type: 'closed' });
          },
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to Gemini Live.';
      sendSafe({ type: 'error', message: msg });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || closed) return;
      try {
        const parsed = JSON.parse(raw.toString()) as {
          audio?: string;
          text?: string;
        };
        if (parsed.audio) {
          liveSession.sendRealtimeInput({
            audio: {
              data: parsed.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (parsed.text) {
          liveSession.sendRealtimeInput({
            text: parsed.text,
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ledgerline server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
