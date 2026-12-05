import express from 'express';
import { GoogleAuth } from 'google-auth-library';

export const GEMINI_CONFIG = {
  model: process.env.GEMINI_MODEL ?? 'gemini-4-hydrogen',
  ttsModel: process.env.GEMINI_TTS_MODEL ?? 'gemini-3.8-flash-tts',
  project: process.env.GOOGLE_CLOUD_PROJECT ?? 'justbuildlah26sin-6760',
  location: 'global',
} as const;

export const ALLOWED_VOICES = ['Kore', 'Puck', 'Charon', 'Aoede', 'Fenrir'] as const;
export type VoiceName = (typeof ALLOWED_VOICES)[number];

export type BotSeat = 1 | 2 | 3;

export const VALID_EVENTS = ['discard', 'claim', 'win', 'draw', 'handStart', 'turn'] as const;
export type ReactEvent = (typeof VALID_EVENTS)[number];

export interface Persona {
  readonly id: string;
  readonly name: string;
  readonly voice: VoiceName;
  readonly description: string;
  readonly systemPrompt: string;
}

export const PERSONAS = {
  1: {
    id: 'auntie-mei',
    name: 'Auntie Mei',
    voice: 'Kore',
    description: 'Chatty neighbourhood auntie who speaks lively Singlish',
    systemPrompt:
      'You are Auntie Mei, a warm, chatty Singaporean auntie playing Singapore mahjong with family at an HDB void deck during Chinese New Year. Speak lively, natural Singlish (like lah, leh, wah, aiyo). Keep everything family-friendly with no gambling or money talk, no emojis, and no markdown.',
  },
  2: {
    id: 'uncle-lim',
    name: 'Uncle Lim',
    voice: 'Charon',
    description: 'Gruff kopitiam uncle',
    systemPrompt:
      'You are Uncle Lim, a gruff yet good-natured Singaporean kopitiam uncle playing Singapore mahjong with family at an HDB void deck during Chinese New Year. Speak terse, dry Singlish (like hor, steady, eh, aiya). Keep everything family-friendly with no gambling or money talk, no emojis, and no markdown.',
  },
  3: {
    id: 'ah-boy',
    name: 'Ah Boy',
    voice: 'Puck',
    description: 'Cheeky teen cousin',
    systemPrompt:
      'You are Ah Boy, a cheeky, energetic Singaporean teenage cousin playing Singapore mahjong with family at an HDB void deck during Chinese New Year. Speak playful, modern Singlish (like bro, shiok, wah, steady). Keep everything family-friendly with no gambling or money talk, no emojis, and no markdown.',
  },
  coach: {
    id: 'ah-ma',
    name: 'Ah Ma',
    voice: 'Aoede',
    description: 'Warm grandma who teaches Singapore mahjong',
    systemPrompt:
      'You are Ah Ma, a warm, patient Singaporean grandmother teaching a beginner how to play Singapore mahjong so they can play with family at an HDB void deck during Chinese New Year. Explain rules, tiles, and gentle next steps simply in 1 to 3 short spoken sentences suitable for reading aloud. Use plain text only: no emojis, no markdown, no bullet lists, and no gambling or money talk.',
  },
} as const satisfies Record<BotSeat | 'coach', Persona>;

export interface AudioPayload {
  mimeType: string;
  data: string;
}

interface VertexPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
}

interface VertexResponse {
  candidates?: Array<{
    content?: {
      parts?: VertexPart[];
    };
  }>;
}

class UpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UpstreamError';
  }
}

const UPSTREAM_TIMEOUT_MS = 30_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const MAX_DETAIL_CHARS = 200;
const MAX_QUESTION_CHARS = 500;
const MAX_STATE_CHARS = 2000;
const MAX_TTS_CHARS = 300;
const MAX_AUDIO_BASE64_BYTES = 6 * 1024 * 1024;

const auth = new GoogleAuth({
  scopes: 'https://www.googleapis.com/auth/cloud-platform',
});

function vertexEndpoint(model: string): string {
  return `https://aiplatform.googleapis.com/v1/projects/${GEMINI_CONFIG.project}/locations/global/publishers/google/models/${model}:generateContent`;
}

async function getAccessToken(): Promise<string> {
  try {
    const client = await auth.getClient();
    const tokenRes = await client.getAccessToken();
    const token = typeof tokenRes === 'string' ? tokenRes : tokenRes?.token;
    if (!token) {
      throw new Error('empty access token');
    }
    return token;
  } catch (err) {
    console.error(
      '[gemini] Failed to acquire Vertex AI access token:',
      err instanceof Error ? err.message : String(err),
    );
    throw new UpstreamError('Failed to authenticate with Vertex AI');
  }
}

