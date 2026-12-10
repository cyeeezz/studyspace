import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const [command, ...args] = process.argv.slice(2);
const smoke = command === "smoke";

if (!smoke && command !== "dev" && command !== "start") {
  console.error("Expected dev, start, or smoke.");
  process.exit(1);
}

const env = { ...process.env };
const usesProxy = ["https_proxy", "HTTPS_PROXY", "http_proxy", "HTTP_PROXY"].some(
  (name) => env[name]?.trim(),
);
if (usesProxy) {
  if (!process.allowedNodeEnvironmentFlags.has("--use-env-proxy")) {
    console.error("This Node.js version does not support native environment proxy routing. Use Node.js 24 LTS.");
    process.exit(1);
  }
  env.NODE_USE_ENV_PROXY = "1";
}

const entry = smoke
  ? ["--experimental-strip-types", fileURLToPath(new URL("./ai-smoke.mjs", import.meta.url))]
  : [require.resolve("next/dist/bin/next"), command];
const child = spawn(process.execPath, [...entry, ...args], { env, stdio: "inherit" });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("error", () => {
  console.error("Could not start the Studyspace runtime.");
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" ? 130 : 143);
});
