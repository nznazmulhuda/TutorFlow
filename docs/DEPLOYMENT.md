# Vercel Deployment Requirements

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

Host the Fastify backend on Vercel.

Use the bundled Fastify handler and Vercel Build Output API (see the Android test deployment below).

The backend must be compatible with serverless execution.

Do not depend on:

- Permanent background processes
- Persistent in-memory job queues
- Always-running node-cron processes
- Permanent local file storage
- Persistent WebSocket servers
- Artificial keep-alive requests

Use PostgreSQL-backed persistent job records and idempotent scheduled processing.

Use Vercel Cron only within the available plan limits.

Design catch-up processing for missed scheduled jobs.

Use a Neon-compatible database connection strategy appropriate for serverless execution and transactional synchronization.

Avoid unnecessary database polling that prevents Neon from scaling down.

Before deploying, verify Vercel plan eligibility. Do not assume commercial tuition management or future SaaS usage qualifies for the Hobby plan.

# EAS Build Configuration

Configure separate build profiles:

```text
development
preview
production
```

Development:

- Custom development client
- Native module testing
- Cloud-based compilation

Preview:

- Installable Android APK
- Internal testing
- Appropriate emulator or device architecture

Production:

- Optimized release build
- Android App Bundle
- Appropriate signing configuration
- Production environment variables

Configure release optimizations according to the selected Expo SDK's supported configuration.

Do not consume unnecessary cloud build quotas.

Do not purchase Apple Developer or Google Play accounts without approval.

An Android debug compatibility build was queued on the verified Expo Free plan. No production deployment or store submission.

The local API uses a service-account JSON outside the checkout, selected by `GOOGLE_APPLICATION_CREDENTIALS`. This local path will not work in a hosted deployment. For Vercel, prefer Google Cloud workload identity federation with a separate production service account where available; this integration must be configured and verified. Keep any fallback credential strictly in server-only secret storage. Never include a service account in Expo config, public environment variables, Git, or build uploads.

Develop on `dev`. The `main` branch is reserved for reviewed production releases and has no application until the first promotion. Run checks locally on `dev`. GitHub Actions run only on pushes to `main`, after promoting a reviewed commit; development pushes do not launch CI or builds. Local environment files, service-account credentials and build outputs stay outside Git.

## Android test API on Vercel Preview

- Set Root Directory to `apps/api` and include files outside that directory so
  Vercel sees the root lockfile and shared workspace packages. Deploy `dev`
  to the test project and leave production `main` untouched.
- Enable Corepack in Vercel so it uses the repo's pinned pnpm. The checked-in
  API `vercel.json` selects Other and runs `pnpm run build`. Leave any
  conflicting dashboard Build Command or Output Directory overrides off.
- `pnpm --filter @tutorflow/api build` produces a standalone Node 24 Fastify
  function under `apps/api/.vercel/output`. The shared validation package
  is bundled as JavaScript, so the deployed function does not resolve
  workspace TypeScript files at runtime. Do not commit the generated output.
- Use the migrated Neon **development** branch for `DATABASE_URL`. Leave `TUTORFLOW_ENABLE_SYNC` unset or off for the initial sign-in test.
- Set `FIREBASE_PROJECT_ID` to the Android client's matching Firebase project. Use configured ADC where available. If no hosted ADC is available, `FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON` accepts the contents of a matching dev service-account JSON as a server-only secret. Prefer a dedicated minimum-permission dev Firebase Auth service account. Do not copy the PC credential path into Vercel or place server credentials in Expo.
- Preview protection must allow the Android client to reach this API without a Vercel browser sign-in; do not embed a Vercel bypass token in the APK. Keep Firebase authentication on the protected application endpoints.
- Confirm `/api/v1/health` is reachable, an unauthenticated `/api/v1/auth/session` returns 401, and a disposable verified tester can create and reload the profile. Health alone does not exercise credentials or Neon. Do not point the APK at the preview until these are verified.

## Staged cloud sync enablement (not executed)

1. Start from the reviewed dev commit with a disposable Neon development
   branch and a verified matching Firebase test project. Capture migration
   status and confirm the target before approving any write.
2. Check the migration journal, then apply only missing migrations through
   `0008_workspace_sync` using the repository's Drizzle configuration.
   Do not run an ad-hoc schema push or apply the migration to production.
3. Deploy the same API commit to an approved Preview with all sync flags off.
   Verify health, rejected anonymous auth, a verified test account, and
   profile reload on the selected Neon branch.
4. For the authorized test only, set `TUTORFLOW_ENABLE_SYNC=1` and the desired
   `TUTORFLOW_ENABLE_ACADEMIC_SYNC`, `TUTORFLOW_ENABLE_SCHEDULING_SYNC` and
   `TUTORFLOW_ENABLE_BILLING_SYNC` flags on the Preview API. Billing requires
   scheduling. Match the corresponding
   `EXPO_PUBLIC_TUTORFLOW_*_SYNC_ENABLED` flags in the approved Android QA
   build, including base `EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED`.
   Batches and the teacher profile follow the scheduling and billing flags.
   `/api/v1/health` then returns `"sync": true`; it means all five sync
   services are switched on, not that Neon or sign-in was checked.
5. Run [Android acceptance](ANDROID_ACCEPTANCE.md) against that branch.
   On unexpected failures disable the Preview flags and keep all local
   data; do not wipe app storage, force-push or enable production flags.

## Publishing an Android release

`.github/workflows/android-release.yml` runs on every push to `dev`. When the
version in `apps/mobile/app.json` has no GitHub release yet, it builds, signs
and publishes `TutorFlow-v<version>.apk` with the tag `v<version>`. To publish
again, raise that version and push.

- Repository secrets: `RELEASE_KEYSTORE_BASE64` and `RELEASE_KEYSTORE_PASSWORD`
  (PKCS12, alias `tutorflow`). Without them the workflow stops. Keep a backup of
  the key: an app signed with another key cannot update installed copies.
- The workflow reads `/api/v1/health`. With `"sync": true` the app is built with
  all sync flags on; otherwise sync is off and the release notes say so.
- The app uses the Firebase project and API origin in the `QA_*` repository
  variables.
