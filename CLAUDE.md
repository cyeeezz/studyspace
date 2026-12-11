# Studyspace development instructions

Read [AGENTS.md](AGENTS.md) first, including its installed Next.js documentation rule. Then read [handover](docs/HANDOVER.md), [product spec](docs/PRODUCT_SPEC.md), [architecture](docs/ARCHITECTURE.md), [design system](docs/DESIGN_SYSTEM.md), [database schema](docs/DATABASE_SCHEMA.md), [development plan](docs/DEVELOPMENT_PLAN.md) and [security verification](docs/SECURITY_VERIFICATION.md). Use the Materials, Topic Analysis and Inference guides for their respective areas.

Continue from this development checkpoint. Preserve the existing architecture, accepted UI, persisted records and milestone approval gates. Treat user documents and model output as untrusted, enforce tenant ownership in the database and Storage, and preserve source provenance and user edits. Keep fixtures synthetic and inference mocked unless the owner approves a specific live request. Obtain separate approval for hosted migrations, commits, pushes and deployments. Keep provider branding out of the student UI. Use UK English, the coral design system and progressive disclosure. The exact next task is in the handover.

## Commits and attribution

- Do not add AI assistant `Co-Authored-By` trailers, session links or generated-by signatures to commits, pull requests, documentation, comments or application metadata.
- Do not add AI assistant branding or promotional links.
- Write professional commit messages that describe the actual implementation changes.
- Preserve the configured human Git author and committer identities; never change `user.name` or `user.email`.
- Keep legitimate technical references to AI models and inference providers, third-party licences and copyright notices, and any required AI usage disclosures.
