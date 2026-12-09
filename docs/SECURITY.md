# Authentication and Security

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

Use Firebase Authentication.

Initially implement email/password authentication. Add Google Sign-In after verifying native integration and configuration.

Requirements:

- Verify Firebase ID tokens on the backend.
- Never trust client-provided user identifiers for authorization.
- Enforce ownership and tenant isolation on every protected operation.
- Persist authenticated sessions securely.
- Allow previously authenticated users to access their local data offline.
- Require connectivity for first-time authentication.
- Refresh authentication tokens before cloud synchronization.
- Isolate local databases between different accounts.
- Prevent account switching from exposing another tutor's data.
- Protect against injection and malformed input.
- Validate all synchronization payloads.
- Apply appropriate request size limits.
- Prevent sensitive information from appearing in logs.
- Use HTTPS in production.
- Protect scheduled-job endpoints using server-side secrets.
- Document local data-at-rest protection and its limitations.

If a user attempts to log out while unsynchronized changes exist, show a clear warning and provide a safe resolution. Never silently destroy pending data.

Student and guardian data must be treated as sensitive personal information.
