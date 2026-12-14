# TutorFlow progress

## Milestone 0: Local proof verified; native/cloud pending

- Installed dependencies in the local pnpm workspace and verified a frozen install, peer compatibility, TypeScript, Fastify HTTP and the unit tests.
- Expo Web export and existing Chrome offline CRUD with reload after IndexedDB commit passed. No claim of crash durability, native notifications or an installable APK.
- Isolated test proved two WatermelonDB clients syncing through Fastify, including retry after a failed push and deletion. This used synthetic in-memory data, not Firebase or Neon.
- Expo config introspection passed. Expo Doctor left the New Architecture metadata warning visible; native EAS build and SQLite verification are pending.
- EAS and Firebase say no authorized sign-in. Vercel and Neon cloud identity are not verified. GitHub connector identity is verified, but nothing was pushed.
- Next: user-controlled Expo login, verify available free quota, link an authorized test project, build an Android development binary in EAS, and test native SQLite. Then verify Firebase/Neon/Vercel when the intended accounts are authorized. Keep full product work behind this compatibility gate.

## 9 December: Full brief and EAS follow-through

- Preserved the exact approved project spec and 1536 × 1024 design in `docs/source/PROJECT_SPEC.txt` and `docs/design/tutorflow-approved-ui.png`.
- Verified Expo CLI login and Free quota (0 of 15 Android builds used at initial check). Linked `@nazmulhudanahid/tutorflow` and submitted one Android debug compatibility build: `f28db595-3449-4c95-8803-90d2c5c62727`. No production key or paid resource was used. Do not confuse a debug development client with a standalone APK.
- Wrote project docs, added ESLint/Prettier and an untriggered GitHub Actions workflow. Latest local lint, format, TypeScript, units, injected sync, and Chrome offline CRUD passed.
- Android and iOS Metro Hermes bundles exported locally. This verifies JS dependency resolution, not compilation or runtime SQLite. Native Maestro proof is prepared but not run.
- Added a fail-closed Firebase Admin token-verification boundary and local tests for missing, revoked, verified and unconfigured sessions. The real Firebase/Neon/Vercel integration remains unverified.
- Milestone 0 is not marked fully accepted until the pending native/cloud verification is resolved or explicitly scoped. Continue compatible foundation work without making production data or deployment changes.
- Added shared Zod validation as foundation work: Dhaka/BDT defaults, verified time zone, date-only input, and safe integer minor units; spoofed ownership fields are rejected. Three new unit tests passed.

## 9 December: Browser-first development

