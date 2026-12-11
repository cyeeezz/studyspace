import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createInferenceClient } from "../src/lib/inference/server";

vi.mock("server-only", () => ({}));

const fakeKey = "fixture-inference-key";
const fakeModel = "accounts/fixture/models/mock-model";
const request = { prompt: "Define osmosis.", maxTokens: 120 };
const schema = z.strictObject({ definition: z.string().min(1) });

function completion(content: string, finishReason = "stop") {
  return Response.json({ choices: [{ finish_reason: finishReason, message: { content } }] });
}

describe("server inference", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("FIREWORKS_API_KEY", fakeKey);
    vi.stubEnv("FIREWORKS_MODEL", fakeModel);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("rejects missing configuration and invalid requests without calling the provider", async () => {
    const client = createInferenceClient();
    await expect(client.generateText({ ...request, maxTokens: 4097 })).rejects.toMatchObject({ code: "request" });
    vi.stubEnv("FIREWORKS_API_KEY", "");
    expect(createInferenceClient).toThrow("Inference failed (configuration).");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the configured model and generates bounded plain text", async () => {
    fetchMock.mockResolvedValueOnce(completion("Movement of water through a selectively permeable membrane."));
    const text = await createInferenceClient().generateText({ ...request, instructions: "Answer in one sentence." });
    expect(text).toContain("Movement of water");

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.fireworks.ai/inference/v1/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${fakeKey}`);
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
    expect(JSON.parse(String(init?.body))).toEqual({
      model: fakeModel,
      max_tokens: 120,
      stream: false,
      messages: [
        { role: "system", content: "Answer in one sentence." },
        { role: "user", content: request.prompt },
      ],
    });
  });

  it("sends a JSON Schema and validates the structured response", async () => {
    const output = { definition: "Movement of water through a selectively permeable membrane." };
    fetchMock.mockResolvedValueOnce(completion(JSON.stringify(output)));
    await expect(createInferenceClient().generateJson(request, schema)).resolves.toEqual(output);
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init?.body)).response_format).toMatchObject({
      type: "json_schema",
      json_schema: { schema: { type: "object", required: ["definition"] } },
    });
  });

  it("turns off model thinking only when a request asks for it", async () => {
    fetchMock.mockResolvedValueOnce(completion(JSON.stringify({ definition: "Water movement." })));
    await createInferenceClient().generateJson({ ...request, reasoningEffort: "none" }, schema);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ reasoning_effort: "none", max_tokens: 120 });
    fetchMock.mockResolvedValueOnce(completion("Water movement."));
    await createInferenceClient().generateText({ ...request, reasoningEffort: "low" });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ reasoning_effort: "low" });
    await expect(createInferenceClient().generateText({ ...request, reasoningEffort: "max" as "low" })).rejects.toMatchObject({ code: "request" });
  });

  it.each(["not JSON", '{"definition":3}', '{"definition":"Valid","extra":"unexpected"}'])(
    "rejects invalid structured data (%s)",
    async (content) => {
      fetchMock.mockResolvedValueOnce(completion(content));
      await expect(createInferenceClient().generateJson(request, schema)).rejects.toMatchObject({ code: "invalid_response" });
    },
  );

  it("rejects truncated completions even when the content parses", async () => {
    fetchMock.mockResolvedValueOnce(completion('{"definition":"incomplete"}', "length"));
    await expect(createInferenceClient().generateJson(request, schema)).rejects.toMatchObject({ code: "truncated" });
  });

  it("reports only allowlisted transport diagnostics without retries", async () => {
    const cause = Object.assign(new Error("private proxy address"), { code: "ECONNREFUSED" });
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed", { cause }));
    await expect(createInferenceClient().generateText(request)).rejects.toMatchObject({
      code: "connection",
      transportCode: "ECONNREFUSED",
      message: "Inference failed (connection).",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([[401, "authentication"], [403, "provider_access"], [404, "provider_access"]])(
    "sanitises upstream HTTP %s errors",
    async (status, code) => {
      fetchMock.mockResolvedValueOnce(Response.json({ error: { message: "private upstream details" } }, { status }));
      await expect(createInferenceClient().generateText(request)).rejects.toMatchObject({
        code,
        status,
        message: `Inference failed (${code}).`,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("reports validated token usage separately from the output", async () => {
    const data = { definition: "Movement of water through a selectively permeable membrane." };
    const usage = { prompt_tokens: 41, completion_tokens: 13, total_tokens: 54 };
    const response = await completion(JSON.stringify(data)).json();
    fetchMock.mockResolvedValueOnce(Response.json({ ...response, usage }));
    await expect(createInferenceClient().generateJsonWithUsage(request, schema)).resolves.toEqual({ data, usage });
  });

  it("sanitises provider errors without retries", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: { message: "private provider details" } }, { status: 429 }));
    await expect(createInferenceClient().generateText(request)).rejects.toMatchObject({
      code: "rate_limit",
      message: "Inference failed (rate_limit).",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
