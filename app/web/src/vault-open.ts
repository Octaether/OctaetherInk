// Vaults and files: open a folder, make a vault, the quick notes kept in the browser, recent vaults, the
// welcome guide, the vault switcher.

import { t, tr } from '@octaether/core-sdk';
import { type FileSystem, MemoryFileSystem, Vault, baseName, extensionOf, isNote, nameProblem, parentPath } from '@octaether/core-vault';
import { BrowserFileSystem, DirectoryFileSystem, type FolderVault, canOpenFolder, downloadBlob, ensurePermission } from './file-system';
import { icon, markIcon } from './icon';
import { currentLanguage, languageList } from './language';
import { NativeFileSystem, makeNativeVault, nativeVaultList } from './native-file-system';
import { bestFuzzyScore, openPicker } from './palette';
import { platform } from './platform';
import { type RecentEntry, clearLast, createId, forgetRecent, idbGet, idbSet, onRecentChange, recentList, rememberRecent } from './storage';
import { Menu, type MenuItem, escapeHtml, openModal, toast } from './ui';
import { nowText } from './workspace';
import { type ZipFile, makeZip } from '@octaether/core-sdk/zip';
import { type AppContext, element } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface VaultOpenApi {
	closeVault(): Promise<void>;
	createVault(): Promise<void>;
	/** Downloads the notes kept in the browser (and their pictures) as one .zip, folders kept. */
	downloadAll(): Promise<void>;
	moveToFolder(): Promise<void>;
	/** Asks for a name and a place (a native app has one place), and makes that folder (empty, or new): for a new vault, and for one imported from a .zip. */
	newVaultFolder(option: { title: string; text: string; name: string; action: string }): Promise<FolderVault | undefined>;
	openFile(): Promise<void>;
	openFolder(): Promise<void>;
	/** A folder as a vault, under the ID it had before when it was opened already. */
	openFolderVault(folder: FolderVault): Promise<boolean>;
	openGuide(): Promise<void>;
	openQuickNote(): Promise<boolean>;
	openRecent(entry: RecentEntry, ask: boolean): Promise<boolean>;
	/** The vault switcher, as in Obsidian: the vaults you use (one click to switch), make or open another, or close this one. */
	openVaultMenu(x: number, y: number): Promise<void>;
	/** Opens a vault with the tabs it had; what was open stays on screen until it is ready. */
	openVaultWith(fs: FileSystem, entry: RecentEntry): Promise<boolean>;
	/** The quick notes' vault, kept in this browser. */
	readonly quickNote: { readonly id: 'quick'; readonly name: 'Quick note' };
	/** The file pane while no vault is open: make or open one, a quick note, or a vault used before. */
	renderNoVault(container: HTMLElement): void;
	/** The welcome guide again in the language now, on the note it was on (another language chosen). */
	reopenGuide(): Promise<void>;
	/** The vault switcher from the keyboard (command palette: Switch vault). */
	switchVault(): Promise<void>;
}

