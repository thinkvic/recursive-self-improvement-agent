import type { LLMProvider, ProviderConfig } from "./types.js";
import { OpenAIProvider } from "./providers/openai.js";
import { GoogleProvider } from "./providers/google.js";
import { MinimaxProvider } from "./providers/minimax.js";

/** A factory that turns config into a provider instance. */
export type ProviderFactory = (config: ProviderConfig) => LLMProvider;

/**
 * Central, extensible registry of providers. To add a new provider in any
 * project, just `register("name", (cfg) => new MyProvider(cfg))` — no changes
 * to the rest of the codebase. This is the "plug and play" seam.
 */
const registry = new Map<string, ProviderFactory>();

export function register(name: string, factory: ProviderFactory): void {
  registry.set(name.toLowerCase(), factory);
}

export function listProviders(): string[] {
  return [...registry.keys()];
}

/** Instantiate a provider by name. Throws if it is not registered. */
export function createProvider(
  name: string,
  config: ProviderConfig,
): LLMProvider {
  const factory = registry.get(name.toLowerCase());
  if (!factory) {
    throw new Error(
      `Unknown provider "${name}". Registered: ${listProviders().join(", ") || "(none)"}`,
    );
  }
  return factory(config);
}

// Built-in providers. Remove/extend freely when reusing this module.
register("openai", (cfg) => new OpenAIProvider(cfg));
register("google", (cfg) => new GoogleProvider(cfg));
register("minimax", (cfg) => new MinimaxProvider(cfg));
