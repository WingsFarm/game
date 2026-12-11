import { StorageAdapter } from './StorageAdapter';

/** Browser / Electron renderer storage. Writes happen synchronously inside the promise, so saves on page hide complete. */
export class LocalStorageAdapter implements StorageAdapter {
  async load(key: string) {
    return localStorage.getItem(key);
  }
  async save(key: string, data: string) {
    localStorage.setItem(key, data);
  }
  async remove(key: string) {
    localStorage.removeItem(key);
  }
}
