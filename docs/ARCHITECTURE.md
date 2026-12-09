# Architecture and boundaries

TutorFlow starts as a mobile-first personal tutor application. Expo Web is a local browser preview; production targets are Android and iOS. The agreed first scope covers students and guardians, schedules and attendance, fees and payments, academics, reports, and reminders. It does not include coaching-center accounts, online payments, or school management.

The app writes to WatermelonDB first. Native uses SQLite; web uses LokiJS and IndexedDB. Data moves to Neon through a versioned Fastify API after Firebase token validation; never expose Neon credentials to Expo. The API is deployable to Vercel as a Node runtime function; keep business logic independent of the platform. Use integer minor currency units and enforce tutor ownership server-side. Financial records need an immutable ledger with correcting entries.

## Phase gate

Milestone 0 currently proves local persistence and an isolated sync round trip, not authenticated multi-device sync or production conflict handling. Milestone 1 adds shared domain/validation, real navigation and UI tokens, code quality, schema, authentication, and CI. Then ship offline student CRUD and sync; scheduling/attendance; billing; dashboard/academics; native features; QA; and release. Do not claim bare scaffold features as shipped.

## Local safety

The compatibility sync server only exists inside an automated test. It uses synthetic rows, in-memory storage and Fastify injection. It is not an HTTP route of the development or deployment server. Actual Vercel deployment and cloud projects require authorized access, quotas and plan suitability.

### Browser workspace boundary

Expo Router mounts the browser workspace only after Firebase reports a verified email and the profile API returns a saved profile for that authenticated tutor. Loading, missing-profile, signed-out, and unavailable states are distinct. Firebase token rotation does not continually reload an active workspace; changing account or signing out cancels an outstanding profile request and discards workspace state. Fastify still authenticates each protected request. The UI guard is not a replacement for server authorization.

Workspace appearance is a device-local UI preference stored under the current tutor's identity. It is separate from tuition records and sync. The initial workspace exposes Home and More; it intentionally makes no student, payment, or timetable claims before those modules exist.

A first workspace visit needs the live profile response. On a later visit, only when the browser reports offline and Firebase restores a verified session, the route can use a last-verified profile snapshot for that project and tutor for up to seven days. This assumes the app shell is still loadable, as on the local preview. The published web shell is not yet cached for a server-unreachable launch. A server rejection or explicit sign-out invalidates the local snapshot. Local tuition records are kept on sign-out.
