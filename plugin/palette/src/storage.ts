// Where the palettes, the colors you used lately, and your gradients are kept: the app's Storage once
// the plugin starts, the browser's before (and in tests).

import { type StorageAccess, browserStorage, readStoredJson } from '@octaether/core-sdk';

let storage: StorageAccess = browserStorage();

export function useStorage(next: StorageAccess): void {
	storage = next;
}

export function readJson<T>(key: string, fallback: T): T {
	return readStoredJson(storage, key, fallback);
}

/** False when it couldn't be kept (a private window keeps nothing: it still works now). */
export function writeJson(key: string, value: unknown): boolean {
	return storage.write(key, JSON.stringify(value));
}
