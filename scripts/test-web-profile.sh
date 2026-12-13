#!/usr/bin/env sh
# Local synthetic fixture. The runner intercepts all non-fixture traffic.
set -eu
# Keep Expo's env-inlined transform cache separate from the normal browser build.
fixture_cache="$(mktemp -d)"
trap 'rm -rf -- "$fixture_cache"' EXIT
# Node reads TMPDIR on Linux and macOS, but TEMP/TMP on Windows.
export TMPDIR="$fixture_cache" TEMP="$fixture_cache" TMP="$fixture_cache"
EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 EXPO_NO_DOTENV=1 \
  EXPO_PUBLIC_FIREBASE_API_KEY=fixture-key \
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=tutorflow.example.test \
  EXPO_PUBLIC_FIREBASE_PROJECT_ID=tutorflow-fixture \
  EXPO_PUBLIC_FIREBASE_APP_ID=fixture-app \
  EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED="${TUTORFLOW_SYNC_FIXTURE:-0}" \
  EXPO_PUBLIC_TUTORFLOW_API_ORIGIN=http://127.0.0.1:4175 \
  pnpm --filter @tutorflow/mobile exec expo export --platform web --max-workers 1 --output-dir dist-profile-fixture
pnpm exec playwright test --config=playwright.profile.config.ts
