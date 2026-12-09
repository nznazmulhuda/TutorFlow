# TutorFlow Web acceptance checklist

## What has been verified

- Repository-wide lint and TypeScript checks passed.
- The local `pnpm test` run passed 82 tests: 52 validation, 19 API, 9 mobile unit, and 2 synchronization checks. The interrupted-push sync test intentionally retries the same record; WatermelonDB logs its reconciliation diagnostic, then the duplicate/rollback assertions pass.
- The core routes have responded in Expo Web smoke checks. An HTTP 200 is not a signed-in interaction pass.

## Before promoting development to production

Use a disposable browser profile or the isolated synthetic Playwright fixture. Use invented names, dates, and amounts. Never put sample entries in the real tutor's browser profile or enable cloud sync for these checks.

| Area                 | Test                                                                                                                                                          | Expected                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Account and storage  | Sign in with the fixture, create a student and guardian, reload, then sign out and try a second test account. Try opening the same account in another tab.    | Records persist only in the original account. The second account cannot read them; the extra tab cannot write concurrently.               |
| Offline              | Open the workspace once, then block network. Update a student and reopen with the same disposable profile. Restore network and repeat the local read.         | Local records still work. No real cloud writes. Report any reload or persistence failure, not just an offline badge.                      |
| Schedule             | Create two conflicting classes, move one occurrence, cancel another, and record attendance on a makeup.                                                       | Overlap is rejected; original and replacement are linked; attendance is saved once and the Home agenda reflects the change.               |
| Payments             | Check one plan of each supported billing type. Issue due invoices twice, record a partial payment and an advance, apply the advance, then reverse the source. | No duplicate invoices or payments; the reversal restores applicable balances and retains history.                                         |
| Expenses and reports | Correct a test expense into another month; inspect both months, due versus overdue amounts, CSV, and browser Print / Save as PDF.                             | Original remains in history; only the corrected expense counts, exports show the intended month, and PDF excludes the rest of the app UI. |
| Academics            | Add syllabus items, homework, and graded and ungraded exams. Enter a zero and try marks above the maximum. Open Student progress and switch between students. | Excess marks are rejected, zero is included, ungraded is excluded from the aggregate, and there is no cross-student leakage.              |
| Usability            | Check approved design reference in desktop and narrow browser widths, both themes, keyboard navigation, focus, errors, and text scaling.                      | Main actions stay visible and controls have names, focus and sufficient contrast.                                                         |

## Scope boundaries

Signed-in browser acceptance is pending. Broader device, real Firebase/Neon, native notification/biometric, Android build, and production release verification are separate steps. Academic and finance records are currently browser-local. The local student/guardian sync proof does not establish cross-device sync for other collections. Keep changes on local `dev` until push is explicitly authorized.
