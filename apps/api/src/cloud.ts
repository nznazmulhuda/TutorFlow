import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';

export function openCloudDatabase(databaseUrl: string) {
  return drizzle(neon(databaseUrl));
}

// Defer initialization so local smoke tests never require cloud credentials.
export function loadFirebaseAdmin() {
  return getApps()[0] ?? initializeApp({ credential: applicationDefault() });
}
