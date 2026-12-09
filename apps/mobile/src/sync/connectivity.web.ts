export async function isDefinitelyOffline() {
  return globalThis.navigator?.onLine === false;
}

export function observeConnectivity(changed: (online: boolean, foreground: boolean) => void) {
  const publish = () => changed(navigator.onLine, document.visibilityState === 'visible');
  window.addEventListener('online', publish);
  window.addEventListener('offline', publish);
  document.addEventListener('visibilitychange', publish);
  publish();
  return () => {
    window.removeEventListener('online', publish);
    window.removeEventListener('offline', publish);
    document.removeEventListener('visibilitychange', publish);
  };
}
