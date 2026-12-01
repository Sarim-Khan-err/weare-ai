/**
 * "Toggle listening" requests that arrive from outside the React tree (the Quick Settings tile
 * opens weareai://toggle-listening, which +native-intent sees before any screen mounts).
 * A request made before anyone listens is kept until the always-on provider subscribes.
 */
let pending = false;
const listeners = new Set<() => void>();

export function requestListenToggle() {
  if (listeners.size === 0) {
    pending = true;
    return;
  }
  listeners.forEach((fn) => fn());
}

export function onListenToggle(fn: () => void) {
  listeners.add(fn);
  if (pending) {
    pending = false;
    fn();
  }
  return () => {
    listeners.delete(fn);
  };
}
