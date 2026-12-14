# TutorFlow workspace guidance

- Read docs/PROGRESS.md, docs/ENVIRONMENT_AUDIT.md and docs/COMPATIBILITY_MATRIX.md before expanding the app.
- Keep the approved Expo/React Native, WatermelonDB, Firebase, Fastify, Drizzle, Neon and Vercel architecture. Flag an incompatible native stack rather than silently replacing it.
- Use existing Chrome for Expo Web checks. Cloud native builds (EAS) remain available.
- Local Android runs are allowed with: the Android SDK (command line tools, platform tools, build tools, emulator and one x86_64 system image), an Android emulator (AVD) using the host's hardware acceleration, a local JDK, Node 24.22.1 (matches .nvmrc) and pnpm 12.15.0 (matches packageManager). Install them in user scope where possible. No NDK unless a build requires it, and no other system changes.
- Use only project-scoped installs and the pnpm lockfile. Keep one test worker and bind servers to loopback by default.
- No credentials, private student data, cloud billing, remote publishing, or deployment in a local compatibility proof.
- Report Android/iOS, Expo Web, in-memory sync, and authenticated cloud checks separately. Browser proof is not native validation.