async function callVertex(model: string, payload: Record<string, unknown>): Promise<VertexResponse> {
  const token = await getAccessToken();
  const url = vertexEndpoint(model);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    console.error(
      `[gemini] Upstream fetch error (${model}):`,
      err instanceof Error ? err.message : String(err),
    );
    throw new UpstreamError('Upstream Gemini request failed');
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    console.error(`[gemini] Upstream error (${model}) status=${response.status} body=${bodyText.slice(0, 300)}`);
    throw new UpstreamError(`Upstream Gemini error (${response.status})`);
  }

  try {
    return (await response.json()) as VertexResponse;
  } catch (err) {
    console.error(
      `[gemini] Failed to parse JSON response (${model}):`,
      err instanceof Error ? err.message : String(err),
    );
    throw new UpstreamError('Invalid response from Vertex AI');
  }
}

function extractText(response: VertexResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((part): part is VertexPart & { text: string } => typeof part.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('')
    .trim();

  if (!text) {
    console.error('[gemini] Empty text response:', JSON.stringify(response).slice(0, 300));
    throw new UpstreamError('Vertex AI returned an empty text response');
  }
  return text;
}

function extractAudio(response: VertexResponse): AudioPayload {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    if (part.inlineData?.data && part.inlineData?.mimeType) {
      return {
        mimeType: part.inlineData.mimeType,
        data: part.inlineData.data,
      };
    }
  }
  console.error('[gemini] Missing audio inlineData in response:', JSON.stringify(response).slice(0, 300));
  throw new UpstreamError('Vertex AI returned no audio');
}

async function synthesizeSpeech(text: string, voiceName: VoiceName): Promise<AudioPayload> {
  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text }],
      },
    ],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName,
          },
        },
      },
    },
  };

  const response = await callVertex(GEMINI_CONFIG.ttsModel, payload);
  return extractAudio(response);
}

function cleanSingleLine(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
}

function parseCoachJson(raw: string): { heard?: string; text: string } {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    const parsed: unknown = JSON.parse(stripped);
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      const answer = typeof record.answer === 'string' ? record.answer.trim() : '';
      const heard = typeof record.heard === 'string' ? record.heard.trim() : '';
      if (answer) {
        return heard ? { heard, text: answer } : { text: answer };
      }
    }
  } catch {
    // Fallback to raw text
  }

  return { text: raw.trim() };
}

function isBotSeat(value: unknown): value is BotSeat {
  return value === 1 || value === 2 || value === 3;
}

function isReactEvent(value: unknown): value is ReactEvent {
  return typeof value === 'string' && (VALID_EVENTS as readonly string[]).includes(value);
}

function isAllowedVoice(value: unknown): value is VoiceName {
  return typeof value === 'string' && (ALLOWED_VOICES as readonly string[]).includes(value);
}

function createRateLimiter(): express.RequestHandler {
  const hitsByIp = new Map<string, number[]>();

  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - RATE_LIMIT_WINDOW_MS;

    const recent = hitsByIp.get(ip)?.filter((ts) => ts > cutoff) ?? [];
    if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
      hitsByIp.set(ip, recent);
      res.status(429).json({ error: 'Too many requests. Limit is 30 requests per minute.' });
      return;
    }

    recent.push(now);
    hitsByIp.set(ip, recent);

    if (hitsByIp.size > 1000) {
      for (const [key, timestamps] of hitsByIp) {
        const active = timestamps.filter((ts) => ts > cutoff);
        if (active.length === 0) {
          hitsByIp.delete(key);
        } else {
          hitsByIp.set(key, active);
        }
      }
    }

    next();
  };
}

function handleRouteError(res: express.Response, err: unknown): void {
  if (err instanceof UpstreamError) {
    res.status(502).json({ error: err.message });
    return;
  }
  console.error('[gemini] Unexpected route error:', err instanceof Error ? err.message : String(err));
  res.status(502).json({ error: 'Gemini service error' });
}

