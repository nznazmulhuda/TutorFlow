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

### Scheduling aggregate: weekly backend foundation

Migration 0003 adds tutor-scoped weekly rules referencing an existing synced
student. The repository uses the shared revision lock and receipts; retrying
the same rule cannot create duplicate rows. It rejects overlapping recurring
classes, including travel buffers that cross midnight, within the actual
effective date ranges. This slice accepts Asia/Dhaka rules from 2010 onward.
Rules are append-only here: edits and deletion are blocked so historical
occurrence IDs cannot be rewritten.

There is intentionally no HTTP route or mobile rollout yet. Replacements and
attendance must be added to the same Watermelon checkpoint and committed
atomically before exposing it. Nonempty child-table changes are refused, not
dropped. Migration 0003 is tested in an isolated PostgreSQL fixture only.
