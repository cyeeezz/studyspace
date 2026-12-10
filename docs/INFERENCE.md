# Server inference runtime and smoke test

Studyspace uses the OpenAI SDK with Fireworks' serverless Chat Completions endpoint at `https://api.fireworks.ai/inference/v1/chat/completions`. The SDK uses Node's fetch transport. Only server-side code reads `FIREWORKS_API_KEY` and `FIREWORKS_MODEL`. Configure them in the ignored `.env.local` or the hosting platform's private runtime settings.

## Runtime startup

Use `npm run dev` for development and `npm start` for the production server. The shared launcher checks for exported proxy variables and enables `NODE_USE_ENV_PROXY=1` before Node starts the child process. Node retains the environment's proxy and exclusion rules and verifies TLS normally. On systems without a configured proxy, startup uses the normal Node transport. Use Node.js 24 LTS for a proxy-dependent installation. If a deployment starts the server directly, configure native proxy support in that deployment's Node process environment before startup when its network requires a proxy. [Node.js built-in proxy support](https://nodejs.org/docs/latest-v24.x/api/http.html#built-in-proxy-support)

## Opt-in smoke test

Run this only with approval for one live inference request:

```sh
npm run ai:smoke
```

The CLI loads the same server configuration and uses the application's inference client. It makes one synthetic glossary request capped at 96 completion tokens, with retries disabled. It reports Zod-validated JSON and provider token counts where available. Failures print a sanitised error category and, where available, an HTTP status or allowlisted connection code. Test and build commands leave the live smoke command idle.

## Cloud connectivity diagnosis

On Node.js v24.22.3, the workspace had `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY` set, with `NODE_USE_ENV_PROXY` initially unset. The managed Cloud status showed enforced unrestricted outbound policy. Raw proxy settings and credentials were omitted from the diagnostic output.

| Unauthenticated HTTPS check | Node default fetch | Node native proxy enabled |
| --- | --- | --- |
| Public example page | `ECONNREFUSED` | HTTP 200, expected public page |
| Fireworks model listing | `ECONNREFUSED` | HTTP 401, JSON response |

Curl independently recorded proxy CONNECT HTTP 200 for both hosts and successful TLS verification, followed by destination HTTP 200 and 401 respectively. No proxy authentication challenge, DNS error or TLS failure was observed. The Fireworks route requires bearer authentication, so its unauthenticated 401 establishes reachability. The separately approved live result is recorded below. [Fireworks List Models](https://docs.fireworks.ai/api-reference/list-models.md)

## Live smoke result

On 11 December 2026, one approved run of `npm run ai:smoke` through the Cloud proxy authenticated successfully and received a structured completion from `accounts/fireworks/models/glm-5p3-flash`. The synthetic evaporation definition passed JSON parsing and strict Zod validation. The API reported 37 input tokens (0 cached), 81 output tokens and 118 total. Retries were disabled. Node emitted a non-blocking module-format warning while loading the shared TypeScript client.
