# TutorFlow workspace guidance

- Read docs/PROGRESS.md, docs/ENVIRONMENT_AUDIT.md and docs/COMPATIBILITY_MATRIX.md before expanding the app.
- Keep the approved Expo/React Native, WatermelonDB, Firebase, Fastify, Drizzle, Neon and Vercel architecture. Flag an incompatible native stack rather than silently replacing it.
- Use existing Chrome and cloud native builds. No local Android SDK, NDK, emulator, new JDK, desktop virtualization, or system changes.
- Use only project-scoped installs and the pnpm lockfile. Keep one test worker and bind servers to loopback by default.
- No credentials, private student data, cloud billing, remote publishing, or deployment in a local compatibility proof.
- Report Android/iOS, Expo Web, in-memory sync, and authenticated cloud checks separately. Browser proof is not native validation.
