# Offline-First Synchronization

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

Use WatermelonDB's synchronization protocol.

Do not create a completely independent synchronization engine.

The mobile application must:

- Read data from the local database.
- Write data locally before contacting the backend.
- Update the UI immediately after successful local persistence.
- Track pending changes.
- Preserve pending changes across application restarts.
- Automatically synchronize when connectivity returns.
- Display meaningful synchronization status.

Implement:

```http
GET /api/v1/sync/pull
POST /api/v1/sync/push
```

Follow WatermelonDB's documented pull/push contract and synchronization ordering.

Implement server-side change tracking without PostgreSQL logical replication.

Requirements:

- Consistent server-generated synchronization checkpoints.
- Transactionally consistent pull snapshots.
- Atomic push operations.
- Correct created, updated, and deleted record handling.
- Tombstone-based deletion tracking.
- Migration-aware synchronization.
- Idempotent operation processing.
- Tenant-scoped synchronization.
- Retry with exponential backoff and jitter.
- Single active synchronization operation per local database.
- Safe handling of interrupted synchronization.
- Safe handling of expired authentication tokens.
- Explicit conflict resolution policies.
- Safe handling of concurrent device changes.

Do not rely solely on client timestamps for synchronization ordering.

Ensure server-side checkpoint generation cannot silently skip concurrent committed changes.

Use compatible globally unique record identifiers across local and cloud databases.

### Synchronization Triggers

Trigger synchronization on:

- Application launch
- Foreground resume
- Network reconnection
- Local data changes, with debouncing
- Manual synchronization
- Best-effort OS background execution

Background execution is not guaranteed when the application is force-closed. Do not claim otherwise.

### Conflict Resolution

Define entity-specific conflict policies.

- Student profile changes: compatible field-level reconciliation.
- Scheduling changes: explicit conflict validation.
- Attendance: validated status transitions.
- Financial records: immutable operations and idempotency.
- Deleted records: prevent accidental resurrection.

Never apply a generic last-write-wins strategy to financial transactions.

The successful local proof used two WatermelonDB clients and a Fastify test harness with synthetic, in-memory data. No authenticated Neon sync has been run.

## Local PostgreSQL foundation

- An independently persisted clock per tutor serializes both pull and push for that tutor via a row lock. All synchronized record mutations, version changes and receipts commit together. Future direct writes to these collections must use the same clock discipline.
- The transport accepts schema version 2 and fixed student, guardian and link collections. It validates raw values, accepts WatermelonDB metadata without persisting it, rejects unknown client ownership/duplicate IDs, and obtains tutor identity only from verified email authentication.
- A first pull returns living rows; an incremental pull returns the newest change per record, scoped to that tutor. An approved v1-to-v2 table addition can request a full snapshot for the new tables. Deletes use retained tombstones. Stale changes or resurrecting tombstones are rejected and the whole write batch rolls back.
- Identical retried pushes are recognized by transactional receipts; unchanged rows after a re-pull do not advance the cursor. WatermelonDB reconciles its local field changes when pulling again after a rejected or interrupted push. Receipt retention, larger batches, and concurrent multi-connection verification remain open before production.
- Fastify integration tests exercise the migrated embedded PostgreSQL schema and verify tenant isolation, rollback and tombstones. A separate test drives two actual WatermelonDB clients through those endpoints, including recovery from a lost acknowledgement after commit.
- The browser transport, single-run queue, retry backoff, and Students status are implemented and browser-tested with synthetic responses. The Neon WebSocket transaction adapter and the browser transport are both opt-in; the actual environment flags remain unchanged. Return-to-foreground and reconnect trigger sync once Students is mounted. OS background sync and an authenticated production run remain unverified.

## Academic databases

Homework, syllabus and exams each keep their own version-1 WatermelonDB database and checkpoint. The opt-in Android/Expo client synchronizes the student parent before requesting the typed academic collections. It queues attempts from foreground, reconnection and successful local edits, and an interrupted request leaves Watermelon's local pending changes intact.

The new API routes are `/api/v1/sync/academic/:collection/pull` and `/api/v1/sync/academic/:collection/push`. They share the database's transactionally locked tutor clock, strictly validate academic snapshots, scope records by verified Firebase tutor and student, and retain deletion tombstones. Homework status cannot regress, and an existing row cannot be reassigned to a different student. Only options already editable in the app can change.

