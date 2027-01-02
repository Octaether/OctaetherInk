// Vaults in a native app: real folders, kept in one place (on a phone the app's own Documents folder,
// which the Files app shows too), through the shell's commands (app/native/src-tauri/src/vault.rs).

import { type Entry, type FileChange, type FileSystem, FileSystemError, mediaTypeOf } from '@octaether/core-vault';

interface Shell {
	invoke(command: string, argument?: unknown, option?: { headers: Record<string, string> }): Promise<unknown>;
}

/** What vault.rs answers when it can't. */
interface ShellError {
	kind: 'NotFound' | 'Exists' | 'Path' | 'Other';
	message: string;
}

function shellError(error: unknown): ShellError {
	const { kind, message } = (typeof error === 'object' && error !== null ? error : {}) as Partial<ShellError>;
	return { kind: kind ?? 'Other', message: message ?? String(error) };
}

async function invoke(command: string, argument?: unknown, option?: { headers: Record<string, string> }): Promise<unknown> {
	const shell = (window as Window & { __TAURI_INTERNALS__?: Shell }).__TAURI_INTERNALS__;
	if (!shell) throw new FileSystemError('no native shell here');
	try {
		return await shell.invoke(command, argument, option);
	} catch (error) {
		throw new FileSystemError(shellError(error).message, { cause: error });
	}
}

/** The vaults there are, by name. */
export async function nativeVaultList(): Promise<string[]> {
	return (await invoke('vault_list')) as string[];
}

/** Makes a vault's folder (an empty one of that name is used as it is); false when it has files in it already. */
export async function makeNativeVault(name: string): Promise<boolean> {
	try {
		await invoke('vault_make', { vault: name });
		return true;
	} catch (error) {
		if (shellError((error as Error).cause).kind === 'Exists') return false;
		throw error;
	}
}

export class NativeFileSystem implements FileSystem {
	constructor(readonly name: string) {}

	async list(): Promise<Entry[]> {
		try {
			return (await invoke('file_list', { vault: this.name })) as Entry[];
		} catch (error) {
			// as a folder's handle says it: the vault was deleted or renamed in the Files app
			if (shellError((error as Error).cause).kind === 'NotFound') throw new DOMException(`no vault “${this.name}”`, 'NotFoundError');
			throw error;
		}
	}

	/**
	 * Nothing tells an app of files changed in its folder (from a computer over a cable, in the Files app), and most of
	 * that happens while it is away: as it comes back, what was written since is told.
	 */
	watch(listener: (changeList: readonly FileChange[]) => void): () => void {
		const look = async (): Promise<Map<string, number> | undefined> => {
			try {
				return new Map((await invoke('file_time_list', { vault: this.name })) as [string, number][]);
			} catch {
				// (the vault itself is gone: said when it is used)
				return undefined;
			}
		};
		let known = look();
		const onChange = (): void => {
			const before = known;
			const now = look();
			// (left: as the files are then, the app's own writes in them)
			known = now.then((map) => map ?? before);
			if (document.visibilityState === 'hidden') return;
			void Promise.all([before, now]).then(([was, is]) => {
				if (!was || !is) return;
				const changeList: FileChange[] = [];
				for (const [path, time] of is) if (was.get(path) !== time) changeList.push({ kind: was.has(path) ? 'Changed' : 'Created', path });
				for (const path of was.keys()) if (!is.has(path)) changeList.push({ kind: 'Removed', path });
				if (changeList.length > 0) listener(changeList);
			});
		};
		document.addEventListener('visibilitychange', onChange);
		return () => document.removeEventListener('visibilitychange', onChange);
	}

	private async readByte(path: string): Promise<Uint8Array<ArrayBuffer>> {
		return new Uint8Array((await invoke('file_read', { vault: this.name, path })) as ArrayBuffer);
	}

	private async writeByte(path: string, data: Uint8Array): Promise<void> {
		// a header holds ASCII only
		await invoke('file_write', data, { headers: { vault: encodeURIComponent(this.name), path: encodeURIComponent(path) } });
	}

	async read(path: string): Promise<string> {
		return new TextDecoder().decode(await this.readByte(path));
	}

	async write(path: string, text: string): Promise<void> {
		await this.writeByte(path, new TextEncoder().encode(text));
	}

	async readBinary(path: string): Promise<Blob> {
		return new Blob([await this.readByte(path)], { type: mediaTypeOf(path) });
	}

	async writeBinary(path: string, data: Blob): Promise<void> {
		await this.writeByte(path, new Uint8Array(await data.arrayBuffer()));
	}

	async remove(path: string): Promise<void> {
		await invoke('file_remove', { vault: this.name, path });
	}

	async move(from: string, to: string): Promise<void> {
		if (from !== to) await invoke('file_move', { vault: this.name, from, to });
	}

	async makeFolder(path: string): Promise<void> {
		await invoke('file_make_folder', { vault: this.name, path });
	}
}
