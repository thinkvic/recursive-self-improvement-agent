import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { LLMProvider, Message } from "../llm/index.js";

// ---------------------------------------------------------------------------
// Benchmark tasks the candidate prompt is tested against every iteration.
// Keep this small — each iteration runs all tasks + a judge call.
// ---------------------------------------------------------------------------
const BENCHMARK_TASKS: readonly string[] = [
  // Correctness: algorithmic implementation
  "Write a TypeScript function `isPalindrome(s: string): boolean` that returns true if the input is a palindrome (case-insensitive, ignoring non-alphanumeric characters). Include a one-sentence explanation of your approach.",

  // Debugging: spot and fix the bug
  "Debug the following JavaScript and explain the fix:\n```js\nfunction factorial(n) {\n  if (n === 0) return 0;\n  return n * factorial(n - 1);\n}\n```",

  // Refactoring: readability + documentation
  "Refactor this for readability and add a JSDoc comment:\n```js\nconst f = (arr) => arr.filter(x => x % 2 === 0).map(x => x * x).reduce((a, b) => a + b, 0);\n```",
];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface PromptOptimizerConfig {
  /** Path to the living prompt file. Created/overwritten on each improvement. */
  promptFilePath: string;
  /** Maximum number of improve→evaluate cycles. Default: 4. */
  maxIterations?: number;
  /** Stop early once the aggregate score reaches this value (0–10). Default: 8.5. */
  targetScore?: number;
  /** Called after each evaluate step so callers can stream progress. */
  onStep?: (step: PromptOptimizerStep) => void;
}

export interface PromptOptimizerStep {
  iteration: number;
  score: number;
  critique: string;
  /** The candidate prompt that produced this score. */
  prompt: string;
}

export interface PromptOptimizerResult {
  bestPrompt: string;
  score: number;
  steps: PromptOptimizerStep[];
}

// ---------------------------------------------------------------------------
// PromptOptimizer
// ---------------------------------------------------------------------------
/**
 * Recursive self-improvement loop where the *thing being improved is the
 * coding agent's own system prompt*.
 *
 * Cycle:
 *   1. LOAD or BOOTSTRAP — read the prompt from disk; if missing, ask the LLM
 *      to generate a starter prompt.
 *   2. EVALUATE — run the candidate prompt against BENCHMARK_TASKS and judge
 *      the responses (low temperature to keep scoring stable).
 *   3. IMPROVE — feed the critique back in to generate a better prompt.
 *   4. PERSIST — write the best-seen prompt to disk immediately so the coding
 *      agent always reflects the latest improvement even mid-run.
 *   5. Repeat until score ≥ targetScore, budget exhausted, or plateau.
 */
export class PromptOptimizer {
  constructor(private readonly llm: LLMProvider) {}

  async run(config: PromptOptimizerConfig): Promise<PromptOptimizerResult> {
    const maxIterations = config.maxIterations ?? 4;
    const targetScore = config.targetScore ?? 8.5;
    const steps: PromptOptimizerStep[] = [];

    let candidate = await this.loadOrBootstrap(config.promptFilePath);
    let bestPrompt = candidate;
    let bestScore = -Infinity;

    for (let i = 1; i <= maxIterations; i++) {
      const { critique, score } = await this.evaluate(candidate);
      const step: PromptOptimizerStep = { iteration: i, score, critique, prompt: candidate };
      steps.push(step);
      config.onStep?.(step);

      if (score > bestScore) {
        bestScore = score;
        bestPrompt = candidate;
        // Persist best-seen prompt immediately — the agent is already better.
        await this.persist(config.promptFilePath, bestPrompt);
      }

      if (score >= targetScore) break;
      if (i < maxIterations) {
        candidate = await this.improve(candidate, critique);
      }
    }

    return { bestPrompt, score: bestScore, steps };
  }

  // --------------------------------------------------------------------------
  // Private helpers
  // --------------------------------------------------------------------------