- User deferred Android builds and will test using Expo Web on the Ubuntu desktop. The scheduled Android check is disabled; no new build is requested. Native compile and device behavior are not browser acceptance criteria for the current work.
- Expo Web served the compatibility probe at `http://localhost:8081`. This is a development preview, not the finished dashboard or a public deployment.
- Added the first typed Drizzle schema for tutor settings, students, guardians and their links, with tenant-aware primary and foreign keys. Schema metadata tests verify composite references and safe defaults; migration generation, actual PostgreSQL enforcement, and live cloud integration remain to be verified.
- Added a browser sign-in preview using the approved dark teal tokens and Firebase email/password session adapter. Registration, sign-in, verification, password reset and sign-out use the Firebase SDK when configured; without configuration no credentials are accepted and no provider requests are sent.
- Browser export, strict TypeScript, lint, local unit and sync tests passed. Chrome verified offline CRUD and the unconfigured sign-in route at 390px and 1440px. The authenticated flow, tutor profile setup, primary tabs, and live Firebase/Neon/Vercel verification are not yet complete.
- Fixed the development-only NativeWind color-scheme error. The local Expo Web server was restarted in watch mode on the same address; isolated Chrome loaded the sign-in route without uncaught errors.
- Generated the first Drizzle PostgreSQL migration and applied it to an isolated embedded PostgreSQL fixture. Tests verified local defaults, valid same-tutor links, rejection of cross-tutor and duplicate links, and rejection of negative tuition. No external database was contacted.
- Implemented the tutor profile API foundation with shared input validation and atomic profile/settings persistence. Tests combine Fastify with the isolated migrated PostgreSQL fixture and verify tutor isolation and rollback. The browser onboarding form is not yet wired to the endpoint; Firebase and Neon live verification are still pending.
- Connected verified browser sessions to profile onboarding. Chrome's isolated fixture passed sign-in, verified-email routing, name and time-zone save, reload without rewriting, and sign-out. The Fastify profile route now handles only an explicitly configured browser origin and eligible headers; real requests still require a verified Firebase ID token.
- Verified these flows using isolated Firebase/browser responses and local PostgreSQL tests. Real Firebase and Neon projects are not connected. Android remains deferred and no milestone is marked fully complete.
- Added a guarded Expo Router workspace with working Home and More tabs, actual saved tutor details, sign-out, and dark/light/system preferences saved per device and tutor. The isolated browser fixture verified signed-out and missing-profile redirects, successful entry after onboarding, persistence across reload, and sign-out. Desktop and 390px layouts were checked. Student, schedule, and payment screens and cold offline re-entry are not yet implemented.
- Added shared student and guardian create validation, including local names, normalized optional fields, integer money and strict ownership/status rejection. Turbo test and typecheck now track shared-workspace dependencies.
- Implemented browser Students add, edit, search, archive, and restore in a per-tutor WatermelonDB/Loki IndexedDB database. The Chrome fixture verified writes with networking off, exact BDT amount persistence after IndexedDB commit, reload and restore, and separation between two tutors using the same browser context. The existing compatibility probe database is unchanged.
- Created private, Git-ignored local API and Expo environment files at the user's request and enabled local API dotenv loading. No live credentials were read or transmitted. A dedicated Neon test branch is required before applying any migrations for a live check.
- Added offline guardian records with an additive v1-to-v2 WatermelonDB migration. The isolated Chromium fixture used the previous student-only bundle to save a student, switched to the new bundle on the same origin, and confirmed the old student stayed. It then added and edited a guardian while offline, verified the linked records in IndexedDB, checked persistence after reload, and confirmed removal does not delete the student.
- Verified that a previously authenticated browser can reopen the existing workspace and records while cloud routes are unavailable, provided its app shell is still served and its Firebase session plus seven-day profile snapshot are retained. Sign-out now offers a confirmation that explains unsynced records stay in this browser. This does not claim cloud sync or offline delivery of the web shell.
- Added verified-email Fastify WatermelonDB pull/push endpoints with an injected embedded PostgreSQL adapter, transaction-scoped tutor clocks, tombstones, conflict rollback and idempotent retries. Local integration tests cover tenant isolation and two WatermelonDB clients recovering from a lost push acknowledgement. Browser sync orchestration and the hosted adapter remain unwired.
- Applied and verified both approved migrations on the owner's dedicated Neon development branch: eight application tables and matching journal entries. Verified Firebase Admin user-lookup authorization using a non-existent test UID, with no account creation or credential disclosure. The local API was reloaded and health-checked. Real browser sign-in/profile writes and production authentication have not been tested.
- Milestone 0 compatibility is now verified for the current browser-only scope: Expo Web/IndexedDB, Fastify, Firebase Admin connectivity, and Neon dev migrations. Android/device testing remains explicitly deferred.
- Wired opt-in browser sync and the Neon WebSocket transaction adapter. The Chromium fixture verified offline edits, failed push recovery, and status feedback. The real Neon dev adapter ran a synthetic student-sync transaction and verified that all fixture writes rolled back. The ordinary API/browser sync flags remain off; a real signed-in browser sync was not run against Neon.

## 9 December: Local scheduling and billing progress

- The private GitHub repository has a development branch and an empty production branch. The local work below remains unpushed at the user's request; GitHub Actions is configured only for pushes to production main.
- Milestone 3 implementation now has weekly schedules, attendance history, one-off rescheduling, cancellation, and makeup with linked occurrence identity. Rules and finalized attendance snapshots are separate. Full browser migration and interaction QA remain open.
- Milestone 4 has calendar-month, joining-date monthly, and class-count calculations with integer minor units. The local per-tutor billing store can persist student-specific plan versions and issue closed-period invoice snapshots on demand. Repeat catch-up skips the same invoice and excludes already billed classes, even with backfilled history. A class moved to a replacement keeps the original class identity for billing.
- Billing is not yet exposed in the UI or synced. Payment ledger, invoice and payment controls, optional explicit proration/adjustments, receipts, expenses, and export are pending. Partial cycles at a plan switch are not silently priced. No real invoices were created by development checks.

