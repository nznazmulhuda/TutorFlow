# TutorFlow

Milestone 0 is a compatibility proof, not the product. The proof uses temporary test rows only. No authentication or production account is needed to run it locally.

- `pnpm install --frozen-lockfile` installs the project workspaces.
- `pnpm dev:web` starts Expo Web; `pnpm dev:api` starts Fastify on loopback port 4100.
- `pnpm typecheck` and `pnpm test` run one workspace task at a time.
- `pnpm --filter @tutorflow/mobile build && pnpm test:web` exports the app and runs the persistence smoke test in existing Chrome.

Read [environment audit](docs/ENVIRONMENT_AUDIT.md) and [compatibility matrix](docs/COMPATIBILITY_MATRIX.md) before creating a cloud project, initiating a native build, or running deployment.
