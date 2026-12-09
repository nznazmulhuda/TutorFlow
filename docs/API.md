# Backend API Requirements

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

Use versioned REST endpoints.

```text
/api/v1/auth
/api/v1/users
/api/v1/students
/api/v1/guardians
/api/v1/subjects
/api/v1/groups
/api/v1/schedules
/api/v1/sessions
/api/v1/attendance
/api/v1/billing
/api/v1/invoices
/api/v1/payments
/api/v1/expenses
/api/v1/academics
/api/v1/reports
/api/v1/notifications
/api/v1/sync/pull
/api/v1/sync/push
/api/v1/devices
/api/v1/settings
/api/v1/health
```

Organize modules using:

```text
routes
schemas
services
repositories
types
tests
```

Share business rules between direct API operations and synchronization operations.

Use consistent API error responses, request validation, structured logging, and OpenAPI documentation.

The health endpoint must not perform unnecessary database queries.

Implemented local endpoint: GET /api/v1/health.

Implemented locally: GET /api/v1/auth/session verifies a Firebase ID token when an authorized Firebase Admin configuration is available. Authentication class tests use injected verifiers, not real tokens.

`GET /api/v1/users/me` and `PUT /api/v1/users/me` manage a single verified tutor's profile. The verified Firebase UID selects the record; ownership fields from request bodies are rejected. Initial display name, timezone and currency are saved in one PostgreSQL statement. Profile requests require a verified email address and named cloud configuration. Tests use injected verifiers and an isolated migrated PostgreSQL instance.

For cross-origin browser profile requests, set `BROWSER_ORIGIN` to one exact site origin (for example, `http://localhost:8081`) and set the Expo project's `EXPO_PUBLIC_TUTORFLOW_API_ORIGIN` to the API origin (for example, `http://localhost:4100`). Non-loopback origins must use HTTPS. The allowlist applies only to the profile GET/PUT route; preflight permits only Authorization and Content-Type. Real requests still require a verified Firebase ID token, not cookies. Never put API credentials, service-account keys, or a Neon URL in Expo public configuration.

The injected local sync repository supports `GET /api/v1/sync/pull` (`schemaVersion=2`, optional `lastPulledAt` and JSON `migration`) and `POST /api/v1/sync/push` (`lastPulledAt` and WatermelonDB `changes`). Verified-email auth is required; tenant ownership cannot be set by the caller. Without an opt-in transaction adapter, the server returns HTTP 503 and does not attempt to sync. Sync preflight is restricted to the configured browser origin and each route’s method.