- Added an append-only local payment ledger and additive billing database migration. A recorded payment may be allocated to its student's invoices; unallocated money is tracked as an advance. Retrying an identical command does not add another entry. An explained reversal restores balances without deleting the original entry. These are bookkeeping records, not money transfers. Payment entry and receipt UI, applying existing advances, discounts/adjustments, expenses, exports, and browser migration QA remain pending.

- The Expo Web Payments screen now lets tutors select a student, set a local billing plan, catch up closed invoice periods, review due/overdue balances and advances, and record or reverse an offline payment. It only records money already received. Full interaction and migration QA, receipt/export, adjustments, expenses, and cloud sync are still open.

- Payments now has a local receipt preview with a stable reference and reversal status, a text receipt download, and a selected-student CSV statement. Exports run in the browser without network calls; the CSV omits free-form notes and guards formula-like cells. Focused synthetic tests cover exact decimal formatting, student scoping, CSV quoting, and reversals. Expenses, credits and adjustments, and full browser QA remain open.

- Invoices now support reasoned discount, credit, and debit entries in the local append-only ledger. Reductions cannot erase money already applied to an invoice. A full waiver is not counted as cash received. Payments and CSV statements display adjustments without rewriting the source invoice. Expenses, allocating existing advance balances, and full browser QA still remain.

- Added local tutor expenses in Payments, separate from individual student statements. Supports dated travel/materials/printing/other expenses, an exact BDT monthly total, and reasoned reversal entries that retain history. The billing database upgrade only adds an expense table. Browser migration and full acceptance checks are deferred; applying a previously recorded advance to an invoice remains open.

- Payments can now apply previously recorded advances to an invoice of the same student. The ledger links each allocation to its original payment and rejects amounts above the source balance or invoice balance. Reversing the original payment unwinds its allocations without removing history. Statement CSV includes these entries. Full browser QA still remains; the phase is not yet marked accepted.

- Billing now supports student-specific dated pause records with reasons. A fully paused monthly cycle is skipped; a partial pause keeps the existing fee unless the tutor records an adjustment. Classes on paused dates are excluded from class billing. A pause cannot overlap an already issued invoice; immutable invoice history is preserved. The new browser database migration adds only a pause table.

## Milestone 5: Local dashboard started

- Home now shows a read-only summary of active students, today's local class agenda, and outstanding/overdue balances of already issued invoices. The agenda substitutes rescheduled times, preserves saved results, and excludes cancellations from the class total. It does not issue invoices or write finance data. Synthetic tests cover timezone boundaries, cancellations, replacement identity, and exact balances. Syllabus, homework, examinations, marks, and broader reporting remain to be built.

- Added a student-scoped offline homework view under More → Homework. Tutors can add a title, instructions and optional due date, then move work from assigned to submitted to reviewed. Archived students' history is readable but not editable. Homework lives in a new, tutor-isolated browser store without changing existing schemas or enabling sync. Type checking, three synthetic homework rules and the Expo route smoke check passed; signed-in browser interaction QA is still pending.

- More → Syllabus now stores subject/topic lists per student in a dedicated local browser database. Tutors can move topics among planned, in progress and completed, with a per-student rollup and read-only history for archived students. It does not write to the server or alter existing storage. Syntax/type checks, the Expo route response and synthetic validation passed; signed-in browser interaction QA is pending. Exams and marks are next.

- More → Exams now records dated subject-specific exams, total marks, earned marks and an optional tutor-entered grade per student. Marks use exact hundredths, distinguish missing results from zero, and are checked against the exam maximum. An archived student's exam history is read-only. The records use tutor-isolated local storage without changing remote data. Focused tests and the Expo route smoke check passed; signed-in browser flow and student progress reporting remain open.

- More → Student progress shows read-only per-student syllabus completion, homework stage counts, and exam history. The aggregate result weights graded exams by total available marks, excludes ungraded exams, and includes actual zero scores. No records or permissions are changed. Focused tests and Expo route smoke check passed; signed-in browser acceptance and financial reports remain open.

- More → Monthly finances reports recorded payments, expenses, and net by month, with payments by student and expenses by category. Reversals remove the corrected entry from its original month; advance allocations and invoice adjustments do not count as new money. All arithmetic stays in integer minor units until display. The outstanding report view and report exports are still open, along with full signed-in browser QA.