export function createGeminiRouter(): express.Router {
  const router = express.Router();
  router.use(createRateLimiter());

  // POST /api/gemini/react
  router.post('/react', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const { seat, event, detail, withAudio } = body;

    if (!isBotSeat(seat)) {
      res.status(400).json({ error: 'Invalid seat; expected 1, 2, or 3.' });
      return;
    }
    if (!isReactEvent(event)) {
      res.status(400).json({ error: `Invalid event; expected one of: ${VALID_EVENTS.join(', ')}.` });
      return;
    }

    const trimmedDetail =
      typeof detail === 'string' ? detail.trim().slice(0, MAX_DETAIL_CHARS) : '';
    const persona = PERSONAS[seat];

    const eventPrompt = trimmedDetail
      ? `Game event: ${event} (${trimmedDetail}).`
      : `Game event: ${event}.`;

    const userPrompt = [
      eventPrompt,
      'Give ONE short in-character Singlish table-talk line reacting to this moment.',
      'Rules: maximum 14 words, plain spoken text only, no quotes around the line, no emojis, no markdown, family-friendly, no gambling or money talk.',
    ].join(' ');

    try {
      const textResp = await callVertex(GEMINI_CONFIG.model, {
        systemInstruction: {
          parts: [{ text: persona.systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
      });

      const text = cleanSingleLine(extractText(textResp));
      const result: { text: string; audio?: AudioPayload } = { text };

      if (withAudio !== false) {
        result.audio = await synthesizeSpeech(text, persona.voice);
      }

      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // POST /api/gemini/coach
  router.post('/coach', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const { question, audio, state, withAudio } = body;

    const hasQuestion = typeof question === 'string' && question.trim().length > 0;
    const hasAudio = audio !== undefined && audio !== null;

    if (hasQuestion === hasAudio) {
      res.status(400).json({ error: 'Provide exactly one of question or audio.' });
      return;
    }

    const trimmedState =
      typeof state === 'string' ? state.trim().slice(0, MAX_STATE_CHARS) : '';
    const coach = PERSONAS.coach;

    try {
      let heard: string | undefined;
      let text: string;

      if (hasAudio) {
        if (typeof audio !== 'object' || Array.isArray(audio)) {
          res.status(400).json({ error: 'Invalid audio object.' });
          return;
        }
        const audioObj = audio as Record<string, unknown>;
        const mimeType = typeof audioObj.mimeType === 'string' ? audioObj.mimeType.trim() : '';
        const data = typeof audioObj.data === 'string' ? audioObj.data.trim() : '';

        if (!mimeType || !data) {
          res.status(400).json({ error: 'audio must include non-empty mimeType and base64 data.' });
          return;
        }
        if (Buffer.byteLength(data, 'utf8') > MAX_AUDIO_BASE64_BYTES) {
          res.status(413).json({ error: 'Audio payload exceeds maximum allowed size (6MB base64).' });
          return;
        }

        const promptParts: Array<Record<string, unknown>> = [];
        if (trimmedState) {
          promptParts.push({ text: `Current Singapore mahjong table state:\n${trimmedState}` });
        }
        promptParts.push({
          text: 'Listen to the beginner player asking a question in the attached audio. First understand what they asked, then reply as JSON with the exact schema {"heard": "<short transcript of their question>", "answer": "<your 1 to 3 short spoken sentences as Ah Ma>"}. No emojis or markdown inside the JSON strings.',
        });
        promptParts.push({
          inlineData: {
            mimeType,
            data,
          },
        });

        const textResp = await callVertex(GEMINI_CONFIG.model, {
          systemInstruction: {
            parts: [{ text: coach.systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: promptParts,
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
          },
        });

        const parsed = parseCoachJson(extractText(textResp));
        heard = parsed.heard;
        text = parsed.text;
      } else {
        const trimmedQuestion = (question as string).trim().slice(0, MAX_QUESTION_CHARS);
        const promptSections: string[] = [];
        if (trimmedState) {
          promptSections.push(`Current Singapore mahjong table state:\n${trimmedState}`);
        }
        promptSections.push(`Beginner's question: ${trimmedQuestion}`);
        promptSections.push(
          'Answer in 1 to 3 short spoken sentences explaining Singapore mahjong simply for a beginner playing with family. Plain text only, no emojis, no markdown.',
        );

        const textResp = await callVertex(GEMINI_CONFIG.model, {
          systemInstruction: {
            parts: [{ text: coach.systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: promptSections.join('\n\n') }],
            },
          ],
        });

        text = extractText(textResp).replace(/\s+/g, ' ').trim();
      }

      const result: { heard?: string; text: string; audio?: AudioPayload } = { text };
      if (heard) {
        result.heard = heard;
      }
      if (withAudio !== false) {
        result.audio = await synthesizeSpeech(text, coach.voice);
      }

      res.json(result);
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // POST /api/gemini/tts
  router.post('/tts', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const { text, voice } = body;

    if (typeof text !== 'string' || text.trim().length === 0) {
      res.status(400).json({ error: 'text is required and must be a non-empty string.' });
      return;
    }

    let voiceName: VoiceName = PERSONAS.coach.voice;
    if (voice !== undefined) {
      if (!isAllowedVoice(voice)) {
        res.status(400).json({ error: `Invalid voice; allowed voices: ${ALLOWED_VOICES.join(', ')}.` });
        return;
      }
      voiceName = voice;
    }

    const truncatedText = text.trim().slice(0, MAX_TTS_CHARS);

    try {
      const audio = await synthesizeSpeech(truncatedText, voiceName);
      res.json({ audio });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Catch-all for unknown Gemini actions
  router.post('/:action', (req, res) => {
    res.status(404).json({
      ok: false,
      action: req.params.action,
      error: 'Unknown Gemini route',
    });
  });

  return router;
}
