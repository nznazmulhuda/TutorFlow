# Database Architecture

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

Create separate local and cloud database schemas with shared domain definitions.

Initial cloud tables should include:

```text
users
devices
user_settings

students
guardians
student_guardians
subjects
student_subjects
student_groups
student_group_members

schedules
schedule_exceptions
class_sessions
attendance_records
class_notes

billing_plans
billing_cycles
invoices
invoice_items
payments
payment_allocations
payment_adjustments

syllabus_items
homework
exams
exam_results

expenses
expense_categories

notifications
notification_preferences
push_tokens

sync_metadata
sync_tombstones
processed_operations
scheduled_jobs
audit_logs
```

Add appropriate primary keys, foreign keys, indexes, uniqueness constraints, check constraints, and transactional boundaries.

All tutor-owned records must be scoped to the authenticated tutor or tenant.

Use database migrations. Do not manually modify production schemas outside the migration process.

Keep sensitive authentication information out of application data tables.

The synthetic local probe and typed Drizzle tables for users, settings, students, guardians and their links are implemented. The initial Drizzle migration passes against an isolated embedded PostgreSQL test instance, but has not been applied to Neon. Tenant foreign keys protect relationships; authorized API queries must still filter reads and writes by the verified tutor ID. Local student models and production sync endpoints are not yet implemented.

Browser student records use a separate WatermelonDB Loki/IndexedDB database keyed by a SHA-256 digest of the verified tutor identity. A browser Web Lock allows only one document at a time to open a given account's student store. This is application-level partitioning, not encryption or protection from another person with the same browser profile or developer tools. Local records can be reopened when the browser restores an eligible previously authenticated workspace and can still load its app shell. Browser process exit before IndexedDB commits and cloud sync are not yet covered.

Student storage v2 adds guardian and student-guardian collections to the existing per-tutor database without resetting students. A synthetic browser migration test using the actual prior bundle verified preservation. A guardian and its link are saved in the same local batch. Removing a link marks an orphaned contact as deleted within the same batch; this is a sync-ready tombstone, not secure erasure. The cloud guardian sync endpoint is not yet implemented.
