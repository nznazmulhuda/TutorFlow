# TutorFlow

An offline-first Android app for tutors: students, batches, class routines, attendance, payments, homework and exams.

**Download:** open the [latest release](https://github.com/nznazmulhuda/TutorFlow/releases/latest) on an Android phone and install the APK.

## Development

- `pnpm install --frozen-lockfile` installs the project workspaces.
- `pnpm dev:web` starts Expo Web; `pnpm dev:api` starts Fastify on loopback port 4100.
- `pnpm typecheck` and `pnpm test` run one workspace task at a time.
- `pnpm --filter @tutorflow/mobile build && pnpm test:web` exports the app and runs the persistence smoke test in existing Chrome.

Read [environment audit](docs/ENVIRONMENT_AUDIT.md) and [compatibility matrix](docs/COMPATIBILITY_MATRIX.md) before creating a cloud project, initiating a native build, or running deployment.
