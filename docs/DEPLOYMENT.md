# Vercel Deployment Requirements

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

Host the Fastify backend on Vercel.

Use the officially supported Fastify deployment approach for the selected framework version.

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
