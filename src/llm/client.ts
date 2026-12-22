import type { LlmConfig } from "../types/index.js";

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface LlmClientOptions {
  timeoutMs?: number;
  retries?: number;
}

function buildChatCompletionsUrl(baseUrl?: string): string {
  const root = (baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  if (root.endsWith("/chat/completions")) return root;
  return `${root}/chat/completions`;
}

export function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function callLlmJson<T>(
  config: LlmConfig,
  messages: ChatMessage[],
  options: LlmClientOptions = {},
): Promise<T> {
  const apiKey = process.env[config.apiKeyEnv];
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      `Missing LLM API key. Please set environment variable "${config.apiKeyEnv}".`,
    );
  }

  const url = buildChatCompletionsUrl(config.baseUrl);
  const timeoutMs = options.timeoutMs ?? 45_000;
  const maxAttempts = (options.retries ?? 1) + 1;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          temperature: 0,
          response_format: { type: "json_object" },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new Error(`LLM HTTP ${response.status}: ${body.slice(0, 300)}`);
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error("LLM returned an empty message content.");
      }
      return JSON.parse(extractJsonObject(content)) as T;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
