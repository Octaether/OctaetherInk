// What differs between where the app runs: a browser tab now; the desktop and phone apps (a Tauri shell,
// README Roadmap) later. Everything that depends on it asks here, so a native shell supplies its own
// Platform and the rest of the app stays as it is:
//   storage      small things kept on the device (settings, layouts, the plugins' Storage extension), and
//                secrets (the AI's key): the browser's storage here; the app's files and the system's
//                keychain in a native shell (read before the app starts, so reading stays immediate)
//   folder       whether a folder can be opened as a vault (the File System Access API: Chrome, Edge)
//   watch        whether a vault's FileSystem tells of files changed by another app (FileSystem.watch)
//   keyShortcut  whether Ctrl+N and Ctrl+W reach the app (a browser tab keeps them: Alt+N, Alt+W)

import { type StorageAccess, browserStorage } from '@octaether/core-sdk';

export interface Platform {
	readonly kind: 'Web' | 'Native';
	readonly storage: StorageAccess;
	/** A folder on the computer can be opened as a vault, with read and write access. */
	readonly folder: boolean;
	/** A vault's folder tells of files another app changed (else they show when a note is opened again). */
	readonly watch: boolean;
	/** Ctrl+N, Ctrl+W, and the like reach the app (in a browser tab, the browser keeps them). */
	readonly keyShortcut: boolean;
}

function webPlatform(): Platform {
	const scope = typeof window === 'undefined' ? undefined : window;
	return {
		kind: scope && '__TAURI_INTERNALS__' in scope ? 'Native' : 'Web',
		storage: browserStorage(),
		folder: typeof scope?.showDirectoryPicker === 'function',
		watch: scope !== undefined && 'FileSystemObserver' in scope,
		keyShortcut: scope !== undefined && '__TAURI_INTERNALS__' in scope,
	};
}

/** Whether this browser bends a backdrop through an SVG filter (Chromium: Chrome, Edge, Opera, Brave); elsewhere liquid glass stays frosted. */
export function canBend(): boolean {
	const brandList = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands ?? [];
	return brandList.some((item) => /Chromium/i.test(item.brand));
}

/** Where the app runs now. */
export const platform: Platform = webPlatform();
