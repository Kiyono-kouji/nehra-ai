import 'server-only';
import { GoogleGenAI } from '@google/genai';
import {
  getAppUrl,
  isGeminiConfigured,
  isGroqConfigured,
  isOpenRouterConfigured,
} from '@/lib/config/env';

export interface ProviderUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ProviderCallResult {
  text: string;
  modelUsed: string;
  provider: 'groq' | 'openrouter' | 'gemini';
  usage: ProviderUsage;
  latencyMs: number;
}

export interface OpenAiCompatibleParams {
  prompt: string;
  systemInstruction?: string;
  expectJson?: boolean;
  imageDataUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_GROQ_MODELS = [
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
];

function getGroqCandidateModels(): string[] {
  const custom = process.env.GROQ_MODEL?.trim();
  return Array.from(
    new Set([custom, ...DEFAULT_GROQ_MODELS].filter((m): m is string => Boolean(m)))
  );
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

function extractMessageText(payload: ChatCompletionResponse): string {
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function buildMessages(prompt: string, systemInstruction?: string, imageDataUrl?: string) {
  const messages: Array<{ role: string; content: unknown }> = [];
  if (systemInstruction?.trim()) {
    messages.push({ role: 'system', content: systemInstruction.trim() });
  }
  if (imageDataUrl) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ],
    });
  } else {
    messages.push({ role: 'user', content: prompt });
  }
  return messages;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function safeParseJson<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try {
          return JSON.parse(cleaned.slice(start, end + 1)) as T;
        } catch {
          return null;
        }
      }
      return null;
    }
  }
}

export async function callGroqChat(
  params: OpenAiCompatibleParams
): Promise<ProviderCallResult | null> {
  if (!isGroqConfigured()) return null;
  const apiKey = process.env.GROQ_API_KEY!.trim();
  const timeoutMs = params.timeoutMs ?? 20000;
  const candidates = getGroqCandidateModels();

  for (const model of candidates) {
    const t0 = Date.now();
    const messages = buildMessages(params.prompt, params.systemInstruction);
    const jsonInstruction = params.expectJson
      ? { response_format: { type: 'json_object' } }
      : {};

    try {
      let res = await fetchWithTimeout(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.2,
            ...jsonInstruction,
          }),
        },
        timeoutMs
      );

      // Some models reject response_format; retry once without it
      if (!res.ok && res.status === 400 && params.expectJson) {
        res = await fetchWithTimeout(
          'https://api.groq.com/openai/v1/chat/completions',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              messages,
              temperature: 0.2,
            }),
          },
          timeoutMs
        );
      }

      if (!res.ok) {
        // Move to next candidate on model unavailable / rate limit / bad request
        if (res.status === 400 || res.status === 404 || res.status === 429 || res.status >= 500) {
          continue;
        }
        return null;
      }

      const payload = (await res.json()) as ChatCompletionResponse;
      const text = extractMessageText(payload);
      if (!text) continue;

      return {
        text,
        modelUsed: `groq:${payload.model || model}`,
        provider: 'groq',
        usage: {
          inputTokens: Number(payload.usage?.prompt_tokens || 0),
          outputTokens: Number(payload.usage?.completion_tokens || 0),
        },
        latencyMs: Date.now() - t0,
      };
    } catch {
      continue;
    }
  }

  return null;
}

export async function callOpenRouterChat(
  params: OpenAiCompatibleParams
): Promise<ProviderCallResult | null> {
  if (!isOpenRouterConfigured()) return null;
  const apiKey = process.env.OPENROUTER_API_KEY!.trim();
  const requestedModel = process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free';
  const timeoutMs = params.timeoutMs ?? 25000;
  const messages = buildMessages(
    params.prompt,
    params.systemInstruction,
    params.imageDataUrl
  );

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    'HTTP-Referer': getAppUrl(),
    'X-Title': 'Nehra AI',
  };

  const t0 = Date.now();
  try {
    let res = await fetchWithTimeout(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: requestedModel,
          messages,
          temperature: 0.2,
          ...(params.expectJson ? { response_format: { type: 'json_object' } } : {}),
        }),
      },
      timeoutMs
    );

    if (!res.ok && res.status === 400 && params.expectJson) {
      res = await fetchWithTimeout(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: requestedModel,
            messages,
            temperature: 0.2,
          }),
        },
        timeoutMs
      );
    }

    if (!res.ok) return null;

    const payload = (await res.json()) as ChatCompletionResponse;
    const text = extractMessageText(payload);
    if (!text) return null;

    return {
      text,
      modelUsed: `openrouter:${payload.model || requestedModel}`,
      provider: 'openrouter',
      usage: {
        inputTokens: Number(payload.usage?.prompt_tokens || 0),
        outputTokens: Number(payload.usage?.completion_tokens || 0),
      },
      latencyMs: Date.now() - t0,
    };
  } catch {
    return null;
  }
}

export async function callGeminiText(params: {
  prompt: string;
  systemInstruction?: string;
  expectJson?: boolean;
  modelId?: string;
}): Promise<ProviderCallResult | null> {
  if (!isGeminiConfigured()) return null;
  const modelId = params.modelId || 'gemini-3.5-flash-lite';
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
  const t0 = Date.now();
  try {
    const res = await ai.models.generateContent({
      model: modelId,
      contents: params.prompt,
      config: {
        ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
        ...(params.expectJson ? { responseMimeType: 'application/json' } : {}),
      },
    });
    const text = res.text?.trim() || '';
    if (!text) return null;
    const usage = res.usageMetadata;
    return {
      text,
      modelUsed: modelId,
      provider: 'gemini',
      usage: {
        inputTokens: Number(usage?.promptTokenCount || 0),
        outputTokens:
          Number(usage?.candidatesTokenCount || 0) + Number(usage?.thoughtsTokenCount || 0),
      },
      latencyMs: Date.now() - t0,
    };
  } catch {
    return null;
  }
}

/**
 * Free-tier-first text router: Groq -> OpenRouter (:free) -> Gemini -> null.
 * Preserves Gemini quota for native PDF/image OCR.
 */
export async function callTextWithFallback(params: {
  prompt: string;
  systemInstruction?: string;
  expectJson?: boolean;
  geminiModelId?: string;
  timeoutMs?: number;
}): Promise<ProviderCallResult | null> {
  const groq = await callGroqChat({
    prompt: params.prompt,
    systemInstruction: params.systemInstruction,
    expectJson: params.expectJson,
    timeoutMs: params.timeoutMs,
  });
  if (groq) return groq;

  const openrouter = await callOpenRouterChat({
    prompt: params.prompt,
    systemInstruction: params.systemInstruction,
    expectJson: params.expectJson,
    timeoutMs: params.timeoutMs,
  });
  if (openrouter) return openrouter;

  const gemini = await callGeminiText({
    prompt: params.prompt,
    systemInstruction: params.systemInstruction,
    expectJson: params.expectJson,
    modelId: params.geminiModelId,
  });
  if (gemini) return gemini;

  return null;
}
