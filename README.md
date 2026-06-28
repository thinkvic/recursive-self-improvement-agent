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
    rsi.ts              # RSIEngine: the recursive self-improvement loop
  index.ts              # CLI entry
```

## Run

```bash
pnpm install
cp .env.example .env    # fill in LLM_PROVIDER + LLM_API_KEY
pnpm dev "Design a rate limiter"
```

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

## How the RSI loop works

1. **Generate** an initial solution.
2. **Critique** it — the model scores its own output (0–10) as JSON.
3. **Refine** using the critique.
4. Repeat until the target score, a plateau, or the iteration budget.

The loop depends only on the `LLMProvider` interface, so the model is fully swappable.
