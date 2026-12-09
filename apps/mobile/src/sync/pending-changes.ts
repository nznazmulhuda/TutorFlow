export type PendingChanges = 'pending' | 'clear' | 'unknown';
type Probe = () => Promise<boolean>;

export async function readPendingChanges(
  checks: readonly Probe[],
  deadlineMs = 2500,
): Promise<PendingChanges> {
  if (!checks.length) return 'unknown';
  return new Promise((resolve) => {
    let remaining = checks.length;
    let unavailable = false;
    const timer = setTimeout(() => resolve('unknown'), deadlineMs);
    function finish(value: PendingChanges) {
      clearTimeout(timer);
      resolve(value);
    }
    function done() {
      remaining -= 1;
      if (!remaining) finish(unavailable ? 'unknown' : 'clear');
    }
    for (const check of checks) {
      void Promise.resolve()
        .then(check)
        .then(
          (pending) => {
            if (pending) finish('pending');
            else done();
          },
          () => {
            unavailable = true;
            done();
          },
        );
    }
  });
}
