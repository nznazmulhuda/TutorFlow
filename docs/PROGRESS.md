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

## 9 December: Browser-first development

- User deferred Android builds and will test using Expo Web on the Ubuntu desktop. The scheduled Android check is disabled; no new build is requested. Native compile and device behavior are not browser acceptance criteria for the current work.
- Expo Web served the compatibility probe at `http://localhost:8081`. This is a development preview, not the finished dashboard or a public deployment.
- Added the first typed Drizzle schema for tutor settings, students, guardians and their links, with tenant-aware primary and foreign keys. Schema metadata tests verify composite references and safe defaults; migration generation, actual PostgreSQL enforcement, and live cloud integration remain to be verified.
- Added a browser sign-in preview using the approved dark teal tokens and Firebase email/password session adapter. Registration, sign-in, verification, password reset and sign-out use the Firebase SDK when configured; without configuration no credentials are accepted and no provider requests are sent.
- Browser export, strict TypeScript, lint, local unit and sync tests passed. Chrome verified offline CRUD and the unconfigured sign-in route at 390px and 1440px. The authenticated flow, tutor profile setup, primary tabs, and live Firebase/Neon/Vercel verification are not yet complete.
- Fixed the development-only NativeWind color-scheme error. The local Expo Web server was restarted in watch mode on the same address; isolated Chrome loaded the sign-in route without uncaught errors.
- Generated the first Drizzle PostgreSQL migration and applied it to an isolated embedded PostgreSQL fixture. Tests verified local defaults, valid same-tutor links, rejection of cross-tutor and duplicate links, and rejection of negative tuition. No external database was contacted.
- Implemented the tutor profile API foundation with shared input validation and atomic profile/settings persistence. Tests combine Fastify with the isolated migrated PostgreSQL fixture and verify tutor isolation and rollback. The browser onboarding form is not yet wired to the endpoint; Firebase and Neon live verification are still pending.
- Connected verified browser sessions to profile onboarding. Chrome's isolated fixture passed sign-in, verified-email routing, name and time-zone save, reload without rewriting, and sign-out. The Fastify profile route now handles only an explicitly configured browser origin and eligible headers; real requests still require a verified Firebase ID token.
- Verified these flows using isolated Firebase/browser responses and local PostgreSQL tests. Real Firebase and Neon projects are not connected. Android remains deferred and no milestone is marked fully complete.
- Added a guarded Expo Router workspace with working Home and More tabs, actual saved tutor details, sign-out, and dark/light/system preferences saved per device and tutor. The isolated browser fixture verified signed-out and missing-profile redirects, successful entry after onboarding, persistence across reload, and sign-out. Desktop and 390px layouts were checked. Student, schedule, and payment screens and cold offline re-entry are not yet implemented.
- Added shared student and guardian create validation, including local names, normalized optional fields, integer money and strict ownership/status rejection. Turbo test and typecheck now track shared-workspace dependencies.
- Implemented browser Students add, edit, search, archive, and restore in a per-tutor WatermelonDB/Loki IndexedDB database. The Chrome fixture verified writes with networking off, exact BDT amount persistence after IndexedDB commit, reload and restore, and separation between two tutors using the same browser context. The existing compatibility probe database is unchanged.
- Created private, Git-ignored local API and Expo environment files at the user's request and enabled local API dotenv loading. No live credentials were read or transmitted. A dedicated Neon test branch is required before applying any migrations for a live check.
- Added offline guardian records with an additive v1-to-v2 WatermelonDB migration. The isolated Chromium fixture used the previous student-only bundle to save a student, switched to the new bundle on the same origin, and confirmed the old student stayed. It then added and edited a guardian while offline, verified the linked records in IndexedDB, checked persistence after reload, and confirmed removal does not delete the student.
- Verified that a previously authenticated browser can reopen the existing workspace and records while cloud routes are unavailable, provided its app shell is still served and its Firebase session plus seven-day profile snapshot are retained. Sign-out now offers a confirmation that explains unsynced records stay in this browser. This does not claim cloud sync or offline delivery of the web shell.
- Added verified-email Fastify WatermelonDB pull/push endpoints with an injected embedded PostgreSQL adapter, transaction-scoped tutor clocks, tombstones, conflict rollback and idempotent retries. Local integration tests cover tenant isolation and two WatermelonDB clients recovering from a lost push acknowledgement. Browser sync orchestration and the hosted adapter remain unwired.
