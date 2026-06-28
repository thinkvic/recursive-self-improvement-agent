import { providerFromEnv, listProviders } from "./llm/index.js";
import { RSIEngine } from "./core/rsi.js";

async function main() {
  const task =
    process.argv.slice(2).join(" ") ||
    "Write a concise function that returns the nth Fibonacci number efficiently.";

  let llm;
  try {
    llm = providerFromEnv();
  } catch (err) {
    console.error(`\n[config] ${(err as Error).message}`);
    console.error(`Available providers: ${listProviders().join(", ")}`);
    console.error(
      "\nSet in .env:\n  LLM_PROVIDER=openai|google|minimax\n  LLM_API_KEY=sk-...\n  LLM_MODEL=(optional)\n",
    );
    process.exit(1);
  }

  console.log(`Provider: ${llm.name} (${llm.defaultModel})`);
  console.log(`Task: ${task}\n`);

  const engine = new RSIEngine(llm);
  const result = await engine.run({
    task,
    maxIterations: 4,
    targetScore: 9,
    onStep: (s) =>
      console.log(`— iteration ${s.iteration}: score ${s.score}/10`),
  });

  console.log(`\nBest score: ${result.score}/10`);
  console.log("Best solution:\n");
  console.log(result.best);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