- Monthly finances adds a separate current outstanding report for issued invoices, grouped by student and split into overdue, due today, and upcoming. It also downloads a monthly CSV from the browser without sending names or amounts to a server. CSV text cells guard against spreadsheet formula interpretation, and amounts are explicitly labeled in BDT minor units. PDF export and signed-in browser acceptance remain open.

- The monthly finance screen now opens an isolated, local browser print view with summary, payment and expense breakdowns, and dated outstanding balances. Choose “Save as PDF” in the browser dialog. Private data is rendered as plain text in a blank frame, never uploaded. Type checks, shared validation tests, and Expo route smoke passed; the actual PDF/print dialog is part of later browser QA.
- Milestone 5 core Web sections are implemented but not formally accepted. Caveats still include expense editing via reversal/re-entry rather than overwriting, local-only academic and financial records, and no signed-in end-to-end acceptance or native/production verification.

- Expenses can now be corrected from history using prefilled details and a required reason. The original is retained and a reversal and replacement are added in one local transaction. Retry IDs prevent duplicate correction entries; financial reports use the corrected dates and amounts. Full browser interaction QA is still pending.

- Local Web readiness pass: lint, typecheck, and all 82 tests from `pnpm test` passed (52 validation, 19 API, 9 mobile unit, 2 sync). See [WEB_ACCEPTANCE.md](WEB_ACCEPTANCE.md) for the remaining synthetic and signed-in browser checks. This does not certify the native or production milestones.

## Android development

- Android workspace sign-in now uses Firebase Auth's React Native persistence and opens the shared tutor UI, backed by separate account-scoped WatermelonDB SQLite stores. No Web browser records are copied to the phone. The Android JavaScript export passed; SQLite bridge behavior and Firebase sign-in on a device still require verification.
- Android files use Expo secure IDs and the local system share sheet for TXT receipts and CSV reports. Local notifications are opt-in from More, using generic lock-screen-safe text, a seven-day rolling window, stable keys, and refresh on route changes and foreground. Android permission, exact-alarm behavior, and lock-screen delivery still need device testing.
- This checkout's API origin is loopback. Physical-device sign-in/profile needs an authorized reachable HTTPS dev API, or a connected device with ADB reverse and a test configuration that permits loopback HTTP. No production deployment or Android APK has been made yet.

- Android's optional device app lock uses Android authentication when returning from the background; it does not encrypt the application database. Finance PDF export uses the local print engine and share sheet. Reminder reconciliation also runs after saved student, schedule, attendance, invoice and ledger changes. Native share, biometric and notification interactions still require testing on a phone.

- Android can now retry the existing student/guardian sync when connectivity returns or the app comes forward. It uses Expo Network and AppState and is disabled unless the environment explicitly opts in. No live flags were changed. Headless background sync, remote push, and on-phone acceptance remain separate.

- Android development continues in a Cloud checkout cloned directly from GitHub dev, without copying PC secrets. User requested local commits only; no further push is authorized.
- Android background student/guardian sync uses OS-controlled WorkManager scheduling, disabled unless the test build explicitly enables student sync and the signed-in tutor opts in. It checks the saved verified profile, current authenticated account and connectivity; signing out removes its authorization. Schedules, academics and finance remain local. Native timeout no longer depends on unsupported AbortSignal static helpers. Device execution, remote push notifications, and the test APK are still pending.

- Android notification settings include a local one-minute test and an Android app settings shortcut. One queued tester alert per account is retained, normal reminder reconciliation does not remove it, and disabling reminders or signing out clears it. See [ANDROID_ACCEPTANCE.md](ANDROID_ACCEPTANCE.md) for the phone flow and build prerequisites. Actual lock-screen delivery and the APK remain unverified.

- Android confirms successful attendance, schedule changes and recorded payments with system haptics. Haptics are best-effort and never determine whether a save succeeded. The current Cloud EAS CLI has no logged-in account; no EAS build or APK was produced by the Cloud session. The PC-side build's final result cannot be checked while the PC is off.

- A local Android preview preflight now checks client-only config, explicit HTTPS dev origin and the unauthenticated TutorFlow health endpoint, with a separate USB-only validation mode. Five synthetic tests cover blocked origins, credentials, accidental sync and health checks. No real API credentials were entered. Cloud EAS is signed out, the configured dev API remains PC-local, and the phone APK cannot yet be delivered.

