# rsi — Minimal Recursive Self-Improvement

A tiny TypeScript project: a self-improvement loop (generate → critique → refine)
on top of a **swappable, plug-and-play LLM provider layer**. No vendor SDKs — just
`fetch` + simple loops.

## Layout

```
src/
  llm/                  # ← reusable, drop into any project
    types.ts            # LLMProvider contract (the only thing the app depends on)
    registry.ts         # register/createProvider — the swap seam
    index.ts            # public API + providerFromEnv()
    providers/
      openai.ts
      google.ts
      minimax.ts
  core/
    solution-refiner.ts # SolutionRefiner: iterative output refinement (generate→critique→refine)
    prompt-optimizer.ts # PromptOptimizer: the agent rewrites its own system prompt
    coding-agent.ts     # CodingAgent: driven by the living prompt in data/
  index.ts              # CLI entry
data/
  coding-agent-prompt.md # the "living" system prompt — rewritten by --improve-prompt
```

## Run

```bash
pnpm install
cp .env.example .env    # fill in LLM_PROVIDER + LLM_API_KEY
```

### CLI modes

```bash
# 1. Solution refinement — improve the OUTPUT for a single task (default mode)
pnpm dev "Design a rate limiter"

# 2. Prompt self-improvement — the agent benchmarks and rewrites its OWN prompt
pnpm dev --improve-prompt

# 3. Chat — talk to the coding agent using the (possibly improved) living prompt
pnpm dev --chat "Explain how closures work in JS"
```

| Mode | Improves | Persists? | Recursive? |
|---|---|---|---|
| _(default)_ `SolutionRefiner` | the answer to one task | ❌ fresh each run | ❌ prompts fixed |
| `--improve-prompt` `PromptOptimizer` | the agent's own system prompt | ✅ writes `data/coding-agent-prompt.md` | ✅ next run builds on the last |
| `--chat` `CodingAgent` | — (consumes the living prompt) | reads `data/` | — |

> The real self-improvement loop is `--improve-prompt`: it runs the candidate
> prompt against built-in benchmark tasks, has a low-temperature judge score the
> responses, applies the critique, and persists the best prompt to disk. Each
> subsequent run bootstraps from the already-improved prompt.

## Swapping providers

Change one env var:

```bash
LLM_PROVIDER=openai     # or: google | minimax
```

## Reuse the LLM layer elsewhere (plug & play)

Copy `src/llm/` into any project:

```ts
import { createProvider } from "./llm";

const llm = createProvider("google", { apiKey: process.env.KEY! });
const { text } = await llm.complete({
  messages: [{ role: "user", content: "Hello" }],
});
```

Add a brand-new provider without touching anything else:

```ts
import { register, type LLMProvider } from "./llm";

register("anthropic", (cfg) => new MyAnthropicProvider(cfg));
```

## How the loops work

**`SolutionRefiner`** (default mode) — improves one answer:

1. **Generate** an initial solution.
2. **Critique** it — the model scores its own output (0–10) as JSON.
3. **Refine** using the critique.
4. Repeat until the target score, a plateau, or the iteration budget.

**`PromptOptimizer`** (`--improve-prompt`) — improves the agent itself:

1. **Load or bootstrap** the system prompt from `data/coding-agent-prompt.md`.
2. **Evaluate** — run the prompt against benchmark tasks; a low-temp judge scores the responses.
3. **Improve** — apply the critique to produce a better prompt.
4. **Persist** the best-seen prompt to disk, then repeat.

Both loops depend only on the `LLMProvider` interface, so the model is fully swappable.
