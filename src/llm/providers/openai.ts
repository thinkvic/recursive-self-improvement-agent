import type {
  CompletionParams,
  CompletionResult,
  LLMProvider,
  ProviderConfig,
} from "../types.js";

/**
 * OpenAI provider via the Chat Completions REST API (no SDK dependency).
 * Also works with any OpenAI-compatible endpoint by setting `baseURL`.
 */
export class OpenAIProvider implements LLMProvider {
  readonly name = "openai";
  readonly defaultModel: string;
  private readonly apiKey: string;
  private readonly baseURL: string;

  constructor(config: ProviderConfig) {
    if (!config.apiKey) throw new Error("OpenAIProvider: apiKey is required");
    this.apiKey = config.apiKey;
    this.baseURL = config.baseURL ?? "https://api.openai.com/v1";
    this.defaultModel = config.model ?? "gpt-4o-mini";
  }

  async complete(params: CompletionParams): Promise<CompletionResult> {
    const model = params.model ?? this.defaultModel;
    const res = await fetch(`${this.baseURL}/chat/completions`, {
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
        `OpenAIProvider: ${res.status} ${res.statusText} — ${await res.text()}`,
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
