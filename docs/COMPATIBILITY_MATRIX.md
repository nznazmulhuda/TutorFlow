# TutorFlow compatibility matrix

| Layer | Selected track | Verification and constraints |
| --- | --- | --- |
| Runtime / workspace | Node 24.22.1, pnpm 12.15.0, Turbo 2.11.14 | Reuse user-level tools. Lock all project dependencies; Turbo runs with concurrency one. |
| Expo / React | Expo 57.0.34, RN 0.86.3, React 19.2.3, RN Web 0.21.x | Stable Expo 57 template track. Expo 58 was not chosen: upstream WatermelonDB issue reports RN 0.88 / AGP 9 compilation failures. |
| Routing / UI | Expo Router 57.0.x, NativeWind 4.2.7, Tailwind 3.4.x, React Native Reusables-style components, Reanimated 4.5.1, Worklets 0.10.1, Gesture Handler 2.32.x | SDK versions from the Expo 57 template. NativeWind stable rather than v5 RC. Browser rendering still needs a real smoke test. |
| Local data | WatermelonDB 0.28.0 | LokiJS and IndexedDB on web; SQLite adapter native with JSI disabled initially. Separate module entry points. New Architecture is required by RN 0.86. Native Android/iOS build and persistence not yet verified; do not change database or architecture silently. |
| Authentication | Firebase JS 13.4.0 / Admin 14.5.0 | JS SDK on web and mobile; use platform-specific auth persistence (AsyncStorage for React Native). Admin is server-only; token verification needs an authorized project. |
| API/data/runtime | Fastify 5.12.8 / Drizzle 0.45.4 / Neon serverless 1.2.2 / Vercel Node 24 | Local health proof does not touch cloud data. Use Neon HTTP unless interactive transactions require WebSockets; no local Postgres. No deployment yet. |
| Notifications / tasks | Expo Notifications 57 / Background Task 57 / Task Manager 57 | OS-controlled schedules; background task timing is not a clock alarm and not supported on web. Native lock/app-closed checks needed. |
| Test chain | TypeScript 6.0.3, Vitest 5.1.2, Jest 29 + jest-expo 57, Playwright 1.65.2, EAS / Maestro Cloud / Firebase Test Lab | Existing Chrome; one worker. Native EAS APK plus cloud test runs require authorized accounts and confirmed quotas. No local emulator. |

Sources: [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/), [Expo monorepos](https://docs.expo.dev/guides/monorepos/), [stable NativeWind](https://www.nativewind.dev/docs), [React Native Reusables](https://reactnativereusables.com/docs/installation/manual), [WatermelonDB setup](https://watermelondb.dev/docs/Setup), [upstream native issue](https://github.com/nozbe/watermelondb/issues/1969), [Firebase Auth](https://firebase.google.com/docs/reference/js/auth), [Drizzle with Neon](https://orm.drizzle.team/docs/connect-neon), [Fastify on Vercel](https://vercel.com/docs/frameworks/backend/fastify), [Expo Background Task](https://docs.expo.dev/versions/v57.0.0/sdk/background-task/), [Expo cloud Maestro](https://docs.expo.dev/tutorial/cicd/e2e-tests/).
