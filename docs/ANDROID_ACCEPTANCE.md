# TutorFlow Android acceptance

## Build and install

- Use the configured Expo EAS internal `preview` APK for a phone test, not a JavaScript bundle, Expo Go, or an unsigned production artifact. A development-client APK also requires Metro and is not a standalone preview.
- Use client-side Firebase settings and a reachable, authorized dev HTTPS API origin. Never put a Neon URL or Firebase Admin JSON in Expo public configuration. The PC's localhost stops being reachable when the PC is off. For a connected USB test only, a separately scoped local configuration can use ADB reverse; this is not the distributed preview setup.
- Verify app ID, build commit, installation and first launch. Do not enable cloud sync in the test build unless the target is the authorized dev backend and the tutor explicitly opts in.
- No installable APK or phone acceptance is recorded until the build and device evidence exist.

## Test with synthetic students

1. Sign in with a disposable verified tutor, create a student and guardian, close and reopen, and verify SQLite persistence. Sign out; the next tutor must not see the first tutor's data.
2. With the verified session already saved, disconnect networking. Check attendance, make-up changes, homework, exams, recorded payments and expense history. Reopen and verify the data is still there.
3. Open **More → Android reminders** and allow notification permission. Queue a test, lock the phone, and check the notification and sound after about a minute. Retry once with the app backgrounded and verify only one test fires. Compare permission-denied, exact-alarm restricted, and Do Not Disturb behavior. A queued test is not proof of delivery.
4. Create and move a class, mark attendance, record a payment, and verify the pending reminders reflect the new records without duplicates.
5. Turn on **App lock**, leave the app, return and unlock with Android device security. Confirm that canceling the prompt keeps student records hidden. App lock does not encrypt the SQLite database.
6. Open PDF, CSV and TXT exports through the Android share sheet. Verify content with synthetic names and amounts, then cancel sharing.
7. Only on a separate authorized test configuration, opt in to student/guardian background sync. Confirm a reconnect retries pending records, sign-out disables the worker, and schedules, academic records and finances are not transferred.

Android controls notification delivery and WorkManager timing; check the real device rather than assuming a specific time. Do not use real student or payment records for acceptance.

## Preview preflight

From the repo root, use `node --env-file=apps/mobile/.env scripts/check-android-preview.mjs` with the same public Firebase and API configuration intended for the internal EAS preview. For remotely configured EAS variables, provide the equivalent shell environment instead of a local file. Set `TUTORFLOW_ANDROID_TEST_API_ORIGIN` to the exact, separately verified **dev** HTTPS origin. This is a local confirmation value, not a value that needs to be committed or built into the APK. Keep `EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED=0` for normal preview testing.

The script only checks an unauthenticated health endpoint; a pass does not prove Firebase, Neon, EAS, or a phone can sign in. For a deliberately USB-only test, the same command accepts `--usb` and checks an explicit HTTP localhost origin with a port without connecting to it. An Android build with scoped loopback cleartext support and an active ADB reverse tunnel are still required for that route. Do not distribute a loopback-only APK to remote testers.

After EAS authorization and preview configuration are verified, the planned internal build command from `apps/mobile` is `eas build --platform android --profile preview`. This is not a production build or a GitHub push.