Rollout is off by default. Both sides require their existing student sync opt-in and a separate academic switch; the server also needs the additive migration 0002. Do not apply migrations or enable sync on a real environment without scope and a verified test target. The two-client synthetic round trip passed for all three collections, including a lost response after commit, no duplicated record, and a second tutor seeing no records. Actual phone persistence, real Neon reconnect, scheduling and finance sync remain unverified or unimplemented.

### Scheduling aggregate: backend storage

Migration 0003 adds tutor-scoped weekly rules referencing an existing synced
student. The repository uses the shared revision lock and receipts; retrying
the same rule cannot create duplicate rows. Overlaps are refused on the device
while planning; the server keeps overlapping classes saved on two devices,
because refusing one would block every later record of that tutor. This slice accepts Asia/Dhaka rules from 2010 onward.
Rules are append-only here: the last date may only move closer (a stopped
tuition); other edits and deletion are blocked so historical occurrence IDs
cannot be rewritten.

Migration 0004 adds tenant-scoped makeup/reschedule records and finalized
attendance. The three collections share one transaction and one checkpoint.
Original dates identify the occurrence, even when the class moves; the server
checks submitted starts and ends against the weekly rule and stored replacement,
then refuses a second result or a move after finalization. Classes
moved or recorded before a tuition was stopped stay valid. Attendance outcomes and saved notes are immutable.

This depends on the existing local app recording the time of finalization;
replacement records do not expose their creation time and may sync after
the class date.

The opt-in v3 HTTP endpoint is `/api/v1/sync/scheduling/{pull,push}`.
Both base and scheduling-specific flags must be on at each side. The Android
foreground session syncs students first; all three scheduling collections
use the same Watermelon checkpoint. Schema migration requests are not accepted
by this endpoint, independently of existing local SQLite schema migrations.
The server caps incoming pushes at 750 total rows and 4 MiB.
Rollout is off by default. A rejected cross-device conflict does not overwrite
a finalized result on the server; the app still needs a way to resolve a
conflicting local pending record or a batch over the limit before enabling
this by default.

Migrations 0003 and 0004 and the interrupted push/reconnect round trip were
tested in isolated PostgreSQL and Watermelon fixtures, not on a real phone
or hosted Neon.

### Billing sync: plan, pause and invoice storage

Migration 0005 adds append-only tenant-scoped plan versions, tuition pauses
and issued invoices. Stable business keys prevent duplicate versions and
periods across devices. A submitted invoice must exactly match a server-derived
period, integer amount and eligible finalized attendance. Makeups keep their
original class identity, and only completed classes qualify. An existing
invoice cannot be retroactively changed by a new plan or pause.

This is repository-only. Payments, allocations, corrections and expenses
are not enabled for cloud sync until their commands and dependencies can
be replayed safely in the same billing checkpoint. Migration 0005 has not
been applied to live Neon.

### Billing sync: payment ledger

Migration 0006 adds payments, advance allocations, reversals and adjustments
to the same billing transaction. The aggregate validates every new command
against tenant-owned invoices and the running balance, using integer minor
units. Ledger rows are applied in submitted append order, so a payment can
be referenced later in the same push. A stable per-revision position preserves
that order in pulls. A receipt retry does not reapply a command; matching
record IDs with different content or repeated reversals are rejected. One
tutor's concurrent writes serialize against their current invoice balances.

No payment is executed by this code; it synchronizes records of payments.
Expense corrections, billing transport, and device/cloud verification remain
pending. This migration has only been applied to isolated PostgreSQL fixtures.

### Billing sync: tutor expenses and corrections

Migration 0007 adds an expense stream that belongs to the tutor rather than
a student. It shares the billing transaction and checkpoint. A correction's
reserved `_undo` and `_new` records must arrive together, validate against
the original expense, and commit as a pair. No other tutor can reverse that
expense, and two devices cannot reverse the same expense twice. Exact retry
does not create a new revision; changed history and future events are rejected.

The v4 billing transport uses `/api/v1/sync/billing/{pull,push}` and
requires base, scheduling and billing flags on both sides. All rollout flags
default to off. Android replays students then scheduling before billing, so
class invoices can be derived from the same finalized attendance. A ledger
payment and its dependent allocations are replayed before a reversal even if
the adapter returns them out of order; other independent commands retain the
order supplied by the adapter. Large queues and complex concurrent ledger
conflicts need further testing and recovery tooling before default enablement.

Isolated Fastify, PostgreSQL and two Watermelon clients passed all five
billing streams, a lost-response retry and account isolation. Native SQLite
restart and live Neon have not been validated.

### Local conflict preflight

