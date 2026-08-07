import path from "node:path";
import type { z } from "zod";
import { DiskCache, sha256 } from "../cache.js";
import { CACHE_DIR } from "../paths.js";
import type { LLMBackend } from "./backend.js";

export interface AIParser<T> {
  name: string;
  /** Bump to invalidate cached results for this parser. */
  version: number;
  schema: z.ZodType<T>;
  buildPrompt(listingText: string): string;
}

export interface ParserRunResult<T> {
  value: T | null;
  fromCache: boolean;
  retried: boolean;
  error?: string;
}

const MODEL = "claude-haiku-4-5";

/** Strip markdown fences and take the outermost {...} object. */
export function extractJsonObject(raw: string): string | null {
  const cleaned = raw.replace(/```(?:json)?/gi, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  return cleaned.slice(start, end + 1);
}

const caches = new Map<string, DiskCache>();
function cacheFor(parserName: string): DiskCache {
  let c = caches.get(parserName);
  if (!c) {
    c = new DiskCache(path.join(CACHE_DIR, "llm", parserName));
    caches.set(parserName, c);
  }
  return c;
}

export async function runParser<T>(
  parser: AIParser<T>,
  listingText: string,
  backend: LLMBackend,
): Promise<ParserRunResult<T>> {
  const cache = cacheFor(parser.name);
  const key = sha256(`${parser.name}:v${parser.version}:${sha256(listingText)}`);

  const cached = cache.get<T>(key);
  if (cached !== undefined) {
    const parsed = parser.schema.safeParse(cached);
    if (parsed.success) {
      return { value: parsed.data, fromCache: true, retried: false };
    }
  }

  const basePrompt = parser.buildPrompt(listingText);
  let lastError = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt =
      attempt === 0
        ? basePrompt
        : `${basePrompt}\n\nПредыдущий ответ был невалиден: ${lastError.slice(0, 400)}\nВыведи ТОЛЬКО один JSON-объект по схеме, без пояснений и без markdown.`;

    let raw: string;
    try {
      raw = await backend.complete({ prompt, model: MODEL });
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      continue;
    }

    const jsonText = extractJsonObject(raw);
    if (!jsonText) {
      lastError = `no JSON object in output: ${raw.slice(0, 200)}`;
      continue;
    }

    let value: unknown;
    try {
      value = JSON.parse(jsonText);
    } catch (err) {
      lastError = `JSON.parse failed: ${err instanceof Error ? err.message : err}`;
      continue;
    }

    const parsed = parser.schema.safeParse(value);
    if (!parsed.success) {
      lastError = `schema mismatch: ${parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`;
      continue;
    }

    cache.set(key, parsed.data);
    return { value: parsed.data, fromCache: false, retried: attempt > 0 };
  }

  return { value: null, fromCache: false, retried: true, error: lastError };
}
