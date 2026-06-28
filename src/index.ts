import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { providerFromEnv, listProviders } from "./llm/index.js";
import { SolutionRefiner } from "./core/solution-refiner.js";
import { PromptOptimizer } from "./core/prompt-optimizer.js";
import { CodingAgent } from "./core/coding-agent.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROMPT_FILE = join(__dirname, "..", "data", "coding-agent-prompt.md");

// ---------------------------------------------------------------------------
// CLI entry point
//
//   # Run the standard RSI loop on an arbitrary task:
//   npx tsx src/index.ts "Write a function that merges two sorted arrays"
//
//   # Run the prompt self-improvement loop (coding agent improves its own prompt):
//   npx tsx src/index.ts --improve-prompt
//
//   # Chat with the coding agent (uses the living prompt from data/):
//   npx tsx src/index.ts --chat "Explain how async/await works in JS"
// ---------------------------------------------------------------------------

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

const args = process.argv.slice(2);
const mode = args[0];

console.log(`Provider: ${llm.name} (${llm.defaultModel})\n`);

// ---------------------------------------------------------------------------
// Mode: --improve-prompt  (recursive self-improvement of the coding agent)
// ---------------------------------------------------------------------------
if (mode === "--improve-prompt") {
  console.log("🔄  Mode: Prompt Self-Improvement");
  console.log(`📄  Living prompt: ${PROMPT_FILE}`);
  console.log("     The agent will run benchmark tasks and iteratively improve its own system prompt.\n");

  const optimizer = new PromptOptimizer(llm);
  const result = await optimizer.run({
    promptFilePath: PROMPT_FILE,
    maxIterations: 4,
    targetScore: 8.5,
    onStep: (s) => {
      console.log(`— iteration ${s.iteration}: score ${s.score.toFixed(1)}/10`);
      console.log(`  critique: ${s.critique.slice(0, 200)}${s.critique.length > 200 ? "…" : ""}\n`);
    },
  });

  console.log(`\n✅  Best score: ${result.score.toFixed(1)}/10`);
  console.log(`📝  Improved prompt written to: ${PROMPT_FILE}`);
  console.log("\nRun --chat to try the improved coding agent.");

// ---------------------------------------------------------------------------
// Mode: --chat <question>  (use the (possibly improved) coding agent)
// ---------------------------------------------------------------------------
} else if (mode === "--chat") {
  const question = args.slice(1).join(" ") || "What is the time complexity of quicksort?";
  console.log("💬  Mode: Coding Agent Chat");
  console.log(`📄  Loading prompt from: ${PROMPT_FILE}`);
  console.log(`❓  Question: ${question}\n`);

  const agent = new CodingAgent(llm, PROMPT_FILE);
  const answer = await agent.ask(question);

  console.log("Agent:\n");
  console.log(answer);

// ---------------------------------------------------------------------------
// Mode: default RSI loop on an arbitrary task
// ---------------------------------------------------------------------------
} else {
  const task =
    args.join(" ") ||
    "Write a concise function that returns the nth Fibonacci number efficiently.";

  console.log("🔁  Mode: Solution Refinement");
  console.log(`📋  Task: ${task}\n`);

  const refiner = new SolutionRefiner(llm);
  const result = await refiner.run({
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
