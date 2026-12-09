import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { AppState } from 'react-native';

export async function isDefinitelyOffline() {
  try {
    const state = await getNetworkStateAsync();
    return state.isConnected === false || state.isInternetReachable === false;
  } catch {
    return false;
  }
}

export function observeConnectivity(changed: (online: boolean, foreground: boolean) => void) {
  let active = true;
  let online = true;
  let foreground = AppState.currentState === 'active' || AppState.currentState === null;
  let updateCount = 0;
  function publish() {
    if (active) changed(online, foreground);
  }
  function connection(state: NetworkState) {
    online = state.isConnected !== false && state.isInternetReachable !== false;
    publish();
  }
  const network = addNetworkStateListener((state) => {
    updateCount++;
    connection(state);
  });
  const app = AppState.addEventListener('change', (state) => {
    foreground = state === 'active';
    publish();
  });
  void getNetworkStateAsync()
    .then((state) => {
      if (active && updateCount === 0) connection(state);
    })
    .catch(publish);
  return () => {
    active = false;
    network.remove();
    app.remove();
  };
}
