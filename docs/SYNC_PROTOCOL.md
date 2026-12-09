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