  private async loadOrBootstrap(filePath: string): Promise<string> {
    try {
      const text = await readFile(filePath, "utf8");
      if (text.trim()) return text.trim();
    } catch {
      /* file doesn't exist yet — fall through to bootstrap */
    }
    // Generate an initial prompt from scratch.
    return this.ask(
      [
        {
          role: "system",
          content:
            "You are an expert prompt engineer specialising in AI coding assistants.",
        },
        {
          role: "user",
          content:
            "Write a system prompt for a coding agent. It must excel at: " +
            "writing correct, idiomatic code; explaining code clearly; " +
            "debugging with root-cause analysis; and following best practices " +
            "(error handling, edge cases, naming). Output only the system prompt — " +
            "no commentary, no markdown fencing.",
        },
      ],
      0.7,
    );
  }

  /**
   * Run the candidate prompt against all benchmark tasks in parallel, then
   * ask a low-temperature judge to score the aggregate result.
   */
  private async evaluate(
    candidatePrompt: string,
  ): Promise<{ critique: string; score: number }> {
    const responses = await Promise.all(
      BENCHMARK_TASKS.map((task) =>
        this.ask(
          [
            { role: "system", content: candidatePrompt },
            { role: "user", content: task },
          ],
          0.3,
        ),
      ),
    );

    const evidence = BENCHMARK_TASKS.map(
      (task, i) =>
        `### BENCHMARK ${i + 1}\nTASK: ${task}\n\nAGENT RESPONSE:\n${responses[i]}`,
    ).join("\n\n---\n\n");

    const raw = await this.ask(
      [
        {
          role: "system",
          content:
            "You are a rigorous code-quality judge. Evaluate a coding agent's system prompt " +
            "based on how well its responses handle the benchmark tasks below. " +
            "Score from 0 (terrible) to 10 (exceptional). Be harsh — 9+ requires near-perfect " +
            "correctness, clarity, and depth across ALL tasks. " +
            "Identify concrete, actionable weaknesses in the prompt that caused any shortcomings. " +
            'Reply ONLY as strict JSON (no prose outside): {"score": <number>, "critique": "<text>"}',
        },
        {
          role: "user",
          content: `CANDIDATE SYSTEM PROMPT:\n${candidatePrompt}\n\n${evidence}`,
        },
      ],
      0.1, // Very low temp for stable, deterministic scoring
    );

    return parseCritique(raw);
  }

  /** Generate an improved prompt by applying the critique. */
  private improve(currentPrompt: string, critique: string): Promise<string> {
    return this.ask(
      [
        {
          role: "system",
          content:
            "You are an expert prompt engineer. Your job is to improve a coding agent's system " +
            "prompt based on specific critique. The improved prompt must be a complete, standalone " +
            "system prompt — not a diff, not commentary, not markdown fencing. Just the prompt.",
        },
        {
          role: "user",
          content:
            `CURRENT SYSTEM PROMPT:\n${currentPrompt}\n\n` +
            `CRITIQUE (specific weaknesses to fix):\n${critique}`,
        },
      ],
      0.5,
    );
  }

  private async persist(filePath: string, content: string): Promise<void> {
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, content, "utf8");
  }

  private async ask(messages: Message[], temperature: number): Promise<string> {
    const { text } = await this.llm.complete({ messages, temperature });
    return text.trim();
  }
}

// ---------------------------------------------------------------------------
// Tolerant JSON parser (models sometimes wrap JSON in prose/backticks)
// ---------------------------------------------------------------------------
function parseCritique(raw: string): { critique: string; score: number } {
  const match = raw.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const obj = JSON.parse(match[0]);
      const score = Number(obj.score);
      return {
        critique: String(obj.critique ?? raw),
        score: Number.isFinite(score) ? clamp(score, 0, 10) : 0,
      };
    } catch {
      /* fall through */
    }
  }
  const num = raw.match(/\b(10|\d(?:\.\d+)?)\b/);
  return { critique: raw, score: num ? clamp(Number(num[1]), 0, 10) : 0 };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
