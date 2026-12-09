# TutorFlow progress

## Milestone 0: Local proof verified; native/cloud pending

- Installed dependencies in the local pnpm workspace and verified a frozen install, peer compatibility, TypeScript, Fastify HTTP and the unit tests.
- Expo Web export and existing Chrome offline CRUD with reload after IndexedDB commit passed. No claim of crash durability, native notifications or an installable APK.
- Isolated test proved two WatermelonDB clients syncing through Fastify, including retry after a failed push and deletion. This used synthetic in-memory data, not Firebase or Neon.
- Expo config introspection passed. Expo Doctor left the New Architecture metadata warning visible; native EAS build and SQLite verification are pending.
- EAS and Firebase say no authorized sign-in. Vercel and Neon cloud identity are not verified. GitHub connector identity is verified, but nothing was pushed.
- Next: user-controlled Expo login, verify available free quota, link an authorized test project, build an Android development binary in EAS, and test native SQLite. Then verify Firebase/Neon/Vercel when the intended accounts are authorized. Keep full product work behind this compatibility gate.
