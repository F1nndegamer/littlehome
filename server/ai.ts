/** Shared server-side AI provider helper (OpenAI-compatible chat completions). */
import type { DB } from './db.js';
import type { Request } from 'express';
import { getSetting } from './automations.js';
import { HttpError } from './util.js';

export interface AIConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

/** Existing provider configuration: Settings → AI helper, or OPENAI_* environment variables. */
export function aiConfig(db: DB, userId: string): AIConfig | null {
  const ai = getSetting<Record<string, unknown>>(db, userId, 'ai');
  const envBase = process.env.OPENAI_BASE_URL || '';
  const envKey = process.env.OPENAI_API_KEY || '';
  const envModel = process.env.OPENAI_MODEL || '';
  const baseUrl = String(ai.baseUrl || envBase || '').trim();
  const apiKey = String(ai.apiKey || envKey || '').trim();
  const model = String(ai.model || envModel || '').trim();
  if (!ai.enabled && !(envBase && envKey && envModel)) return null;
  if (!baseUrl || !apiKey || !model) return null;
  return { baseUrl, apiKey, model };
}

export function requireAiConfig(db: DB, userId: string): AIConfig {
  const cfg = aiConfig(db, userId);
  if (!cfg) throw new HttpError(501, 'AI helper is not configured. Add an OpenAI-compatible endpoint in Settings.');
  return cfg;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiCallOptions {
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

/**
 * Call the configured chat completions endpoint. Never logs the API key or the prompt.
 * Maps provider problems to clear 501/502 errors so callers can show useful messages.
 */
export async function callAi(db: DB, userId: string, messages: ChatMessage[], opts: AiCallOptions = {}): Promise<string> {
  const cfg = requireAiConfig(db, userId);
  const timeoutMs = opts.timeoutMs ?? (Number(process.env.AI_TIMEOUT_MS) || 30_000);
  let resp: Response;
  try {
    resp = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 700,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new HttpError(502, 'The AI service took too long to answer. Try again in a moment.');
    }
    throw new HttpError(502, 'Cannot reach the AI service. Check the endpoint in Settings or try again later.');
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    if (resp.status === 429) throw new HttpError(502, 'The AI service is rate-limiting requests. Wait a moment and try again.');
    if (resp.status === 401 || resp.status === 403) throw new HttpError(502, 'The AI service rejected the API key. Check the AI helper settings.');
    throw new HttpError(502, `AI endpoint answered ${resp.status}${errText ? `: ${errText.slice(0, 180)}` : ''}`);
  }
  let data: { choices?: { message?: { content?: string } }[] };
  try {
    data = (await resp.json()) as typeof data;
  } catch {
    throw new HttpError(502, 'The AI service returned a response that is not valid JSON.');
  }
  const text = data.choices?.[0]?.message?.content?.trim() ?? '';
  if (!text) throw new HttpError(502, 'The AI service returned an empty answer.');
  return text;
}

/** Extract a JSON object/array from a model reply (tolerates code fences and short prose around it). */
export function parseAiJson<T = unknown>(text: string): T {
  let cleaned = text.trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cleaned = fence[1].trim();
  const firstObj = cleaned.indexOf('{');
  const firstArr = cleaned.indexOf('[');
  let start = -1;
  let open = '';
  let close = '';
  if (firstArr >= 0 && (firstObj < 0 || firstArr < firstObj)) { start = firstArr; open = '['; close = ']'; }
  else if (firstObj >= 0) { start = firstObj; open = '{'; close = '}'; }
  if (start < 0) throw new HttpError(502, 'The AI returned an invalid response. Try again.');
  const end = cleaned.lastIndexOf(close);
  if (end <= start) throw new HttpError(502, 'The AI returned an invalid response. Try again.');
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    throw new HttpError(502, 'The AI returned an invalid response. Try again.');
  }
}

/** Privacy and AI feature preferences (stored under settings key `aiPrivacy`). */
export interface AiPrivacy {
  excludedModules: string[];
  journalFollowups: boolean;
  journalIdeas: boolean;
}

export const CONTEXT_MODULES = [
  'journal', 'notes', 'projects', 'tasks', 'goals', 'habits', 'memories', 'books', 'people', 'achievements', 'time', 'wishlist',
] as const;

export type ContextModule = (typeof CONTEXT_MODULES)[number];

export const DEFAULT_AI_PRIVACY: AiPrivacy = {
  excludedModules: [],
  journalFollowups: true,
  journalIdeas: true,
};

export function aiPrivacy(db: DB, userId: string): AiPrivacy {
  const raw = getSetting<Partial<AiPrivacy>>(db, userId, 'aiPrivacy');
  const excluded = Array.isArray(raw.excludedModules)
    ? raw.excludedModules.filter((m): m is string => typeof m === 'string' && (CONTEXT_MODULES as readonly string[]).includes(m))
    : [];
  return {
    excludedModules: excluded,
    journalFollowups: raw.journalFollowups !== false,
    journalIdeas: raw.journalIdeas !== false,
  };
}

export function allowedModules(db: DB, userId: string): ContextModule[] {
  const excluded = new Set(aiPrivacy(db, userId).excludedModules);
  return CONTEXT_MODULES.filter((m) => !excluded.has(m));
}

/** Request helper for status endpoints: never includes the key. */
export function aiStatusPayload(db: DB, userId: string, _req?: Request) {
  const cfg = aiConfig(db, userId);
  const privacy = aiPrivacy(db, userId);
  return {
    available: !!cfg,
    model: cfg?.model ?? null,
    privacy,
    modules: CONTEXT_MODULES,
  };
}