- APK compilation was stopped at the user's request. Cloud sync work comes next; do not start an APK build again until requested.
- Added an additive PostgreSQL migration and opt-in authenticated WatermelonDB endpoints for homework, syllabus and exams. The backend uses the existing transactional per-tutor revision clock, checks the student belongs to the same tutor, validates each domain payload, preserves tombstones, and permits only supported status/marks changes. Synthetic PostgreSQL/Fastify tests cover retry, tenant isolation, rollback and stale changes. This is backend readiness only: the Android client is not wired to these endpoints yet, the Neon migration has not been applied, and scheduling and finance sync remain out of scope for this slice.

- The academic API is now wired into the opt-in client. Homework, syllabus and exams are saved before networking, then sent after their student parent is synced. An actual two-client WatermelonDB / isolated PostgreSQL fixture verified offline creation, interrupted response recovery, no duplicate inserts and tenant isolation across all three collections. Flags remain off, no Neon writes were made and no APK build was started.

### Weekly scheduling cloud foundation (local dev)

- Added recurring weekly rule conflict detection and tenant-safe storage (migration 0003).
- Isolated tests cover retries, revision checkpoints, midnight travel buffers,
  date boundaries, concurrent proposals, student tenant isolation and atomic rollback.
- Makeups, attendance, mobile transport and live Neon validation remain open.
  APK work remains paused.

### Attendance and makeup cloud storage (local dev)

- Weekly schedules, makeup and finalized attendance now share a single server transaction and checkpoint.
- Verified atomic rollback and cross-account separation, plus moved-class timing and duplicate/finalized conflicts.
- HTTP transport, mobile reconnect and live Neon validation remain open. APK stays paused.

### Schedule sync transport and reconnect (local dev)

- Opt-in Fastify endpoint and Android foreground/reconnect wiring for weekly rules, makeup and attendance.
- Isolated two-client round trip passed for offline writes, lost server acknowledgment, retry and tutor isolation.
- Device SQLite/restart, real Neon, large offline backlog handling, conflict resolution and finance remain open.

### Billing plan and invoice sync foundation (local dev)

- Added append-only plans, pauses and deterministic invoices with isolated PostgreSQL tests.
- Server computes invoice amounts and class eligibility from stored inputs rather than trusting the client.
- Payment ledger, expenses and Android billing transport remain open.

### Payment ledger sync foundation (local dev)

- Payment records, allocations, adjustments and reversals use the same append-only billing checkpoint.
- Tests cover atomic rollback, retry after a successful transaction, tenant isolation and two devices competing for the same invoice balance.
- Expense sync, Android billing transport and live verification remain open.

### Expense and correction sync foundation (local dev)

- Expenses do not need a student; corrections append a reversal and replacement atomically in the billing checkpoint.
- Covered interrupted or incomplete correction, duplicate reversal, tenant isolation, retry and future date rejection.
- Authenticated HTTP, Android replay and live verification remain open.

### Billing transport and reconnect (local dev)

- Opt-in API and Android replay now cover plans, pauses, invoices, ledger and expenses in one checkpoint.
- Synthetic reconnect passes even after losing the response, including same-day dependent ledger rows and an expense correction.
- Large queue/conflict recovery and native-device/live Neon verification remain open. APK remains paused.

### Audited local conflict protection (local dev)

- Scheduling and billing preflight conflicting cloud rows before changing local data.
- A simulated second device with different attendance keeps its pending local result and does not insert a duplicate.
- Remaining rollout work includes explicit reconciliation, large offline queues, broader spec coverage and native/live validation.

### Academic backlog reconnect (local dev)

- Academic queues honor both count and UTF-8 byte caps and replay independent records sequentially.
- A two-client synthetic test lost the second response and recovered all 261 queued records exactly once.
- Large scheduling/financial aggregates, explicit conflict resolution, and native/live QA remain open.

### Sign-out and offline records (local dev)

- Sign-out checks pending changes across Students/Guardians, Schedule, Billing, Homework, Syllabus and Exams.
- An unreadable store or timeout gives an explicit unknown status, not a false success.
- Users can stay signed in or sign out without clearing local records. Reopening the signed-out workspace requires online sign-in to the same account.

### Bounded large scheduling and billing batches (local dev)

- Added shared 750-row and 4 MiB atomic request limits; the app keeps local changes on oversized requests.
- Isolated fixtures accept more than 250 records and reject a late invalid expense without partial commit.
- Hosted timeout tuning, above-limit staged replay and real-phone verification remain open.

