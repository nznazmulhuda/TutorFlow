import { browserLocalPersistence, browserSessionPersistence, getAuth } from 'firebase/auth';

export const getPlatformAuth = getAuth;
export const savedPersistence = () => browserLocalPersistence;
export const temporaryPersistence = browserSessionPersistence;
