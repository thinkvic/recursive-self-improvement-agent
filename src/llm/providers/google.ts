import type {
  CompletionParams,
  CompletionResult,
  LLMProvider,
  Message,
  ProviderConfig,
} from "../types.js";

/**
 * Google Gemini provider via the Generative Language REST API (no SDK).
 */
export class GoogleProvider implements LLMProvider {
  readonly name = "google";
  readonly defaultModel: string;
  private readonly apiKey: string;
  private readonly baseURL: string;

  constructor(config: ProviderConfig) {
    if (!config.apiKey) throw new Error("GoogleProvider: apiKey is required");
    this.apiKey = config.apiKey;
    this.baseURL =
      config.baseURL ?? "https://generativelanguage.googleapis.com/v1beta";
    this.defaultModel = config.model ?? "gemini-1.5-flash";
  }

  async complete(params: CompletionParams): Promise<CompletionResult> {
    const model = params.model ?? this.defaultModel;

    // Gemini separates the system prompt from the conversation contents.
    const systemText = params.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n");

    const contents = params.messages
      .filter((m) => m.role !== "system")
      .map((m: Message) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const res = await fetch(
      `${this.baseURL}/models/${model}:generateContent?key=${this.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          ...(systemText
            ? { systemInstruction: { parts: [{ text: systemText }] } }
            : {}),
          generationConfig: {
            temperature: params.temperature ?? 0.7,
            maxOutputTokens: params.maxTokens,
          },
        }),
        signal: params.signal,
      },
    );

    if (!res.ok) {
      throw new Error(
        `GoogleProvider: ${res.status} ${res.statusText} — ${await res.text()}`,
      );
    }

    const data: any = await res.json();
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p: any) => p.text)
        .join("") ?? "";

    return {
      text,
      model,
      provider: this.name,
      usage: {
        promptTokens: data.usageMetadata?.promptTokenCount,
        completionTokens: data.usageMetadata?.candidatesTokenCount,
        totalTokens: data.usageMetadata?.totalTokenCount,
      },
      raw: data,
    };
  }
}
