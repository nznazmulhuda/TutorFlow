# TutorFlow progress

## Milestone 0: Local proof verified; native/cloud pending

- Installed dependencies in the local pnpm workspace and verified a frozen install, peer compatibility, TypeScript, Fastify HTTP and the unit tests.
- Expo Web export and existing Chrome offline CRUD with reload after IndexedDB commit passed. No claim of crash durability, native notifications or an installable APK.
- Isolated test proved two WatermelonDB clients syncing through Fastify, including retry after a failed push and deletion. This used synthetic in-memory data, not Firebase or Neon.
- Expo config introspection passed. Expo Doctor left the New Architecture metadata warning visible; native EAS build and SQLite verification are pending.
- EAS and Firebase say no authorized sign-in. Vercel and Neon cloud identity are not verified. GitHub connector identity is verified, but nothing was pushed.
- Next: user-controlled Expo login, verify available free quota, link an authorized test project, build an Android development binary in EAS, and test native SQLite. Then verify Firebase/Neon/Vercel when the intended accounts are authorized. Keep full product work behind this compatibility gate.

## 9 December: Full brief and EAS follow-through

- Preserved the exact approved project spec and 1536 × 1024 design in `docs/source/PROJECT_SPEC.txt` and `docs/design/tutorflow-approved-ui.png`.
- Verified Expo CLI login and Free quota (0 of 15 Android builds used at initial check). Linked `@nazmulhudanahid/tutorflow` and submitted one Android debug compatibility build: `f28db595-3449-4c95-8803-90d2c5c62727`. No production key or paid resource was used. Do not confuse a debug development client with a standalone APK.
- Wrote project docs, added ESLint/Prettier and an untriggered GitHub Actions workflow. Latest local lint, format, TypeScript, units, injected sync, and Chrome offline CRUD passed.
- Android and iOS Metro Hermes bundles exported locally. This verifies JS dependency resolution, not compilation or runtime SQLite. Native Maestro proof is prepared but not run.
- Added a fail-closed Firebase Admin token-verification boundary and local tests for missing, revoked, verified and unconfigured sessions. The real Firebase/Neon/Vercel integration remains unverified.
- Milestone 0 is not marked fully accepted until the pending native/cloud verification is resolved or explicitly scoped. Continue compatible foundation work without making production data or deployment changes.
- Added shared Zod validation as foundation work: Dhaka/BDT defaults, verified time zone, date-only input, and safe integer minor units; spoofed ownership fields are rejected. Three new unit tests passed.
