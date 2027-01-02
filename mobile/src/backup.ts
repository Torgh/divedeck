/** When the diver last saved a backup of the log as a file; null when never, or when the phone keeps no such notes. */
const KEY = "divedeck-backup";

export function backupKeptAt(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function noteBackup(at: string | null): void {
  try {
    if (at) localStorage.setItem(KEY, at);
    else localStorage.removeItem(KEY);
  } catch {
    // not kept: the phone only reminds of a backup once more
  }
}