export function installVaultOpen(app: AppContext): VaultOpenApi {
	/** The file pane while no vault is open: make or open one, a quick note, or a vault used before. */
	function renderNoVault(container: HTMLElement): void {
		const noFolder = !canOpenFolder();
		const link = (action: string, svg: string, title: string, disabled = false): string =>
			`<button type="button" class="sidebar-empty-link" data-action="${action}"${disabled ? ' disabled' : ''}>${svg}<span>${escapeHtml(title)}</span></button>`;
		container.innerHTML =
			'<div class="sidebar-empty"><p class="sidebar-empty-title">No vault is open</p>' +
			link('CreateVault', icon.FolderPlus, 'Create new vault', noFolder) +
			link('OpenFolder', icon.FolderOpen, 'Open folder as vault', noFolder) +
			link('QuickNote', icon.FilePlus, 'Quick note') +
			'<div class="sidebar-empty-list"></div></div>';
		const run: Readonly<Record<string, () => void>> = {
			CreateVault: () => void createVault(),
			OpenFolder: () => void openFolder(),
			QuickNote: () => void app.createNote(),
		};
		for (const button of container.querySelectorAll<HTMLButtonElement>('[data-action]')) button.addEventListener('click', () => run[button.dataset.action!]?.());
		noVaultHolder = container.querySelector<HTMLElement>('.sidebar-empty-list')!;
		void renderNoVaultRecent();
	}

	/** Where the sidebar with no vault lists what was open (the same list as the start screen's). */
	let noVaultHolder: HTMLElement | undefined;
	async function renderNoVaultRecent(): Promise<void> {
		const holder = noVaultHolder;
		if (!holder?.isConnected) return;
		const list = await recentList();
		if (holder !== noVaultHolder) return;
		holder.innerHTML =
			list.length === 0
				? ''
				: `<p class="sidebar-empty-head">${escapeHtml(t('Recent'))}</p>` +
					list
						.map(
							(entry, index) =>
								`<div class="sidebar-empty-item"><button type="button" class="sidebar-empty-link" data-index="${index}">${entry.kind === 'File' ? icon.File : vaultIcon(entry.kind)}<span>${escapeHtml(entry.name)}</span></button>` +
								`<button type="button" class="sidebar-empty-remove" data-remove="${index}" title="${escapeHtml(t('Remove from the list (nothing is deleted)'))}" aria-label="${escapeHtml(t('Remove {name} from the list', { name: entry.name }))}">${markIcon.Cross}</button></div>`,
						)
						.join('');
		for (const button of holder.querySelectorAll<HTMLButtonElement>('[data-index]')) button.addEventListener('click', () => void openRecent(list[Number(button.dataset.index)]!, true));
		for (const button of holder.querySelectorAll<HTMLButtonElement>('[data-remove]')) button.addEventListener('click', () => void forgetRecent(list[Number(button.dataset.remove)]!.id));
	}
	// one that couldn't open, or was removed on the start screen: gone here too
	onRecentChange(() => void renderNoVaultRecent());
	// ---------------------------------------------------------------- vaults and files

	/** Opens a vault with the tabs it had; what was open stays on screen until it is ready. */
	async function openVaultWith(fs: FileSystem, entry: RecentEntry): Promise<boolean> {
		try {
			// false: an open note has changes that can't be saved and you kept it
			if (!(await app.workspace.openVault(fs, { kind: entry.kind === 'Browser' ? 'Browser' : 'Folder', id: entry.id, name: entry.name, ...(entry.handle ? { handle: entry.handle as FileSystemDirectoryHandle } : {}) }, { restore: true }))) return false;
		} catch (error) {
			// only a folder that is gone leaves the list; anything else says what went wrong and keeps it
			const gone = error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'NotReadableError');
			if (gone) {
				toast(tr`Couldn’t open “${entry.name}”. It may have been moved or deleted.`);
				await forgetRecent(entry.id);
			} else {
				console.error(error);
				toast(tr`Couldn’t open “${entry.name}”: ${error instanceof Error ? error.message : String(error)}`);
			}
			if (app.workspace.kind === 'None') void app.startScreen.render(gone ? `Couldn’t find “${entry.name}”.` : undefined);
			return false;
		}
		await rememberRecent({ ...entry, time: Date.now() });
		return true;
	}

	const folderMessage = 'This browser can’t open folders on your computer. Use Chrome or Edge, or the desktop app. Quick notes work here.';

	/** A folder as a vault, under the ID it had before when it was opened already. */
	async function openFolderVault({ fs, handle }: FolderVault): Promise<boolean> {
		// a native app's vaults are all in one place, so the name says which
		if (!handle) return openVaultWith(fs, { id: `native:${fs.name}`, kind: 'Folder', name: fs.name, time: Date.now() });
		let id = createId();
		for (const entry of await recentList()) {
			if (entry.kind !== 'Folder' || !entry.handle || entry.name !== handle.name) continue;
			if (await (entry.handle as FileSystemHandle & { isSameEntry?(other: FileSystemHandle): Promise<boolean> }).isSameEntry?.(handle)) id = entry.id;
		}
		return openVaultWith(fs, { id, kind: 'Folder', name: handle.name, handle, time: Date.now() });
	}

	/** Asks the browser for a folder; undefined when none was picked. */
	async function pickFolder(): Promise<FolderVault | undefined> {
		try {
			const handle = await window.showDirectoryPicker!({ mode: 'readwrite', id: 'oi-vault' });
			return { fs: new DirectoryFileSystem(handle), handle };
		} catch {
			return undefined;
		}
	}

	async function openFolder(): Promise<void> {
		if (!canOpenFolder()) {
			toast(folderMessage);
			return;
		}
		if (platform.kind === 'Native') {
			// a native app's vaults are in one place: the ones there, by name
			const nameList = await nativeVaultList();
			openPicker({
				placeholder: t('Open a vault on this device'),
				emptyText: t('No vault on this device yet'),
				itemList: (query) =>
					nameList
						.map((name) => ({ name, score: bestFuzzyScore(query, [[name, 0]]) }))
						.filter((item) => item.score >= 0)
						.sort((left, right) => left.score - right.score)
						.map(({ name }) => ({ title: name, run: () => void openFolderVault({ fs: new NativeFileSystem(name) }) })),
			});
			return;
		}
		const folder = await pickFolder();
		if (folder) await openFolderVault(folder);
	}

	/**
	 * A new vault, as in Obsidian: a name and a place, and the app makes the folder there (the place
	 * is remembered for next time). An empty folder of that name is used as it is.
	 */
	async function createVault(): Promise<void> {
		if (!canOpenFolder()) {
			toast(t(folderMessage));
			return;
		}
		const folder = await newVaultFolder({
			title: t('Create new vault'),
			text: platform.kind === 'Native' ? t('A vault is a folder of notes on this device. The Files app shows it too, under Octaether Ink.') : t('A vault is a folder of notes on your computer. The app makes the folder; any other app can open its notes too. Put it in iCloud Drive, OneDrive, or Dropbox and it follows you to your other devices.'),
			name: t('My vault'),
			action: t('Create'),
		});
		// a new vault starts with a note to write in (nothing is kept if it stays blank)
		if (folder && (await openFolderVault(folder))) await app.createNote();
	}

	/** Asks for a name and a place, and makes that folder (empty, or new): for a new vault, and for one imported from a .zip. */
	async function newVaultFolder(option: { title: string; text: string; name: string; action: string }): Promise<FolderVault | undefined> {
		const native = platform.kind === 'Native';
		let parent = await idbGet<FileSystemDirectoryHandle>('State', 'VaultParent');
		return new Promise<FolderVault | undefined>((resolve) => {
			let made: FolderVault | undefined;
			openModal(
				'dialog-modal vault-modal',
				(modal, close) => {
					modal.innerHTML =
						`<h2>${escapeHtml(option.title)}</h2>` +
						`<p class="dialog-text">${escapeHtml(option.text)}</p>` +
						`<label class="dialog-label">${escapeHtml(t('Name'))}<input class="dialog-input" value="${escapeHtml(option.name)}" spellcheck="false"></label>` +
						(native ? '' : `<div class="dialog-label">${escapeHtml(t('Location'))}<div class="vault-location"><span class="vault-location-name"></span><button type="button" class="dialog-button" data-action="Choose">${escapeHtml(t('Choose'))}</button></div></div>`) +
						'<p class="dialog-problem" role="alert" hidden></p>' +
						`<div class="dialog-row"><button type="button" class="dialog-button" data-answer="No">${escapeHtml(t('Cancel'))}</button><button type="button" class="dialog-button primary" data-answer="Yes">${escapeHtml(option.action)}</button></div>`;
					const input = modal.querySelector<HTMLInputElement>('.dialog-input')!;
					const location = modal.querySelector<HTMLElement>('.vault-location-name');
					const problem = modal.querySelector<HTMLElement>('.dialog-problem')!;
					const say = (text?: string): void => {
						problem.hidden = text === undefined;
						problem.textContent = text ?? '';
					};
					const showLocation = (): void => {
						if (!location) return;
						location.textContent = parent ? parent.name : 'No folder chosen yet';
						location.classList.toggle('empty', !parent);
					};
					const choose = async (): Promise<boolean> => {
						const pick = (startIn: FileSystemHandle | 'documents'): Promise<FileSystemDirectoryHandle> => window.showDirectoryPicker!({ id: 'oi-vault-parent', mode: 'readwrite', startIn });
						try {
							parent = await pick(parent ?? 'documents').catch((error: unknown) => {
								// the place picked last time may be gone: start in Documents instead (but a cancel is a cancel)
								if (error instanceof DOMException && error.name === 'AbortError') throw error;
								return pick('documents');
							});
						} catch {
							return false;
						}
						void idbSet('State', 'VaultParent', parent);
						showLocation();
						say();
						return true;
					};
					const create = async (): Promise<void> => {
						const name = input.value.trim();
						const issue = nameProblem(name);
						if (issue) {
							say(issue);
							input.focus();
							return;
						}
						if (native) {
							try {
								if (!(await makeNativeVault(name))) {
									say(tr`There is a vault “${name}” with files in it already. Pick another name, or open it with Open folder as vault.`);
									return;
								}
							} catch {
								say(tr`Couldn’t make the vault “${name}”.`);
								return;
							}
							made = { fs: new NativeFileSystem(name) };
							close();
							return;
						}
						if (!parent && !(await choose())) return;
						const place = parent!;
						if (!(await ensurePermission(place, true))) {
							say(tr`The browser didn’t allow writing in “${place.name}”. Choose another place.`);
							return;
						}
						let existing: FileSystemDirectoryHandle | undefined;
						try {
							existing = await place.getDirectoryHandle(name);
						} catch {
							existing = undefined;
						}
						if (existing && !(await existing.keys().next()).done) {
							say(tr`“${place.name}” has a folder “${name}” with files in it already. Pick another name, or open it with Open folder as vault.`);
							return;
						}
						try {
							const handle = existing ?? (await place.getDirectoryHandle(name, { create: true }));
							made = { fs: new DirectoryFileSystem(handle), handle };
						} catch {
							say(tr`Couldn’t make the folder “${name}” in “${place.name}”.`);
							return;
						}
						close();
					};
					showLocation();
					modal.querySelector('[data-action="Choose"]')?.addEventListener('click', () => void choose());
					modal.querySelector('[data-answer="Yes"]')!.addEventListener('click', () => void create());
					modal.querySelector('[data-answer="No"]')!.addEventListener('click', close);
					input.addEventListener('keydown', (event) => {
						if (event.key === 'Enter') void create();
					});
					input.focus();
					input.select();
				},
				() => resolve(made),
			);
		});
	}

	// The quick notes: a few notes kept in this browser, for when no vault is needed (yet). Every
	// browser has them, Safari, Firefox, and phones too; the sidebar warns that they live only here,
	// and moves them into a folder or downloads them.
	const quickNote = { id: 'quick', name: 'Quick note' } as const;

	async function openQuickNote(): Promise<boolean> {
		if (app.workspace.source?.id === quickNote.id) return true;
		return openVaultWith(new BrowserFileSystem(quickNote.id, quickNote.name), { id: quickNote.id, kind: 'Browser', name: quickNote.name, time: Date.now() });
	}

	/** The files of the notes kept in the browser (not the app's .oi folder), with their bytes. */
	async function browserFileList(vault: Vault): Promise<{ path: string; data: Blob }[]> {
		const list: { path: string; data: Blob }[] = [];
		for (const entry of vault.visibleEntryList()) if (entry.kind === 'File') list.push({ path: entry.path, data: await vault.readBinary(entry.path) });
		return list;
	}

	/**
	 * Moves the notes kept in the browser into a folder (a vault or a new one), then opens it: the
	 * copies are written first, and only then removed from the browser. A name taken there gets a
	 * free one.
	 */
	async function moveToFolder(): Promise<void> {
		const vault = app.workspace.vault;
		if (!vault || app.workspace.source?.kind !== 'Browser') return;
		if (!canOpenFolder()) {
			toast(folderMessage);
			return;
		}
		const folder =
			platform.kind === 'Native'
				? await newVaultFolder({ title: t('Move to a vault'), text: t('The quick notes go into a new vault, a folder on this device.'), name: t('My vault'), action: t('Move') })
				: await pickFolder();
		if (!folder) return;
		const place = folder.fs.name;
		await app.workspace.saveAll();
		const fileList = await browserFileList(vault);
		if (fileList.length === 0) {
			await openFolderVault(folder);
			return;
		}
		try {
			const target = new Vault(folder.fs);
			await target.load();
			for (const file of fileList) {
				const extension = extensionOf(file.path);
				const stem = extension ? baseName(file.path).slice(0, -extension.length - 1) : baseName(file.path);
				const path = target.isTaken(file.path) ? target.uniquePath(parentPath(file.path), stem, extension) : file.path;
				await target.fs.writeBinary(path, file.data);
			}
		} catch {
			toast(tr`Couldn’t write the notes into “${place}”. They are still kept in this browser.`);
			return;
		}
		const noteCount = fileList.filter((file) => isNote(file.path)).length;
		if (!(await openFolderVault(folder))) return;
		// all written: the browser's copies go
		for (const entry of vault.childList('')) await vault.deleteForever(entry.path);
		toast(noteCount === 1 ? tr`Moved 1 note into “${place}”. It is no longer kept in the browser.` : tr`Moved ${noteCount} notes into “${place}”. They are no longer kept in the browser.`, 6000);
	}

	/** Downloads the notes kept in the browser (and their pictures) as one .zip, folders kept. */
	async function downloadAll(): Promise<void> {
		const vault = app.workspace.vault;
		if (!vault) return;
		await app.workspace.saveAll();
		const entryList: ZipFile[] = [];
		for (const file of await browserFileList(vault)) entryList.push({ path: file.path, data: new Uint8Array(await file.data.arrayBuffer()) });
		if (entryList.length === 0) {
			toast(t('There is nothing to download yet.'));
			return;
		}
		// today's date where you are: "Quick note 2026-10-04.zip"
		downloadBlob(`${app.workspace.source?.name ?? 'Notes'} ${nowText().slice(0, 10)}.zip`, makeZip(entryList));
	}

	async function openFile(): Promise<void> {
		if (window.showOpenFilePicker) {
			try {
				const [handle] = await window.showOpenFilePicker({ types: [{ description: 'Octaether Ink note, or a vault’s .zip', accept: { 'text/plain': ['.oi', '.md', '.txt'], 'application/zip': ['.zip'] } }] });
				if (!handle) return;
				const file = await handle.getFile();
				if (/\.zip$/i.test(file.name)) {
					void app.importVault(file, file.name);
					return;
				}
				await app.workspace.openText(await file.text(), file.name, { handle });
				await rememberRecent({ id: createId(), kind: 'File', name: file.name, handle, time: Date.now() });
			} catch {
				// cancelled
			}
			return;
		}
		element<HTMLInputElement>('fileInput').click();
	}

	element<HTMLInputElement>('fileInput').addEventListener('change', async (event) => {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		if (file && /\.zip$/i.test(file.name)) void app.importVault(file, file.name);
		else if (file) await app.workspace.openText(await file.text(), file.name, { keepVault: false });
		input.value = '';
	});

	async function openRecent(entry: RecentEntry, ask: boolean): Promise<boolean> {
		if (entry.kind === 'Browser') return openVaultWith(new BrowserFileSystem(entry.id, entry.name), entry);
		if (entry.kind === 'Folder' && platform.kind === 'Native') return openVaultWith(new NativeFileSystem(entry.name), entry);
		if (!entry.handle) return false;
		if (!(await ensurePermission(entry.handle, ask))) {
			if (ask) toast(tr`The browser didn’t allow access to “${entry.name}”.`);
			return false;
		}
		if (entry.kind === 'Folder') return openVaultWith(new DirectoryFileSystem(entry.handle as FileSystemDirectoryHandle), entry);
		try {
			const file = await (entry.handle as FileSystemFileHandle).getFile();
			await app.workspace.openText(await file.text(), file.name, { handle: entry.handle as FileSystemFileHandle });
			await rememberRecent({ ...entry, time: Date.now() });
			return true;
		} catch {
			toast(tr`Couldn’t find “${entry.name}”.`);
			await forgetRecent(entry.id);
			return false;
		}
	}

	async function closeVault(): Promise<void> {
		if (!(await app.workspace.closeAll())) return;
		app.forgetAsset();
		await clearLast();
		void app.startScreen.render();
		app.updateLayout();
	}
	// The welcome guide: a small vault in memory (Basic, Block, Example, and Welcome over them), all
	// linked, so links, tabs, and the graph work in it. Changes stay until it is closed. Its files load
	// the first time it opens (the page prefetches them). A language has its own notes in
	// sample/Guide/<id>/, at the same paths; one it lacks is the English one.
	const guideLoaderMap = import.meta.glob(['../../../sample/Guide/**/*.{oi,svg,csv}'], { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
	let guideFileMap: Record<string, string> | undefined;

	async function guideFile(): Promise<Record<string, string>> {
		if (guideFileMap) return guideFileMap;
		const languageSet = new Set(languageList.map((language) => language.id));
		const own = currentLanguage().id;
		const fileMap: Record<string, string> = {};
		const ownMap: Record<string, string> = {};
		await Promise.all(
			Object.entries(guideLoaderMap).map(async ([path, load]) => {
				const inGuide = path.slice(path.indexOf('/Guide/') + '/Guide/'.length);
				const [first, ...rest] = inGuide.split('/');
				// a language's own notes stand in for the English ones at the same path
				if (languageSet.has(first!)) {
					if (first === own && rest.length > 0) ownMap[rest.join('/')] = await load();
					return;
				}
				fileMap[inGuide] = await load();
			}),
		);
		guideFileMap = { ...fileMap, ...ownMap };
		return guideFileMap;
	}

	async function openGuide(): Promise<void> {
		if (app.workspace.source?.kind === 'Guide') {
			await app.workspace.openNote('Welcome.oi');
			return;
		}
		if (!(await app.workspace.openVault(new MemoryFileSystem(t('Welcome guide'), await guideFile()), { kind: 'Guide', id: 'guide', name: t('Welcome guide') }))) return;
		await app.workspace.openNote('Welcome.oi');
	}

	/** The welcome guide again in the language now, on the note it was on (another language chosen). */
	async function reopenGuide(): Promise<void> {
		if (app.workspace.source?.kind !== 'Guide') return;
		guideFileMap = undefined;
		const path = app.workspace.note?.path ?? 'Welcome.oi';
		if (await app.workspace.openVault(new MemoryFileSystem(t('Welcome guide'), await guideFile()), { kind: 'Guide', id: 'guide', name: t('Welcome guide') })) await app.workspace.openNote(path);
	}

	/** Vaults to switch to: folders, the quick notes, and vaults an earlier build kept in the browser. */
	async function vaultEntryList(): Promise<RecentEntry[]> {
		return (await recentList()).filter((entry) => entry.kind !== 'File');
	}

	const vaultIcon = (kind: RecentEntry['kind'] | 'Guide'): string => (kind === 'Browser' ? icon.Browser : kind === 'Guide' ? icon.Help : icon.Folder);

	/** The vault switcher, as in Obsidian: the vaults you use (one click to switch), make or open another, or close this one. */
	async function openVaultMenu(x: number, y: number): Promise<void> {
		const current = app.workspace.source;
		const itemList: MenuItem[] = [];
		if (current) itemList.push({ title: current.name, literal: true, icon: vaultIcon(current.kind), hint: '✓', run: () => undefined });
		for (const entry of await vaultEntryList()) {
			if (entry.id === current?.id) continue;
			itemList.push({
				title: entry.name,
				literal: true,
				icon: vaultIcon(entry.kind),
				...(entry.kind === 'Browser' ? { hint: t('in this browser') } : {}),
				run: () => void openRecent(entry, true),
				remove: { title: 'Remove from the list (nothing is deleted)', run: () => void forgetRecent(entry.id) },
			});
		}
		itemList.push(
			{ title: 'Create new vault', icon: icon.FolderPlus, separatorBefore: true, run: () => void createVault() },
			{ title: 'Open folder as vault', icon: icon.FolderOpen, hint: app.hotkeyText('Vault.Open'), run: () => void openFolder() },
			{ title: 'Import a vault from .zip', separatorBefore: true, run: () => app.chooseVaultZip() },
		);
		if (current) itemList.push({ title: 'Export this vault as .zip', run: () => void app.exportVault() });
		if (current) itemList.push({ title: current.kind === 'Guide' ? 'Close the guide' : 'Close vault', separatorBefore: true, run: () => void closeVault() });
		const menu = new Menu(itemList, { x, y });
		// the menu opens above the button
		const rect = menu.element.getBoundingClientRect();
		menu.place(x, Math.max(8, y - rect.height), y);
	}
	/** The vault switcher from the keyboard (command palette: Switch vault). */
	async function switchVault(): Promise<void> {
		const list = (await vaultEntryList()).filter((entry) => entry.id !== app.workspace.source?.id);
		openPicker({
			placeholder: 'Switch to a vault',
			emptyText: 'No other vault yet',
			itemList: (query) =>
				list
					.map((entry) => ({ entry, score: bestFuzzyScore(query, [[entry.name, 0]]) }))
					.filter((item) => item.score >= 0)
					.sort((left, right) => left.score - right.score)
					.map(({ entry }) => ({ title: entry.name, hint: entry.kind === 'Browser' ? 'in this browser' : 'vault', run: () => void openRecent(entry, true) })),
		});
	}
	return { closeVault, createVault, downloadAll, moveToFolder, newVaultFolder, openFile, openFolder, openFolderVault, openGuide, openQuickNote, openRecent, openVaultMenu, openVaultWith, quickNote, renderNoVault, reopenGuide, switchVault };
}