Scheduling and billing compare downloaded immutable records against local
record IDs and domain keys before applying the pull. The comparison and
apply are serialized against local writes, without blocking edits during
network requests. Exact copies from a lost acknowledgement are permitted.
A different finalized attendance, replacement, bill or reversal is not
silently overwritten or duplicated. The workspace shows that cloud sync is
paused and local data is still saved. Manual and reconnect retry do not
discard local data; choosing how to reconcile a genuine conflict requires
a separate resolution flow.

### Larger academic backlogs

The client validates the full academic queue before sending it, then caps
each sequential request by 250 total rows and the API's 64 KiB UTF-8 body
limit. Academic records in a stream are independent. The local checkpoint
and pending flags follow the Watermelon contract; the queue clears only
after all push requests succeed. Earlier chunks can already be committed
when a later response is lost, so a retry uses normal pull and server
idempotency. Pull accepts all validated records rather than reusing the
push row cap. A 261-record fixture tests a lost second acknowledgement and a
complete peer pull. Scheduling and billing still use atomic aggregate
pushes and must not be split at arbitrary row boundaries.

### Sign-out safety

The workspace reads Watermelon's pending-change flags for the six local
databases, including tombstones. The read does not sync or mutate records;
timeouts and storage errors are shown as an unknown status. Signing out
clears the session, account reminder registrations and cached access profile,
but does not reset the databases. Use the same account with connectivity to
re-enter the workspace. This does not make device erasure or app uninstall a
safe backup strategy.

The implemented scope covers the six local databases above. The original
spec separately names devices, subjects/groups and push tokens, which have
not been established as independently synced collections in this build.
Device reminder preferences are not part of the data sync. Broader queue,
manual conflict reconciliation, profile lifecycle and real Android/hosted
Neon QA are distinct deployment gates.

### Bounded scheduling and billing aggregates

Scheduling and billing push up to 750 total changes and 4 MiB of serialized
UTF-8 data as a single PostgreSQL transaction, preserving same-class
dependencies and both records of an expense correction. The Android
transport checks both bounds before upload; an oversized batch does not
discard local data and shows a paused status. A hosted proxy and transaction
timeout can impose stricter practical limits; the maximum has not been
characterized on live Neon or Android. Beyond the cap, automatic resume
needs a staged transaction rather than slicing dependent mutations.

### Manual sync and status

More → Cloud sync → Sync now runs only the enabled domains. Students and
guardians run first; scheduling then billing follow their dependencies.
Each academic stream can continue independently if scheduling fails. Store
guards join an already-running sync per database. Losing the workspace
session aborts the manual operation before subsequent domains. Individual
results distinguish a conflict, an oversized batch, authentication,
unavailable backend and a blocked dependency without exposing record details.
Disabled or offline builds do not start a manual cloud request.

### Student and guardian profile conflict choice

Cloud sync compares dirty student and guardian profile fields against the incoming version. Equal
values require no prompt. Differing edits are held in a durable, tutor-local
conflict inbox before applying the pull. Watermelon still pushes unrelated
student, guardian and link records; held IDs remain unsynced. More → Cloud
sync shows the student or guardian, field, phone and cloud values, and asks for explicit
confirmation. Accepting the cloud affects only contested fields. Choosing
the phone permits the next sync to submit it; a newly changed cloud version
can re-open the conflict. This covers student profile and archive status edits, plus guardian name and
phone edits. It does not cover relationship edits, academic snapshots,
external deletion, or scheduling/financial conflict resolution.

For aggregate backlogs above 4 MiB or 750 rows, do not lift the limit blindly
or split dependent committed data. A future staged upload can reserve a
tutor-scoped batch ID, accept bounded authenticated chunks with sequence and
hash, resume missing pieces, and expire abandoned uploads. A final request
must validate the complete manifest and commit it atomically, or change no
published rows. This transport is not implemented in this commit. Server
push notifications are out of scope; local reminders remain supported.

### Batches and teacher profile

Migration 0008 stores batches, batch members and the teacher profile in
`workspace_sync_entries`. The opt-in v2 endpoint is
`/api/v1/sync/workspace/{pull,push}`, with the shared tutor clock, receipts
and tombstones. These records can be edited, so the newest saved edit wins.
The app syncs students, scheduling, batches, then billing: a stopped tuition
must be known before its invoices are issued.

An invoice for a class-based plan is checked against the classes it names. Each
must be a saved, countable class not billed before, so a class recorded late
cannot invalidate an invoice already issued.

After a 409 the app pulls and retries the round twice, then waits for the next
change or a manual sync.
