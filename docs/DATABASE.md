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

The synthetic local probe and typed Drizzle tables for users, settings, students, guardians and their links are implemented. The cloud schema has not been migrated or exercised against Neon. Local student models and production sync endpoints are not yet implemented.
