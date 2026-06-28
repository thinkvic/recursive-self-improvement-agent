import type { LLMProvider, Message } from "../llm/index.js";
import { readFile } from "node:fs/promises";

/**
 * A coding-focused agent whose behaviour is entirely driven by the system
 * prompt stored in `promptFilePath`.  The PromptOptimizer rewrites that file;
 * calling `reload()` makes the live agent pick up the improved prompt without
 * restarting the process.
 */
export class CodingAgent {
  private systemPrompt: string | null = null;

  constructor(
    private readonly llm: LLMProvider,
    readonly promptFilePath: string,
  ) {}

  /** Load (or reload) the system prompt from disk. */
  async reload(): Promise<void> {
    this.systemPrompt = await readFile(this.promptFilePath, "utf8");
  }

  /** Run a user message through the agent. Calls reload() automatically if
   *  the prompt has not been loaded yet. */
  async ask(userMessage: string): Promise<string> {
    if (!this.systemPrompt) await this.reload();
    const messages: Message[] = [
      { role: "system", content: this.systemPrompt! },
      { role: "user", content: userMessage },
    ];
    const { text } = await this.llm.complete({ messages, temperature: 0.3 });
    return text.trim();
  }

  /** Return the currently loaded system prompt (null if not loaded yet). */
  get currentPrompt(): string | null {
    return this.systemPrompt;
  }
}
