/** Browser storage for the board's own `t3board:` keys. Failures are logged, never thrown. */

export function readStorage(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch (error) {
    console.warn(`[t3board] could not read ${key}`, error);
    return null;
  }
}

export function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`[t3board] could not save ${key}`, error);
  }
}
