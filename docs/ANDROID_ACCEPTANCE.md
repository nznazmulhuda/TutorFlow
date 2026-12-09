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

## Offline-to-Neon acceptance for the release candidate

Do this only after approving the test build, selecting the non-production
API/Neon branch, and obtaining an Android phone or an authorized hosted
native device. Use two disposable verified Firebase accounts. Record the
app commit, Android version, API deployment commit, test branch name and
migration journal head. Do not paste credentials, tokens or real records
into evidence.

| Scenario                          | Expected evidence                                                                                                                                                                                                                              |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First sign-in, then airplane mode | First sign-in requires internet. A previously verified account opens offline after force-closing without clearing app storage.                                                                                                                 |
| Offline writes and app reopen     | Add a synthetic student and guardian, move and complete a class, save homework/syllabus/exam and a marked payment/expense correction. Reopen before reconnecting; every record remains visible and the sign-out check reports pending changes. |
| Reconnect and repeat              | Verify all enabled domains in More → Cloud sync. Interrupt and repeat while a push is in flight; query the approved Neon branch for exactly one intended row or audit operation per fixture.                                                   |
| Peer and account isolation        | The same tutor on a clean second device receives each record once; the second Firebase account receives none of the first tutor's rows.                                                                                                        |
| Conflicting attendance            | Two devices finalize the same occurrence differently; the conflict pauses sync and leaves local data in place with no duplicate on the server.                                                                                                 |
| Financial atomicity               | A correction's two records are both present or both absent, and the invoice balance cannot be spent twice across devices.                                                                                                                      |

The local integration suite reopens disk-backed Watermelon/Loki and PGlite
fixtures with synthetic records. That is not native Watermelon/SQLite
force-stop evidence, and PGlite is not a hosted Neon connection. Release only
after separately verifying the actual app and test backend.

## GitHub Actions QA APK

A push to the separate `qa/android-apk` branch runs **Android QA APK** on a
GitHub-hosted runner. It creates a standalone, minified ARM64 Release APK,
checks its signature, package, non-debuggable status and ABI, then uploads the
APK and SHA-256 under **TutorFlow-QA-ARM64**. Download the artifact from the
workflow run and extract the APK. The QA package is separate from production;
no Play Store submission, main-branch change, or backend deployment occurs.

For an authenticated build, set the repository's QA Firebase public client
variables and the reachable dev API origin named in the workflow. Without the
QA API origin, the APK is for installation and launch checks only. Sync flags
stay off in this workflow. Do not place a Neon URL, Firebase Admin credential,
or real data in the build or any GitHub artifact.

The default run uses a one-off QA signing key. A following build cannot upgrade
it in place unless both builds share the same configured QA keystore. Do not
uninstall a copy holding unsynced records just to install a newer APK.
