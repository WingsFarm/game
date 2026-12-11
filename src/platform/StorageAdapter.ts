/**
 * Persistent key/value storage. Async so it can be backed by Steam Cloud (Electron IPC),
 * Capacitor Preferences/Filesystem, etc. Swap the implementation in main.ts.
 */
export interface StorageAdapter {
  load(key: string): Promise<string | null>;
  save(key: string, data: string): Promise<void>;
  remove(key: string): Promise<void>;
}
