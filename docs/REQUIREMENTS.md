# Project Overview

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

TutorFlow is an offline-first personal tuition management application designed for private tutors who manage multiple students, recurring classes, attendance, academic progress, tuition fees, payments, expenses, and reminders.

The application must work fully offline for its core features and automatically synchronize local changes with a central cloud database when connectivity becomes available.

Initially, this application is intended for personal use. However, the architecture must support future expansion into a multi-tenant SaaS product.

Target platforms:

- Android
- iOS
- Web-based development preview

Future platforms:

- Dedicated web dashboard
- Desktop application
- Student portal
- Guardian portal

# Mandatory Technology Stack

### Mobile Application

- React Native
- Expo
- Expo Router
- TypeScript with strict mode
- NativeWind
- React Native Reusables
- Lucide React Native
- React Native Reanimated
- React Native Gesture Handler
- React Hook Form
- Zod
- Zustand
- Expo Image
- Expo SecureStore
- Expo Network
- Expo Localization
- Expo Haptics
- Expo Local Authentication

### Backend

- Node.js LTS
- Fastify
- TypeScript
- REST API
- Drizzle ORM
- Drizzle Kit
- Neon-compatible PostgreSQL driver
- Firebase Admin SDK
- Zod
- Pino
- OpenAPI and Swagger
- Fastify Helmet
- Fastify CORS
- Fastify Rate Limit

### Database and Synchronization

- Neon PostgreSQL as the central cloud database
- WatermelonDB as the local database
- SQLite as the native local storage engine
- WatermelonDB synchronization protocol
- LokiJS/IndexedDB adapter for browser development, subject to compatibility verification

### Authentication

- Firebase Authentication
- Firebase Admin SDK
- Firebase ID token verification
- Persistent authentication sessions
- Optional biometric application lock

Firebase must be used only for authentication and necessary notification infrastructure. Do not use Firestore or Firebase Realtime Database for application data.

### Notifications

- Expo Notifications
- Expo Background Task
- Expo Task Manager
- Firebase Cloud Messaging
- Apple Push Notification Service
- Vercel Cron where supported
- PostgreSQL-backed persistent job records

### Development and Infrastructure

- pnpm
- Turborepo
- Git
- GitHub
- GitHub Actions
- Vercel for backend hosting
- Expo EAS Build
- Expo EAS Update
- ESLint
- Prettier

### Testing

- Vitest
- Jest
- React Native Testing Library
- Fastify Inject
- Playwright
- Maestro
- Firebase Test Lab where available
- Cloud-based native device testing

Use current, stable, mutually compatible package versions. Verify compatibility using official documentation before installation. Do not blindly install the latest version of every package.

# Strict Technology Restrictions

Do not use:

- Supabase
- PowerSync
- Firestore as the application database
- Firebase Realtime Database
- Render
- A separate synchronization server
- A separate Expo SQLite database alongside WatermelonDB
- A fully custom synchronization engine replacing WatermelonDB
- PostgreSQL logical replication for mobile synchronization
- Unnecessary Redis infrastructure
- Unnecessary microservices
- Paid services without explicit approval

The initial infrastructure cost target is $0, subject to service eligibility, free-tier limits, and commercial usage restrictions.

Never bypass provider usage policies to achieve zero-cost hosting.

# Student Management Requirements

Each student profile must support:

- Full name
- Optional profile photo
- Phone number
- Guardian information
- School or institution
- Class or grade
- Multiple subjects
- Address
- Optional location reference
- Tuition start date
- Tuition type
- Individual or group tuition
- Monthly fee
- Billing method
- Weekly class frequency
- Session duration
- Preferred class days
- Notes
- Active, paused, archived, or discontinued status

Implement complete offline CRUD.

Support student search, sorting, filtering, and archiving.

Financial history must remain available after a student is archived.

# Scheduling and Attendance Requirements

Implement recurring tuition schedules.

Support:

- Multiple classes per day
- Weekly recurring schedules
- Custom class duration
- Schedule exceptions
- Holiday handling
- Class cancellation
- Class rescheduling
- Makeup classes
- Travel buffer
- Schedule conflict detection
- Available time slots

Class session statuses:

```text
Scheduled
Completed
Absent
Cancelled
Rescheduled
```

Support attendance records, lesson topics, class notes, homework, and actual class duration.

Recurring schedule edits must not incorrectly modify historical completed classes.

Store timestamps consistently and handle timezone conversion correctly.

Default timezone:

```text
Asia/Dhaka
```

Allow users to change their timezone.

# Billing and Financial Requirements

This is one of the application's most important modules.

Support three billing models:

1. Calendar-month billing.
2. Joining-date-based monthly billing.
3. Class-based billing.

Example:

A student starts tuition on December 12 with a monthly fee of BDT 5,000. The application must correctly calculate that student's billing periods and payment due dates according to the configured billing method.

Handle month-end dates, leap years, shortened months, paused tuition, and billing plan changes.

Automatically identify:

- Upcoming payments
- Due payments
- Overdue payments
- Partially paid invoices
- Fully paid invoices
- Advance balances
- Previous outstanding balances

Support:

- Partial payments
- Advance payments
- Discounts
- Adjustments
- Previous dues
- Payment allocation
- Payment receipts
- Payment reversals

Payment methods:

```text
Cash
bKash
Nagad
Bank Transfer
Other
```

Default currency:

```text
BDT
```

Store financial values using integer minor units. Never use floating-point arithmetic for financial calculations.

Use an immutable financial ledger for confirmed payments.

Do not silently overwrite or delete confirmed payment records. Use auditable reversal or adjustment records.

Prevent duplicate invoices using deterministic billing period identifiers and database uniqueness constraints.

Prevent duplicate payments caused by synchronization retries.

Core billing and due-date calculations must work offline.

Do not depend exclusively on Vercel Cron for invoice generation. Implement deterministic, idempotent catch-up processing when the app opens, synchronization runs, or scheduled processing becomes available.
