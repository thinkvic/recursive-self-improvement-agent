/**
 * Public surface of the swappable LLM module.
 *
 * Reuse in another project: copy the `src/llm` folder, then:
 *
 *   import { createProvider } from "./llm";
 *   const llm = createProvider(process.env.LLM_PROVIDER!, {
 *     apiKey: process.env.LLM_API_KEY!,
 *   });
 *   const { text } = await llm.complete({ messages: [...] });
 */
export * from "./types.js";
export * from "./registry.js";
export { OpenAIProvider } from "./providers/openai.js";
export { GoogleProvider } from "./providers/google.js";
export { MinimaxProvider } from "./providers/minimax.js";

import { createProvider } from "./registry.js";
import type { LLMProvider } from "./types.js";

/**
 * Convenience: build a provider purely from environment variables.
 *   LLM_PROVIDER=openai|google|minimax
 *   LLM_API_KEY=...
 *   LLM_MODEL=...        (optional)
 *   LLM_BASE_URL=...     (optional)
 */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env): LLMProvider {
  const name = env.LLM_PROVIDER;
  const apiKey = env.LLM_API_KEY;
  if (!name) throw new Error("LLM_PROVIDER is not set");
  if (!apiKey) throw new Error("LLM_API_KEY is not set");
  return createProvider(name, {
    apiKey,
    model: env.LLM_MODEL,
    baseURL: env.LLM_BASE_URL,
  });
}
