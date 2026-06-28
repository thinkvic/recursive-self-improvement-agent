import type { LLMProvider, Message } from "../llm/index.js";

export interface RefineConfig {
  /** The goal the system is trying to achieve / optimize toward. */
  task: string;
  /** Max improvement iterations. */
  maxIterations?: number;
  /** Stop early once the critic score reaches this threshold (0–10). */
  targetScore?: number;
  /** Optional callback fired after every iteration for logging/streaming. */
  onStep?: (step: RefineStep) => void;
}

export interface RefineStep {
  iteration: number;
  candidate: string;
  critique: string;
  score: number;
}

export interface RefineResult {
  best: string;
  score: number;
  iterations: RefineStep[];
}

/**
 * Iterative solution refiner (generate → critique → refine).
 *
 * NOTE: This improves the *output* for a single task — it does NOT change its
 * own prompts or persist anything between runs. For genuine self-improvement
 * (the agent rewriting its own system prompt), see `PromptOptimizer`.
 *
 * The refinement cycle:
 *   1. GENERATE  — produce a candidate solution.
 *   2. CRITIQUE  — the model critiques its own output and scores it.
 *   3. REFINE    — feed the critique back in to produce a better candidate.
 *   4. Repeat until the score plateaus, hits the target, or runs out of budget.
 *
 * The model provider is fully swappable — this loop only depends on the
 * `LLMProvider` interface, never on a concrete vendor.
 */
export class SolutionRefiner {
  constructor(private readonly llm: LLMProvider) {}

  async run(config: RefineConfig): Promise<RefineResult> {
    const maxIterations = config.maxIterations ?? 5;
    const targetScore = config.targetScore ?? 9;
    const steps: RefineStep[] = [];

    let candidate = await this.generate(config.task);

    for (let i = 1; i <= maxIterations; i++) {
      const { critique, score } = await this.critique(config.task, candidate);
      const step: RefineStep = { iteration: i, candidate, critique, score };
      steps.push(step);
      config.onStep?.(step);

      if (score >= targetScore) break;
      if (i < maxIterations) {
        candidate = await this.refine(config.task, candidate, critique);
      }
    }

    const best = steps.reduce((a, b) => (b.score > a.score ? b : a));
    return { best: best.candidate, score: best.score, iterations: steps };
  }

  private async ask(messages: Message[]): Promise<string> {
    const { text } = await this.llm.complete({ messages, temperature: 0.7 });
    return text.trim();
  }

  private generate(task: string): Promise<string> {
    return this.ask([
      {
        role: "system",
        content:
          "You are an expert problem solver. Produce the best possible solution to the task. Be concrete and complete.",
      },
      { role: "user", content: task },
    ]);
  }

  private async critique(
    task: string,
    candidate: string,
  ): Promise<{ critique: string; score: number }> {
    const raw = await this.ask([
      {
        role: "system",
        content:
          "You are a rigorous critic. Evaluate the candidate solution against the task. " +
          "Identify concrete weaknesses and improvements. " +
          'Respond as strict JSON: {"score": <0-10 number>, "critique": "<text>"}.',
      },
      {
        role: "user",
        content: `TASK:\n${task}\n\nCANDIDATE:\n${candidate}`,
      },
    ]);
    return parseCritique(raw);
  }

  private refine(
    task: string,
    candidate: string,
    critique: string,
  ): Promise<string> {
    return this.ask([
      {
        role: "system",
        content:
          "You improve solutions. Apply the critique to produce a strictly better solution. " +
          "Output only the improved solution.",
      },
      {
        role: "user",
        content: `TASK:\n${task}\n\nPREVIOUS SOLUTION:\n${candidate}\n\nCRITIQUE:\n${critique}`,
      },
    ]);
  }
}

/** Tolerant parser for the critic's JSON (models sometimes wrap it in prose). */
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
  // Fallback: pull the first number we can find as the score.
  const num = raw.match(/\b(10|\d(?:\.\d+)?)\b/);
  return { critique: raw, score: num ? clamp(Number(num[1]), 0, 10) : 0 };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
