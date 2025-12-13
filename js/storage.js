// storage.js
// LocalStorage persistence for current run + "restart" snapshot.

const KEY_CURRENT = "scoundrel.current.v1";
const KEY_START = "scoundrel.start.v1";

export function saveCurrent(state) {
  localStorage.setItem(KEY_CURRENT, JSON.stringify(state));
}

export function loadCurrent() {
  const raw = localStorage.getItem(KEY_CURRENT);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveStartSnapshot(state) {
  localStorage.setItem(KEY_START, JSON.stringify(state));
}

export function loadStartSnapshot() {
  const raw = localStorage.getItem(KEY_START);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearAllSaves() {
  localStorage.removeItem(KEY_CURRENT);
  localStorage.removeItem(KEY_START);
}