### Manual workspace sync (local dev)

- More now has Sync now for all enabled domains, showing the result per domain and whether changes remain local.
- Tests cover ordering, dependent and independent failures, and aborting when the user session changes.
- Cloud flags remain off by default; hosted and physical Android testing are still pending.

### File-backed reopen and staging acceptance (local dev)

- Synthetic homework and expense writes survive a disk-backed local reopen while offline.
- After losing a billing acknowledgement, both client and PostgreSQL fixture reopen and replay without duplicate rows.
- APK remains paused. The native SQLite, verified Firebase and hosted Neon release tests are still unrun.

### Student conflict review (local dev)

- More → Cloud sync compares differing student profile fields and asks which copy to use.
- Two synthetic clients verify both choices, stale-screen rejection, no prompt for unchanged values and unrelated uploads continuing.
- Other domains and over-cap staged uploads remain open; this code is not in the current Android QA build.

## 13 December: Windows handoff, browser coverage and student status

- Re-verified the source on a Windows PC. The signed-in browser fixture no longer matched the redesigned screens and failed; it now matches them, covers student status, and in its sync variant requires a real pull.
- Fixed two Windows-only tooling faults: the lint and format globs, and browser-fixture cache isolation, which let a sync-off build be reused for the sync variant.
- Students can now be set to active, paused or discontinued, with a Discontinued filter. Home and reminders already skip non-active students' upcoming classes. Billing does not read this status; tuition pauses remain a separate record in Payments.
- Fixed clipped tab labels and missing spacing between page sections in Expo Web. Native layout was not checked.
- Passed: typecheck, lint, 126 unit and sync tests, web export, 3 persistence tests and both synthetic signed-in browser variants. No Firebase, Neon, Vercel, Android or iOS check was run.

## 13 December: Phone UX and performance pass

- Dates are picked from a calendar and class times take a number pad, replacing typed `YYYY-MM-DD` and `HH:MM` text. Times show as 12-hour on Home and Schedule.
- Android back closes in-screen views first; More screens have a back arrow; forms stay above the keyboard; native sign-in remembers the device by default.
- Student details link to Call, Message, Payments, Homework and Progress. Home class rows open the class session and Due opens the due filter. Single-student pickers preselect.
- Report months change with arrows, and the six-month trend reads the ledger once instead of once per month. Reminders no longer recalculate on every screen change.
- The CI workflow on `dev` now builds two signed QA APKs: arm64-v8a (phone) and x86_64 (emulator).
- Verified locally on Expo Web with synthetic data. Keyboard, back button, dialer links and performance on Android are not yet verified on a device.

## 13 December: Emulator QA fixes and approved-design pass

- Emulator QA (Android 14 x86_64, QA release APK) found: session lost after restart for accounts created in the app, stale outstanding total after an invoice was issued, content under the status bar, form errors off screen, nearly invisible off switches, extra loading screens after sign-in, and reminders that Android may delay.
- Changes: registration now honours "Remember this device"; Home opens from the saved profile while the server check runs behind it; one splash screen; Students, Payments, Schedule, Settings and Notifications reworked toward `docs/design/tutorflow-approved-ui.png`; reminder settings link to the exact-alarm permission.
- Checks: typecheck, lint, unit and sync tests, the 3 web persistence tests and both signed-in web fixture variants passed. Web results are not native validation.
- Local Android development build: JDK 17, SDK 36 and NDK 27.1 on D:, Node 24.22.1, Metro bound to localhost.
- Times are entered as 12-hour with AM/PM and stored as 24-hour; the plain "Checking app lock" page is replaced by the splash. Checked on the emulator development build: session survives restart, add student, add weekly class, class session. Cloud sync is enabled only in the local development server; the hosted API answers it with 503, so sync is not working yet (server flags and database migration state unverified).

## 14 December: Batches and tuition setup

