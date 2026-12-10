import { register } from "node:module";
import nextEnv from "@next/env";
import { z } from "zod";

// The CLI is already running in Node. Skip Next's marker only for this module.
const inferenceModule = new URL("../src/lib/inference/server.ts", import.meta.url).href;
const hook = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only" && context.parentURL === ${JSON.stringify(inferenceModule)}) {
    return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(hook)}`, import.meta.url);

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const { createInferenceClient, InferenceError } = await import(inferenceModule);

try {
  const { data, usage } = await createInferenceClient().generateJsonWithUsage(
    {
      instructions: "Write one accurate sentence for a school science glossary.",
      prompt: "Explain what evaporation is. Use the term Evaporation.",
      maxTokens: 96,
    },
    z.strictObject({ term: z.literal("Evaporation"), definition: z.string().min(1).max(180) }),
  );
  const report = JSON.stringify({
    model: process.env.FIREWORKS_MODEL?.trim(),
    validation: "passed",
    output: data,
    usage: usage ?? null,
  }, null, 2);
  const key = process.env.FIREWORKS_API_KEY?.trim();
  console.log(key ? report.replaceAll(key, "[redacted]") : report);
} catch (error) {
  console.error(JSON.stringify(error instanceof InferenceError ? {
    error: error.message,
    status: error.status,
    transportCode: error.transportCode,
  } : { error: "Unexpected smoke-test failure." }));
  process.exitCode = 1;
}
