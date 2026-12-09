# Application Size and Performance

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

A previous small React Native application exceeded 300 MB. Avoid repeating that problem.

Use:

- Hermes
- Production release builds
- Android App Bundle for Play Store distribution
- ARM64 release APK where appropriate
- R8 minification
- Resource shrinking
- Optimized native dependencies
- Compressed images
- Lightweight fonts
- Tree-shaking where supported
- Efficient database queries
- Virtualized lists
- Indexed database columns
- Incremental synchronization
- Efficient React rendering

Performance targets:

```text
ARM64 release APK:       40 MB or less
Play Store download:     25 MB or less
Cold startup:            Approximately 2 seconds or less
Typical local CRUD:      Approximately 100ms or less
Smooth interactions:     60 FPS target
Core offline features:   Fully functional
```

These are engineering targets, not guaranteed outcomes.

Measure actual release artifacts and runtime performance.

Distinguish download size, APK size, installed application size, and development build size.

Do not report unmeasured performance claims as verified results.