- A new student is now Single or Batch. Single takes first and last date, subject, one of the three payment types with its fee, and a fixed weekly time or flexible time. Batch takes only the batch and joining date.
- More → Batches creates a batch and adds new or existing students. Each student gets their own billing plan and class routine from the batch. Students of one batch share a time slot; other overlaps are still refused, now inside the schedule store.
- Flexible students have no routine; classes are added as one-time classes. A tuition last date stops later billing cycles.
- Limits: batch definitions and membership stay on the device (classes and plans use the existing sync). One batch per student. No editing or removing a batch or member yet, no per-student fee in a batch, and attendance is still marked one student at a time.
- Passed: typecheck, lint, unit and sync tests, 3 web persistence tests, both signed-in web fixture variants. On the Android emulator development build: create batch, new and existing student into it, time clash, flexible student with a one-time class, billing plan, restart. No cloud, hosted or physical-device check; batch attendance and invoicing were not exercised on the emulator.

## 14 December: Per-tuition terms, teacher profile and Android stress test

- A student can now hold several tuitions (batches and single), each with its own billing plan chain, discount, classes-per-month target and absent-class rule. Added: stop a tuition, change a discount from a date, change a batch's fee or time from a date, remove a batch member, "Mark all present", count/skip a missed or cancelled class, and a teacher profile stored on the device only.
- Fixed during testing: invoices were issued only after opening each student, so Home and lists showed ৳0; invoices of two tuitions looked identical; a moved class gave no confirmation; the chosen student could be scrolled out of view in Homework, Exams, Syllabus and Progress; the on-screen receipt omitted the tutor name.
- Stress test on the local Android 14 x86_64 emulator (development build, synthetic data): 16 students, 3 batches, attendance, payments, expenses, academics and management flows, screen recorded to `App Test Recordings/` (git-ignored; Playwright empties `test-results/`, so nothing worth keeping belongs there).
- Not verified: sign-in and registration, cloud sync and the hosted API (sync is off in this build), iOS, a physical phone, and real class-reminder timing. Teacher profile does not sync.
- Not built: automatic fee reduction for missed classes, percentage or expiring discounts, one-off admission or exam fees, holidays, pay-in-advance billing cycles.
- Home now has two sections: single students with their next class, and batches as one row each with a student count. Each shows today's open classes, or else the next one within 7 days. The Classes card counts a batch class once. The Due and Income cards show their amounts.
- A student's actions include WhatsApp, which opens `https://wa.me/<number>`; local numbers are read as Bangladeshi. The emulator has no WhatsApp, so only the link was checked there.
- The API changes for several tuitions per student are not deployed. Deploy the API before sync is switched on in a build.
- Phone sections 26-37 were run on this code. Known limit: a student's discount cannot start on the same date as a batch fee change ("Choose an effective date after the latest plan"). Reminders can arrive late because the exact-alarm permission is not granted. Videos for sections 1-25 were lost and need recording again; several videos from 26-33 are black because of an emulator display fault.

## 15 December: Cloud sync completed for batches and the teacher profile

- Batches, batch members and the teacher profile now sync (migration 0008); the notes above that call them device-only are superseded. Open screens reload when records arrive from another device.
- Server rules that could block a tutor permanently were relaxed: overlapping classes from two devices, classes recorded before a tuition was stopped, and a class recorded after a later invoice.
- In-memory sync: two-client test for the new records (offline, lost acknowledgement, edits on both devices, tenant isolation), plus unit tests for the relaxed rules.
- Android emulator, development build, real Firebase sign-in, local API with an in-memory database: the 17-student test data uploaded in one round with no conflict. After local data was cleared, all 17 tables came back with no differing record, again after offline edits (profile, student, stopped tuition, batch member).
- Not verified: the hosted API with sync on, two physical devices at once, iOS. Migration 0008 is now applied to Neon; the hosted sync flags and the APK flags are still off.
- Records a device pushed came back on its next pull marked as new, and WatermelonDB logged an error for each. They are now applied as updates.
- Security review of the code: every data route needs a Firebase token (with revocation check) and a verified email; SQL is parameterized and scoped by tutor; CSV and PDF output is escaped; no secret was found in the git history. The release build no longer asks for the overlay and storage permissions.
- Open security items: rotate the Firebase service account key; there is no per-tutor request or storage limit on the API; local records are not encrypted by the app and Android backup is on; `pnpm audit` reports 8 advisories in indirect packages (2 high: `@grpc/grpc-js` through the unused Firestore module, `decode-uri-component` through expo-router).

## 15 December: Version 1.0.0 release workflow

- Pushing to `dev` publishes a signed production APK as a GitHub release when the app version is new. The first release needs the two signing secrets. It has not run yet, and the APK was not tried on a physical phone.
