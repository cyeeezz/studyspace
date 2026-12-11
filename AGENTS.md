# Adaptive study workspace

Read the [product spec](docs/PRODUCT_SPEC.md), [architecture](docs/ARCHITECTURE.md), [design system](docs/DESIGN_SYSTEM.md), [database schema](docs/DATABASE_SCHEMA.md), and [development plan](docs/DEVELOPMENT_PLAN.md) before implementing. Milestone 1 is an approved frontend-only demo. Obtain user approval before starting Milestone 2 and before committing, pushing, or deploying.

- Work one milestone at a time. Keep the application independent of Rebound and preserve unrelated changes.
- Use Next.js App Router, strict TypeScript, Tailwind, shadcn/ui where appropriate, Lucide, Supabase, Fireworks via the OpenAI SDK, Zod, React Flow, Recharts, Vitest and Playwright. Discuss stack changes with the owner first.
- Keep scheduler, mastery, review and XP rules outside the UI. Validate inputs on the server and enforce tenant ownership in PostgreSQL and Storage. Test policies with two independent users and an unauthenticated client.
- Commit only placeholder configuration. Ignore local environment files when scaffolding. Keep Fireworks credentials on the server and use user-scoped Supabase clients for ordinary requests.
- Preserve document, page and chunk provenance. Treat uploaded text and model output as untrusted. Save validated AI results, require review for topic changes and preserve user edits.
- Use seeded demo data and mocked provider responses for routine checks. Report exactly what ran, any unverified behavior and simple manual steps for the owner.
- Commit messages describe the actual implementation changes professionally. Add no AI assistant `Co-Authored-By` trailers, session links, generated-by signatures or assistant branding to commits, pull requests, documentation or metadata. Preserve the configured human Git author and committer identities. Keep legitimate technical references to AI models and inference providers, licences and required AI usage disclosures.
- Use the independent Studyspace working identity, UK English and the visual tokens in the design system. Keep inference-provider details in developer documentation and configuration. Do not connect paid or live services during Milestone 1.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
