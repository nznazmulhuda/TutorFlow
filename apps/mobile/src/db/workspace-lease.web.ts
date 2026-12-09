export async function withWorkspaceLease<T>(
  tutorId: string,
  open: (name: string) => T,
): Promise<T> {
  if (!globalThis.indexedDB || !globalThis.crypto?.subtle || !globalThis.navigator?.locks) {
    throw new Error('This browser cannot open protected local student storage.');
  }
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(tutorId));
  const name =
    'tutorflow-students-v1-' +
    Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return new Promise<T>((resolve, reject) => {
    void navigator.locks
      .request(name, { ifAvailable: true }, async (lock) => {
        if (!lock) throw new Error('Students are open in another tab. Close that tab and retry.');
        resolve(open(name));
        // Web Locks releases the lease when the owning document closes.
        await new Promise<void>(() => {});
      })
      .catch(reject);
  });
}
