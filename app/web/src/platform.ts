// What differs between where the app runs: a browser tab, or a native app (a Tauri shell, app/native: the iPhone
// first). Everything that depends on it asks here, so a native shell supplies its own
// Platform and the rest of the app stays as it is:
//   storage      small things kept on the device (settings, layouts, the plugins' Storage extension), and
//                secrets (the AI's key): the browser's storage here; the app's files and the system's
//                keychain in a native shell (read before the app starts, so reading stays immediate)
//   folder       whether a vault can be a folder (the File System Access API: Chrome, Edge; a native app's own
//                folders: native-file-system.ts)
//   watch        whether a vault's FileSystem tells of files changed by another app (FileSystem.watch)
//   keyShortcut  whether Ctrl+N and Ctrl+W reach the app (a browser tab keeps them: Alt+N, Alt+W)

import { type StorageAccess, browserStorage } from '@octaether/core-sdk';

export interface Platform {
	readonly kind: 'Web' | 'Native';
	readonly storage: StorageAccess;
	/** A vault can be a folder, with read and write access. */
	readonly folder: boolean;
	/** A vault's folder tells of files another app changed (else they show when a note is opened again). */
	readonly watch: boolean;
	/** Ctrl+N, Ctrl+W, and the like reach the app (in a browser tab, the browser keeps them). */
	readonly keyShortcut: boolean;
}

function webPlatform(): Platform {
	const scope = typeof window === 'undefined' ? undefined : window;
	const native = scope !== undefined && '__TAURI_INTERNALS__' in scope;
	return {
		kind: native ? 'Native' : 'Web',
		storage: browserStorage(),
		folder: native || typeof scope?.showDirectoryPicker === 'function',
		watch: native || (scope !== undefined && 'FileSystemObserver' in scope),
		keyShortcut: native,
	};
}

/** Whether this browser bends a backdrop through an SVG filter (Chromium: Chrome, Edge, Opera, Brave); elsewhere liquid glass stays frosted. */
export function canBend(): boolean {
	const brandList = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands ?? [];
	return brandList.some((item) => /Chromium/i.test(item.brand));
}

/** A phone, held either way: upright it is narrow, on its side it is low (app.css has the same). */
export const phoneQuery = '(max-width: 640px), (max-height: 500px) and (pointer: coarse)';

/** Where the app runs now. */
export const platform: Platform = webPlatform();
