import type {
  CompletionParams,
  CompletionResult,
  LLMProvider,
  ProviderConfig,
} from "../types.js";

/**
 * MiniMax provider. MiniMax exposes an OpenAI-compatible chat completions
 * endpoint, so the shape mirrors the OpenAI provider.
 */
export class MinimaxProvider implements LLMProvider {
  readonly name = "minimax";
  readonly defaultModel: string;
  private readonly apiKey: string;
  private readonly baseURL: string;

  constructor(config: ProviderConfig) {
    if (!config.apiKey) throw new Error("MinimaxProvider: apiKey is required");
    this.apiKey = config.apiKey;
    this.baseURL = config.baseURL ?? "https://api.minimax.io/v1";
    this.defaultModel = config.model ?? "MiniMax-Text-01";
  }

  async complete(params: CompletionParams): Promise<CompletionResult> {
    const model = params.model ?? this.defaultModel;
    const res = await fetch(`${this.baseURL}/text/chatcompletion_v2`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: params.messages,
        temperature: params.temperature ?? 0.7,
        max_tokens: params.maxTokens,
      }),
      signal: params.signal,
    });

    if (!res.ok) {
      throw new Error(
        `MinimaxProvider: ${res.status} ${res.statusText} — ${await res.text()}`,
      );
    }

    const data: any = await res.json();
    return {
      text: data.choices?.[0]?.message?.content ?? "",
      model,
      provider: this.name,
      usage: {
        promptTokens: data.usage?.prompt_tokens,
        completionTokens: data.usage?.completion_tokens,
        totalTokens: data.usage?.total_tokens,
      },
      raw: data,
    };
  }
}
