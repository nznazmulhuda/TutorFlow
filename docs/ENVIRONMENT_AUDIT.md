# TutorFlow environment audit

Date: 2026-12-09. Target: Nazmul’s local Ubuntu PC.

## Baseline

Ubuntu 26.10, kernel 7.3.0-11-generic, x86_64, AMD Ryzen 7 5700G (8 cores / 16 threads), 6.6 GiB RAM (2.4 GiB available at scan), 4 GiB swap (2 GiB used), 64 GiB free on the NVMe root volume. Bash; standard user. The Projects directory existed; there was no TutorFlow directory. Initial execution sandbox was read-only and DNS-restricted; the scoped authorized command was required for project writes and registry access.

| Tool                                   | Baseline                                 | Decision                                                        |
| -------------------------------------- | ---------------------------------------- | --------------------------------------------------------------- |
| Node                                   | 24.22.1 via nvm-managed path             | Compatible, reused                                              |
| npm / pnpm / Corepack                  | 11.19.1 / 12.15.0 / 0.36.0               | Compatible, reused; pin pnpm                                    |
| Git / GitHub CLI                       | 2.55.0 / missing                         | Git reused; GitHub CLI optional                                 |
| curl / wget / unzip / zip              | 8.20.0 / 1.25.0 / 6.00 / 3.0             | Reused                                                          |
| Python / make / gcc / g++ / pkg-config | 3.14.8 / 4.4.1 / 15.3.0 / 15.3.0 / 2.5.1 | Reused; no native toolchain installs                            |
| OpenSSL / Chrome                       | 4.0.3 / 158.0.8127.107                   | Reused; HTTPS registry access verified                          |
| PostgreSQL client/server               | psql absent                              | Not needed; Neon driver runs from Node                          |
| Expo CLI / Expo Doctor / Playwright    | No global commands; browser exists       | Install in the workspace; use existing Chrome                   |
| EAS / Vercel / Firebase CLIs           | No global commands                       | Run pinned on demand; cloud authentication pending              |
| Android build stack                    | Not needed for this new project          | No new SDK, NDK, emulator, or JDK; leave old projects untouched |

PATH already resolves local nvm Node and pnpm. No shell profile changes. apt, snap and npm/pnpm are available. Baseline found no cloud auth tokens/configs among the checked variables and locations; do not infer a signed-in account from public website reachability. npm registry, Expo API, Vercel and Neon endpoints were reachable with scoped network permission. GitHub API returned HTTP 403 on the anonymous probe; this is not proof of an auth failure. Firebase public site was reachable. No cloud resources, paid services, or credentials were created.

## Resource budget

Prefer one dev server and one browser test worker at a time. Plan for roughly 2 to 4 GiB of transient free memory and initially 2 to 5 GiB additional disk for JS dependencies, caches and export artifacts. These are estimates, not measured requirements. Use EAS for native builds and cloud tests; no swap, firewall, kernel, or OS policy changes.

## Gate

Native SQLite, background execution, notifications, cloud credentials and deployment are separate checks. Never count prebuild or browser export as native validation.

## Verified after setup

- Scoped writes created ~/Projects/TutorFlow and initialized a local Git repository. Node, npm, corepack, pnpm, Git, Chrome and all system packages kept their original versions. Project dependencies were installed using the official npm registry: package manifests and pnpm lockfile are the reproducible record. Frozen installation succeeded; no peer dependency mismatches.
- pnpm initially refused unreviewed dependency lifecycle scripts. The optional Firebase utility and protobuf scripts are explicitly denied for this proof. Firebase Admin changed from the just-published 14.6.0 candidate to 14.5.0 without an age-policy exception. No global package or browser download was needed.
- TypeScript 6.0.3 checks the application source in both workspaces. The API skips checking vendor declaration files because unrelated optional Drizzle database drivers are not installed. Fastify served /api/v1/health over loopback. Vitest and Jest passed.
- Expo Web exported successfully. Playwright used the existing Chrome and proved offline create, read, update and delete of synthetic rows, then verified IndexedDB commit before refreshing and reading them again. An earlier immediate refresh lost an uncommitted write; Loki autosaves asynchronously. Abrupt tab closure before commit and simultaneous multi-tab writes are not validated.
- Local compatibility sync used two real WatermelonDB clients with Fastify injection and synthetic in-memory records. Failed push retained pending changes, retry succeeded, and the second client received create, update and delete. No authenticated remote or durable server-side sync was tested.
- Expo config introspection passed. Expo Doctor: 20 of 21 checks passed. Directory verification flagged WatermelonDB as untested on New Architecture and simdjson as lacking metadata. The check is not suppressed; Android and iOS require actual EAS builds and device verification.
- About 901 MB of local node_modules and 1.7 MB of exported web files measured before the final pass. This is not APK size. Test-only servers bind to loopback and terminate when tests finish.

## Cloud access

| Service           | Observed                                                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub            | Connected account verified as nznazmulhuda. Local Git works; no remote was created or pushed.                                                                    |
| Expo EAS          | EAS CLI 28.2.0 ran from user npm cache; whoami confirmed not logged in.                                                                                          |
| Vercel            | CLI 68.9.0 ran from npm cache; whoami did not establish a signed-in session. No deploy.                                                                          |
| Firebase          | CLI 15.38.1 ran from npm cache; no authorized accounts. No Firebase project or auth session was created.                                                         |
| Neon              | Public console reachable; no verified credentials or DATABASE_URL. No database created or modified.                                                              |
| Firebase Test Lab | Correct testing.googleapis.com and toolresults.googleapis.com hosts resolved and returned responses; no authenticated project, quota or device session verified. |
| Maestro           | Cloud runner route documented. No cloud run or quota verified.                                                                                                   |

**Final local readiness: READY WITH LIMITATIONS.** Native and authenticated cloud checks are open, so Milestone 0 is partial. First unblock the EAS sign-in for an authorized development build; verify free-tier eligibility before initiating anything billable. Do not advance to the full app while the native WatermelonDB gate remains unresolved.

Current Expo state: authenticated as nazmulhudanahid; Free-plan quota confirmed and one Android compatibility build submitted. The earlier unauthenticated finding is retained above as the initial audit.

## 13 December: Windows PC

The sections above describe the earlier Ubuntu PC. This checkout is on Windows 11 with Node 22.22.0 (the project pins 24.x), Git 2.54, Python 3.14 and installed Chrome. The folder has no `.git` directory, so history and branch state could not be checked. pnpm was not on PATH and Corepack 0.34.0 could not start pnpm 12.15.0; it was run from a temporary folder outside the project. Dependencies installed from the unchanged lockfile. No system software was changed.

The Playwright configs call `python3` and the profile script needs `sh`. Run from Git Bash with a `python3` command available.
