/**
 * Provider-agnostic LLM types.
 *
 * This module is intentionally framework-free and self-contained so it can be
 * copied/published as a standalone package and reused across projects.
 */

export type Role = "system" | "user" | "assistant";

export interface Message {
  role: Role;
  content: string;
}

export interface CompletionParams {
  messages: Message[];
  /** Provider-specific model id. Falls back to the provider's default if omitted. */
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** Abort signal for cancellation / timeouts. */
  signal?: AbortSignal;
}

export interface Usage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface CompletionResult {
  text: string;
  model: string;
  provider: string;
  usage?: Usage;
  /** Raw provider response for debugging / advanced use. */
  raw?: unknown;
}

/**
 * The single contract every provider must implement.
 * Keep this surface minimal so swapping providers is trivial.
 */
export interface LLMProvider {
  readonly name: string;
  readonly defaultModel: string;
  complete(params: CompletionParams): Promise<CompletionResult>;
}

export interface ProviderConfig {
  apiKey: string;
  /** Override the base URL (useful for proxies / gateways). */
  baseURL?: string;
  /** Default model when a request does not specify one. */
  model?: string;
}
