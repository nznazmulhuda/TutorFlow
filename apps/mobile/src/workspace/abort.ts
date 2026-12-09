export function checkAborted(signal?: AbortSignal) {
  // React Native's AbortSignal does not consistently provide throwIfAborted.
  if (!signal?.aborted) return;
  const error = new Error('Operation aborted.');
  error.name = 'AbortError';
  throw error;
}
