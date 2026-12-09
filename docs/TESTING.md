# Testing Requirements

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

Implement meaningful automated tests throughout development.

### Unit Tests

Test:

- Billing periods
- Due-date calculation
- Financial arithmetic
- Payment allocation
- Schedule recurrence
- Schedule conflicts
- Attendance transitions
- Timezone conversion
- Validation schemas
- Domain business rules

### Backend Integration Tests

Test:

- Authentication
- Authorization
- Tenant isolation
- Database constraints
- API validation
- Transaction rollback
- Duplicate payment prevention
- Duplicate invoice prevention
- Synchronization endpoints

### Offline and Synchronization Tests

Test:

- Offline record creation
- Offline updates
- Offline deletion
- Application restart with pending changes
- Network reconnection
- Interrupted synchronization
- Duplicate requests
- Lost server responses
- Expired Firebase tokens
- Multiple-device conflicts
- Concurrent synchronization
- Deleted record resurrection prevention
- Partial transaction failure
- Database schema migrations
- Account switching
- First-time synchronization
- Financial reconciliation

### Native Tests

Test on actual or cloud-hosted native environments:

- Native database persistence
- Application startup
- Notification scheduling
- Background execution
- Navigation gestures
- Biometric authentication
- Keyboard handling
- Release build installation
- Offline recovery

Do not mark tests as passed unless they have actually executed successfully.

Clearly distinguish passed, failed, skipped, and blocked tests.

`pnpm test:web:profile` exports a separate browser build using synthetic public configuration in an isolated Metro temporary directory. Playwright intercepts the synthetic Firebase and profile requests; unmatched external requests are blocked. The fixture build must not be deployed. This checks the browser workflow, not Firebase or Neon availability.
