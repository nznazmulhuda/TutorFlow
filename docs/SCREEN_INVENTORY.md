# Complete Screen Inventory

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

Implement every required screen, not just the dashboard.

### Onboarding and Authentication

- Splash screen
- Onboarding flow
- Sign-in
- Sign-up
- Forgot password
- Password reset handling
- Email verification
- Initial tutor profile setup

### Dashboard

- Home dashboard
- Today's schedule
- Upcoming classes
- Active student count
- Completed class count
- Monthly collected tuition
- Outstanding tuition
- Income overview
- Quick actions
- Offline and synchronization status

### Students

- Student list
- Student search and filters
- Add student
- Edit student
- Student details
- Guardian details
- Subject management
- Student schedule
- Student attendance history
- Student payment history
- Academic progress
- Archive or discontinue student

### Scheduling

- Daily calendar
- Weekly calendar
- Monthly calendar
- Create recurring schedule
- Edit schedule
- Class session details
- Reschedule class
- Cancel class
- Makeup class
- Available time slots
- Schedule conflict warning

### Attendance

- Attendance marking
- Attendance history
- Individual student attendance
- Group attendance
- Class completion
- Class notes
- Homework assignment

### Billing and Payments

- Payment dashboard
- Pending payments
- Paid payments
- Overdue payments
- Invoice list
- Invoice details
- Collect payment
- Partial payment
- Advance payment
- Payment history
- Payment receipt
- Billing configuration
- Discount and adjustment management

### Academic Management

- Syllabus tracking
- Homework list
- Homework details
- Add homework
- Exam list
- Exam details
- Record marks
- Student performance
- Progress reports

### Expenses and Reports

- Expense dashboard
- Add expense
- Edit expense
- Expense categories
- Income reports
- Expense reports
- Monthly financial reports
- Student-wise earnings
- Outstanding balance report
- PDF and CSV export

### Notifications and Settings

- Notification center
- Notification preferences
- Profile
- Edit profile
- Appearance
- Language
- Currency
- Sync status
- Data recovery
- Backup and export
- Biometric lock
- Privacy
- About
- Logout confirmation

Every screen must include appropriate loading, empty, error, offline, and success states.

Use reusable components instead of creating duplicate UI implementations.

# Navigation Architecture

Use Expo Router.

Primary bottom navigation:

```text
Home
Students
Schedule
Payments
More
```

The More section must provide access to:

- Attendance
- Academics
- Expenses
- Reports
- Notifications
- Settings

Use stack navigation for details and forms.

Use bottom sheets for appropriate quick actions, filters, confirmations, and contextual menus.

Implement Android hardware back behavior and native navigation gestures correctly.
