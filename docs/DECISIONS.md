# Decisions

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

- Expo SDK 57 and RN 0.86.3 are the stable proof baseline. Do not swap WatermelonDB because of directory metadata alone; validate an actual native build.
- Native SQLite and browser LokiJS are separate adapters. The browser proof only claims persistence after IndexedDB commit.
- The first EAS build is debug and internal; no production signing or paid tier changes.
