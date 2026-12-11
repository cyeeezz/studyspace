import "server-only";

import OpenAI from "openai";
import { z } from "zod";

const configurationSchema = z.object({
  apiKey: z.string().trim().regex(/^\S+$/),
  model: z.string().trim().regex(/^accounts\/[\w-]+\/models\/[\w.-]+$/),
});

const requestSchema = z.object({
  prompt: z.string().trim().min(1).max(32_000),
  instructions: z.string().trim().min(1).max(8_000).optional(),
  maxTokens: z.number().int().min(1).max(4096).default(1024),
  // Limits model "thinking" so more of the output budget goes to the answer. Valid values are model-specific:
  // GLM-5.3 models are thinking-only and reject "none" but accept "low".
  reasoningEffort: z.enum(["none", "low"]).optional(),
});

type GenerationRequest = z.input<typeof requestSchema>;
type ResponseFormat = OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming["response_format"];
type InferenceFailure = "configuration" | "request" | "unavailable" | "timeout" | "connection" | "authentication" | "provider_access" | "rate_limit" | "truncated" | "invalid_response";

const transportCodes = new Set([
  "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_PRX_TLS", "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_HAS_EXPIRED", "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

// Token counts only: never content. Reasoning tokens are reported when the provider supplies them.
const usageSchema = z.object({
  prompt_tokens: z.number().int().nonnegative(),
  completion_tokens: z.number().int().nonnegative(),
  total_tokens: z.number().int().nonnegative(),
  prompt_tokens_details: z.object({ cached_tokens: z.number().int().nonnegative().optional() }).optional(),
  completion_tokens_details: z.object({ reasoning_tokens: z.number().int().nonnegative().optional() }).optional(),
});
export type InferenceUsage = z.infer<typeof usageSchema>;
type FailureDetails = { stage?: "json" | "schema"; usage?: InferenceUsage; finishReason?: string; providerDetail?: string };

export class InferenceError extends Error {
  readonly code: InferenceFailure;
  readonly status?: number;
  readonly transportCode?: string;
  readonly stage?: "json" | "schema";
  readonly usage?: InferenceUsage;
  readonly finishReason?: string;
  readonly providerDetail?: string;

  constructor(code: InferenceFailure, status?: number, transportCode?: string, details: FailureDetails = {}) {
    super(`Inference failed (${code}).`);
    this.name = "InferenceError";
    this.code = code;
    this.status = status;
    this.transportCode = transportCode;
    this.stage = details.stage;
    this.usage = details.usage;
    this.finishReason = details.finishReason;
    this.providerDetail = details.providerDetail;
  }
}

function readInferenceConfiguration() {
  return configurationSchema.safeParse({
    apiKey: process.env.FIREWORKS_API_KEY,
    model: process.env.FIREWORKS_MODEL,
  });
}

export function inferenceConfigured() {
  return readInferenceConfiguration().success;
}

export function createInferenceClient() {
  const configuration = readInferenceConfiguration();
  if (!configuration.success) throw new InferenceError("configuration");

  const { apiKey, model } = configuration.data;
  const client = new OpenAI({
    apiKey,
    baseURL: "https://api.fireworks.ai/inference/v1",
    timeout: 30_000,
    maxRetries: 0,
    logLevel: "off",
    fetchOptions: { cache: "no-store", redirect: "error" },
  });

  async function complete(request: GenerationRequest, responseFormat?: ResponseFormat) {
    const parsed = requestSchema.safeParse(request);
    if (!parsed.success) throw new InferenceError("request");

    const { prompt, instructions, maxTokens, reasoningEffort } = parsed.data;
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
    if (instructions) messages.push({ role: "system", content: instructions });
    messages.push({ role: "user", content: prompt });

    let completion: OpenAI.Chat.Completions.ChatCompletion;
    try {
      completion = await client.chat.completions.create({
        model,
        messages,
        max_tokens: maxTokens,
        ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
        stream: false,
        response_format: responseFormat,
      });
    } catch (error) {
      if (error instanceof OpenAI.APIConnectionTimeoutError) throw new InferenceError("timeout");
      if (error instanceof OpenAI.APIConnectionError) {
        const cause = error.cause instanceof Error ? error.cause.cause ?? error.cause : error.cause;
        const code = typeof cause === "object" && cause !== null && "code" in cause ? cause.code : undefined;
        throw new InferenceError("connection", undefined, typeof code === "string" && transportCodes.has(code) ? code : undefined);
      }
      const status = error instanceof OpenAI.APIError ? error.status : undefined;
      // Only short identifier-like provider codes (for example a rejected parameter name), never messages.
      const providerDetail = error instanceof OpenAI.APIError
        ? [error.code, error.param].filter(value => typeof value === "string" && /^[\w.-]{1,40}$/.test(value)).join("/") || undefined
        : undefined;
      if (status === 401) throw new InferenceError("authentication", status, undefined, { providerDetail });
      if (status === 403 || status === 404) throw new InferenceError("provider_access", status, undefined, { providerDetail });
      if (status === 429) throw new InferenceError("rate_limit", status, undefined, { providerDetail });
      throw new InferenceError("unavailable", status, undefined, { providerDetail });
    }

    const choice = completion?.choices?.[0];
    const parsedUsage = usageSchema.safeParse(completion?.usage);
    const usage = parsedUsage.success ? parsedUsage.data : undefined;
    const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : undefined;
    if (finishReason === "length") throw new InferenceError("truncated", undefined, undefined, { usage, finishReason });
    const content = choice?.message?.content;
    if (finishReason !== "stop" || choice?.message?.refusal || typeof content !== "string" || !content.trim()) {
      throw new InferenceError("invalid_response", undefined, undefined, { usage, finishReason });
    }
    return { content, usage, finishReason };
  }

  async function generateJsonWithUsage<Schema extends z.ZodObject>(request: GenerationRequest, schema: Schema) {
    let jsonSchema: Record<string, unknown>;
    try {
      jsonSchema = z.toJSONSchema(schema);
      delete jsonSchema.$schema;
    } catch {
      throw new InferenceError("request");
    }

    const { content, usage, finishReason } = await complete(request, {
      type: "json_schema",
      json_schema: { name: "studyspace_response", schema: jsonSchema },
    });

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      // Parsing errors can contain untrusted response data, so only the stage is kept.
      throw new InferenceError("invalid_response", undefined, undefined, { stage: "json", usage, finishReason });
    }
    try {
      const validated = await schema.safeParseAsync(parsed);
      if (validated.success) return { data: validated.data, usage };
    } catch {
      // Custom validation errors can contain untrusted response data.
    }
    throw new InferenceError("invalid_response", undefined, undefined, { stage: "schema", usage, finishReason });
  }

  return {
    async generateText(request: GenerationRequest) {
      return (await complete(request)).content;
    },
    async generateJson<Schema extends z.ZodObject>(request: GenerationRequest, schema: Schema): Promise<z.output<Schema>> {
      return (await generateJsonWithUsage(request, schema)).data;
    },
    generateJsonWithUsage,
  };
}
