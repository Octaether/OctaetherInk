// The left sidebar, as in Obsidian: the file explorer (folders first, natural sort, drag to move,
// rename in place, right-click menu; pictures, videos, and sounds open in a tab of their own, and
// drag into a note) and search across every note. The vault's name sits at the bottom and opens
// the vault switcher. Notes kept in the browser get a warning on top that can't be missed.

import { readJson, writeJson } from './storage';
import { t, tr } from '@octaether/core-sdk';
import { type SortOrder, baseName, extensionOf, isDataFile, isInside, mediaKindOf, parentPath, stemOf } from '@octaether/core-vault';
import { icon } from './icon';
import { platform } from './platform';
import { holdScroll, scrollBoxTo } from './scroll-hold';
import { Menu, type MenuItem, escapeHtml } from './ui';
import type { Workspace } from './workspace';

export type OpenHow = 'Here' | 'NewTab' | 'Background';

export interface SidebarOption {
	workspace: Workspace;
	/** Opens a note (in a new tab with Ctrl/Cmd+click or a middle-click). */
	/** Here: in the tab in front. NewTab: a tab of its own, shown. Background: a tab of its own, behind (Ctrl+click, middle-click). */
	openNote(path: string, how: OpenHow): void;
	/** Shows a picture, a video, or a sound of the vault in a tab (a new one when asked). */
	openFile(path: string, how: OpenHow): void;
	/** Whether a module shows this kind of file on its own (a PDF's pages, with Ink on). */
	moduleOpens?(path: string): boolean;
	newNote(folder: string): void;
	notify(message: string): void;
	/** A search result was chosen: open the note and find the query there. */
	openSearchResult(path: string, query: string, matchCase: boolean, regex: boolean, how: OpenHow): void;
	/** A tag's menu (its color, Rename everywhere). */
	tagMenu?(tag: string, x: number, y: number): void;
	/** The CSS color a row shows: a folder's own (`own`), or the nearest folder's for a file. */
	folderColor?(path: string, own: boolean): string | undefined;
	/** Opens the color menu of a folder. */
	colorFolder?(path: string, x: number, y: number): void;
	/** A note's own color, over its folder's. */
	colorNote?(path: string, x: number, y: number): void;
	/** The vault switcher, opened from the vault's name at the bottom. */
	vaultMenu(x: number, y: number): void;
	copyLink(path: string): void;
	/** Whether this browser can open a folder (then the quick notes can move into one). */
	canOpenFolder: boolean;
	/** Moves the notes kept in the browser into a folder, which opens as the vault. */
	moveToFolder(): void;
	/** Downloads the notes kept in the browser as a .zip. */
	downloadAll(): void;
	/** Fills the file pane while no vault is open: the vaults to open, or make one. */
	renderNoVault(container: HTMLElement): void;
}

type Tab = 'File' | 'Search';

/** The drag type of a vault file dragged out of the file tree (its path). */
export const vaultPathType = 'application/x-octaether-path';

const layoutKey = 'OctaetherInk.Sidebar';

interface SavedLayout {
	width?: number;
	open?: boolean;
	/** Open while no vault is (shut by default, so the start screen stays clear). */
	openNoVault?: boolean;
	tab?: Tab;
	order?: SortOrder;
	expanded?: Record<string, string[]>;
}

export class Sidebar {
	private tab: Tab = 'File';
	private order: SortOrder = 'NameAscending';
	private expandedSet = new Set<string>();
	private renamePath: string | undefined;
	/** The phone drawer, open for now (never remembered). */
	private drawerOpen = false;
	private readonly tree: HTMLElement;
	private readonly notice: HTMLElement;
	private readonly searchInput: HTMLInputElement;
	private readonly searchResult: HTMLElement;
	private matchCase = false;
	private regex = false;
	private searchTimer: ReturnType<typeof setTimeout> | undefined;
	private layout: SavedLayout;

	constructor(
		readonly element: HTMLElement,
		readonly option: SidebarOption,
	) {
		this.layout = this.readLayout();
		// 'Files' was the name before version 1
		this.tab = (this.layout.tab as string) === 'Search' ? 'Search' : 'File';
		this.order = this.layout.order ?? 'NameAscending';
		element.innerHTML =
			`<div class="sidebar-tab-row" role="tablist"><button type="button" class="sidebar-tab" data-tab="File" role="tab" title="File" aria-label="File">${icon.Folder}</button><button type="button" class="sidebar-tab" data-tab="Search" role="tab" title="Search (Ctrl+Shift+F)" aria-label="Search">${icon.Search}</button></div>` +
			'<div class="sidebar-pane" data-pane="File">' +
			'<div class="vault-notice" role="note" hidden></div>' +
			`<div class="sidebar-tool-row"><button type="button" class="icon-button" data-action="NewNote" title="New note" aria-label="New note">${icon.FilePlus}</button><button type="button" class="icon-button" data-action="NewFolder" title="New folder" aria-label="New folder">${icon.FolderPlus}</button><button type="button" class="icon-button" data-action="Sort" title="Sort" aria-label="Sort">${icon.Sort}</button><button type="button" class="icon-button" data-action="Collapse" title="Collapse all" aria-label="Collapse all">${icon.Collapse}</button></div>` +
			'<div class="file-tree" role="tree" tabindex="0"></div></div>' +
			'<div class="sidebar-pane" data-pane="Search" hidden>' +
			'<div class="search-box"><input class="search-input" placeholder="Search every note" aria-label="Search every note" spellcheck="false"><button type="button" class="find-toggle" data-toggle="Case" title="Match case">Aa</button><button type="button" class="find-toggle" data-toggle="Regex" title="Regular expression">.*</button></div>' +
			'<div class="search-hint">Words or tag:Name. Enter opens the first result.</div><div class="search-result"></div></div>' +
			`<button type="button" class="vault-button" title="Switch vault" aria-haspopup="menu"><span class="vault-name"></span>${icon.ChevronUpDown}</button>` +
			'<div class="sidebar-resize" title="Drag to resize"></div>';
		this.tree = element.querySelector('.file-tree')!;
		holdScroll(this.tree);
		this.searchInput = element.querySelector('.search-input')!;
		this.searchResult = element.querySelector('.search-result')!;
		this.notice = element.querySelector('.vault-notice')!;
		this.notice.addEventListener('click', (event) => {
			const action = (event.target as Element).closest<HTMLElement>('[data-notice]')?.dataset.notice;
			if (action === 'Move') option.moveToFolder();
			else if (action === 'Download') option.downloadAll();
		});
		for (const button of element.querySelectorAll<HTMLButtonElement>('.sidebar-tab')) button.addEventListener('click', () => this.showTab(button.dataset.tab as Tab));
		element.querySelector('[data-action="NewNote"]')!.addEventListener('click', () => option.newNote(this.selectedFolder()));
		element.querySelector('[data-action="NewFolder"]')!.addEventListener('click', () => void this.newFolder(this.selectedFolder()));
		element.querySelector('[data-action="Sort"]')!.addEventListener('click', (event) => {
			const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
			new Menu(
				[
					{ title: `${this.order === 'NameAscending' ? '✓ ' : ''}Name (A to Z)`, run: () => this.setOrder('NameAscending') },
					{ title: `${this.order === 'NameDescending' ? '✓ ' : ''}Name (Z to A)`, run: () => this.setOrder('NameDescending') },
				],
				{ x: rect.left, y: rect.bottom + 4 },
			);
		});
		element.querySelector('[data-action="Collapse"]')!.addEventListener('click', () => {
			this.expandedSet.clear();
			this.saveLayout();
			this.render();
		});
		element.querySelector('.vault-button')!.addEventListener('click', (event) => {
			const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
			option.vaultMenu(rect.left, rect.top - 4);
		});
		this.searchInput.addEventListener('input', () => {
			clearTimeout(this.searchTimer);
			this.searchTimer = setTimeout(() => this.renderSearch(), 150);
		});
		this.searchInput.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') this.searchResult.querySelector<HTMLElement>('[data-path]')?.click();
		});
		for (const button of element.querySelectorAll<HTMLButtonElement>('.search-box [data-toggle]')) {
			button.addEventListener('click', () => {
				if (button.dataset.toggle === 'Case') this.matchCase = !this.matchCase;
				else this.regex = !this.regex;
				button.classList.toggle('active', button.dataset.toggle === 'Case' ? this.matchCase : this.regex);
				this.renderSearch();
			});
		}
		this.bindTree();
		this.bindResize();
		this.showTab(this.tab);
	}

	// ------------------------------------------------------------ layout

	private readLayout(): SavedLayout {
		return readJson<SavedLayout>(layoutKey, {});
	}

	private saveLayout(): void {
		const id = this.option.workspace.source?.id;
		const expanded = { ...(this.layout.expanded ?? {}) };
		if (id) expanded[id] = [...this.expandedSet];
		this.layout = { ...this.layout, tab: this.tab, order: this.order, expanded };
		writeJson(layoutKey, this.layout);
	}

	/** Called when a vault opens: restores its open folders, and warns when its notes live in the browser. */
	attach(): void {
		const source = this.option.workspace.source;
		scrollBoxTo(this.tree, 0);
		this.drawerOpen = false;
		this.expandedSet = new Set(source ? (this.layout.expanded?.[source.id] ?? []) : []);
		const browser = source?.kind === 'Browser';
		const name = this.element.querySelector<HTMLElement>('.vault-name')!;
		// the quick notes' own name, and where they are, in your language (a vault's name is yours)
		name.textContent = source ? (browser ? t(source.name) : source.name) : t('No vault open');
		name.dataset.where = browser ? ` · ${t(platform.kind === 'Native' ? 'in the app' : 'in this browser')}` : '';
		this.element.classList.toggle('in-browser', browser);
		this.element.classList.toggle('no-vault', !this.option.workspace.vault);
		// quick notes are a few loose notes: no folders to make there
		this.element.querySelector<HTMLElement>('[data-action="NewFolder"]')!.hidden = browser;
		this.element.querySelector<HTMLElement>('.sidebar-tool-row')!.hidden = !this.option.workspace.vault;
		this.element.querySelector('.search-hint')!.textContent = this.option.workspace.vault ? 'Words or tag:Name. Enter opens the first result.' : 'Search looks through the notes of a vault. Open one first.';
		this.notice.hidden = !browser;
		this.notice.innerHTML = browser
			? `<div class="vault-notice-title">${icon.Warning}<span>${escapeHtml(t(platform.kind === 'Native' ? 'Kept only in the app' : 'Kept only in this browser'))}</span></div>` +
				`<p>${escapeHtml(t(platform.kind === 'Native' ? 'Deleting the app deletes these notes. There is no trash: a deleted note comes back only with the Undo button shown for a few seconds right after.' : 'Clearing this site’s data deletes these notes. There is no trash: a deleted note comes back only with the Undo button shown for a few seconds right after.'))} ${escapeHtml(t(this.option.canOpenFolder ? 'Move them to a folder to keep them.' : 'Download them now and then to keep a copy.'))}</p>` +
				'<div class="vault-notice-row">' +
				(this.option.canOpenFolder ? `<button type="button" class="vault-notice-button" data-notice="Move">${icon.FolderOpen}<span>${escapeHtml(t('Move to a folder'))}</span></button>` : '') +
				`<button type="button" class="vault-notice-button" data-notice="Download">${icon.Download}<span>${escapeHtml(t('Download .zip'))}</span></button></div>`
			: '';
		this.searchInput.value = '';
		this.searchResult.replaceChildren();
		this.render();
	}

	/** On a phone the sidebar is a drawer over the note: it opens when asked and starts closed, as in Obsidian mobile. */
	private phone(): boolean {
		return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches;
	}

	isOpen(): boolean {
		if (this.phone()) return this.drawerOpen;
		return this.option.workspace.vault ? this.layout.open !== false : this.layout.openNoVault === true;
	}

	setOpen(open: boolean): void {
		if (this.phone()) {
			this.drawerOpen = open;
			return;
		}
		if (this.option.workspace.vault) this.layout.open = open;
		else this.layout.openNoVault = open;
		this.saveLayout();
	}

	width(): number {
		return this.layout.width ?? 260;
	}

	showTab(tab: Tab): void {
		this.tab = tab;
		for (const button of this.element.querySelectorAll<HTMLElement>('.sidebar-tab')) button.classList.toggle('active', button.dataset.tab === tab);
		for (const pane of this.element.querySelectorAll<HTMLElement>('.sidebar-pane')) pane.hidden = pane.dataset.pane !== tab;
		this.saveLayout();
		if (tab === 'Search') this.searchInput.focus();
	}

	focusSearch(query?: string): void {
		this.showTab('Search');
		if (query !== undefined) this.searchInput.value = query;
		this.searchInput.focus();
		this.searchInput.select();
		this.renderSearch();
	}

	private setOrder(order: SortOrder): void {
		this.order = order;
		this.saveLayout();
		this.render();
	}

	// ------------------------------------------------------------ file tree

	/** The folder of the selected note (for New note / New folder), or the root. */
	private selectedFolder(): string {
		const note = this.option.workspace.note;
		return note && !note.external && this.option.workspace.option.setting('File.NewNoteLocation') === 'CurrentFolder' ? parentPath(note.path) : '';
	}

	/** Opens the folders above a path and scrolls it into view. */
	reveal(path: string): void {
		for (let parent = parentPath(path); parent !== ''; parent = parentPath(parent)) this.expandedSet.add(parent);
		this.saveLayout();
		this.render();
		this.tree.querySelector(`[data-path="${path.replace(/["\\]/g, '\\$&')}"]`)?.scrollIntoView({ block: 'nearest' });
	}

	render(): void {
		const workspace = this.option.workspace;
		const vault = workspace.vault;
		if (!vault) {
			this.option.renderNoVault(this.tree);
			return;
		}
		const note = workspace.note;
		const current = workspace.file ?? (note && !note.external ? note.path : undefined);
		// new notes (in any tab) show where they will be, before they are written
		const pendingList = workspace.openNoteList().flatMap((item) => (!item.external && item.savedText === undefined && !vault.has(item.path) ? [item.path] : []));
		const rowList: string[] = [];
		// (on a touch screen a held row opens its menu, and the system's own drag would take the finger)
		const held = window.matchMedia?.('(pointer: coarse)').matches === true;
		const walk = (folder: string, depth: number): void => {
			const childList = vault.childList(folder, this.order).map((entry) => ({ ...entry, pending: false }));
			const pendingHere = pendingList.filter((path) => parentPath(path) === folder);
			if (pendingHere.length > 0) {
				for (const path of pendingHere) childList.push({ path, kind: 'File', pending: true });
				childList.sort((left, right) => (left.kind !== right.kind ? (left.kind === 'Folder' ? -1 : 1) : (this.order === 'NameDescending' ? -1 : 1) * baseName(left.path).localeCompare(baseName(right.path), undefined, { numeric: true, sensitivity: 'base' })));
			}
			for (const entry of childList) {
				const folderRow = entry.kind === 'Folder';
				const open = folderRow && this.expandedSet.has(entry.path);
				const note = extensionOf(entry.path) === 'oi';
				const name = folderRow ? baseName(entry.path) : note ? stemOf(entry.path) : baseName(entry.path);
				const renaming = this.renamePath === entry.path;
				const nameHtml = renaming ? `<input class="tree-rename" value="${escapeHtml(name)}" aria-label="New name" spellcheck="false">` : `<span class="tree-name">${escapeHtml(name)}</span>`;
				// a folder's color (its own, or the folder's around a file): themes draw it as they like
				const color = this.option.folderColor?.(entry.path, false);
				// a folder's own color, or a note's
				const own = this.option.folderColor?.(entry.path, true) !== undefined;
				rowList.push(
					`<div class="tree-item${folderRow ? ' tree-folder' : ''}${entry.path === current ? ' active' : ''}${entry.pending ? ' pending' : ''}${!folderRow && !note ? (mediaKindOf(entry.path) || isDataFile(entry.path) ? ' media' : ' other') : ''}${color ? ' colored' : ''}${own ? ' own-color' : ''}" role="treeitem" data-oi-part="TreeRow" data-path="${escapeHtml(entry.path)}" data-kind="${entry.kind}" data-depth="${depth}"${entry.path === current ? ' data-active' : ''}${folderRow ? ` aria-expanded="${open}"` : ''} draggable="${!renaming && !entry.pending && !held}" style="--depth: ${depth}${color ? `; --oi-folder-color: ${escapeHtml(color)}` : ''}">` +
						`<span class="tree-chevron">${folderRow ? (open ? icon.ChevronDown : icon.Chevron) : ''}</span>${nameHtml}</div>`,
				);
				if (open) walk(entry.path, depth + 1);
			}
		};
		walk('', 0);
		// a redraw while naming (the folder watcher hears the folder just made) keeps the field as typed:
		// the old field is dropped quietly, so its blur doesn't count as clicking away
		const before = this.tree.querySelector<HTMLInputElement>('.tree-rename');
		const kept = before && this.renamePath !== undefined ? { value: before.value, defaultValue: before.defaultValue, start: before.selectionStart, end: before.selectionEnd, focused: document.activeElement === before } : undefined;
		if (before) before.dataset.dropped = '';
		this.tree.innerHTML = rowList.length > 0 ? rowList.join('') : `<div class="tree-empty">${escapeHtml(t('No note yet. Make one with the button above or Alt+N.'))}</div>`;
		const input = this.tree.querySelector<HTMLInputElement>('.tree-rename');
		if (input) {
			if (kept && kept.defaultValue === input.defaultValue) {
				input.value = kept.value;
				if (kept.focused) input.focus();
				input.setSelectionRange(kept.start, kept.end);
			} else {
				input.focus();
				input.select();
			}
			const finish = (how: 'Enter' | 'Escape' | 'Blur'): void => {
				if (input.dataset.dropped !== undefined) return;
				const path = this.renamePath;
				if (path === undefined) return;
				this.renamePath = undefined;
				const name = input.value.trim();
				if (path === this.newFolderPath) {
					this.newFolderPath = undefined;
					// a folder just made and left as it came (Escape, or clicked away from Untitled) goes, as a blank new note does
					const untouched = how === 'Escape' || name === '' || (how === 'Blur' && name === input.defaultValue);
					void this.option.workspace.settleNewFolder(path, untouched ? undefined : name).then(() => this.render());
					return;
				}
				if (how === 'Escape' || name === '') {
					this.render();
					return;
				}
				void this.option.workspace.rename(path, name).then(() => this.render());
			};
			input.addEventListener('keydown', (event) => {
				if (event.key === 'Enter') finish('Enter');
				if (event.key === 'Escape') finish('Escape');
				// Ctrl+Z with nothing typed (or all of it taken back): as Escape, so a folder just made goes again
				if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && input.value === input.defaultValue) {
					event.preventDefault();
					finish('Escape');
				}
				event.stopPropagation();
			});
			input.addEventListener('blur', () => finish('Blur'));
		}
	}

	/** Notes, and the files the app can show on their own. */
	private canOpen(path: string): boolean {
		return extensionOf(path) === 'oi' || mediaKindOf(path) !== undefined || isDataFile(path) || this.option.moduleOpens?.(path) === true;
	}

	private open(path: string, how: OpenHow): void {
		if (extensionOf(path) === 'oi') this.option.openNote(path, how);
		else if (mediaKindOf(path) || isDataFile(path) || this.option.moduleOpens?.(path)) this.option.openFile(path, how);
		else this.option.notify(tr`No module opens .${extensionOf(path)} files yet.`);
	}

	startRename(path: string): void {
		this.renamePath = path;
		this.reveal(path);
	}

	/** A folder just made, being named (named, it stays; left as it came, it goes). */
	private newFolderPath: string | undefined;

	private async newFolder(parent: string): Promise<void> {
		const path = await this.option.workspace.createFolder(parent);
		if (!path) return;
		this.expandedSet.add(parent);
		this.newFolderPath = path;
		this.startRename(path);
	}

	private bindTree(): void {
		this.tree.addEventListener('click', (event) => {
			const row = (event.target as Element).closest<HTMLElement>('.tree-item');
			if (!row || (event.target as Element).closest('.tree-rename')) return;
			const path = row.dataset.path!;
			if (row.dataset.kind === 'Folder') {
				if (this.expandedSet.has(path)) this.expandedSet.delete(path);
				else this.expandedSet.add(path);
				this.saveLayout();
				this.render();
				return;
			}
			this.open(path, event.ctrlKey || event.metaKey ? 'Background' : 'Here');
		});
		// a double-click keeps the file in a tab of its own (its first click showed it here)
		this.tree.addEventListener('dblclick', (event) => {
			const row = (event.target as Element).closest<HTMLElement>('.tree-item');
			if (!row || row.dataset.kind !== 'File' || event.ctrlKey || event.metaKey || (event.target as Element).closest('.tree-rename') || !this.canOpen(row.dataset.path!)) return;
			this.open(row.dataset.path!, 'NewTab');
		});
		// a middle-click opens a note in a new tab, as in a browser
		this.tree.addEventListener('mousedown', (event) => {
			if (event.button === 1) event.preventDefault();
		});
		this.tree.addEventListener('auxclick', (event) => {
			const row = (event.target as Element).closest<HTMLElement>('.tree-item');
			if (event.button !== 1 || !row || row.dataset.kind !== 'File' || !this.canOpen(row.dataset.path!)) return;
			event.preventDefault();
			this.open(row.dataset.path!, 'Background');
		});
		this.tree.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			if (!this.option.workspace.vault) return;
			const row = (event.target as Element).closest<HTMLElement>('.tree-item');
			const path = row?.dataset.path;
			const folder = row?.dataset.kind === 'Folder' ? path! : path ? parentPath(path) : '';
			const workspace = this.option.workspace;
			const itemList: MenuItem[] = [{ title: 'New note', icon: icon.FilePlus, run: () => this.option.newNote(folder) }];
			if (workspace.source?.kind !== 'Browser') itemList.push({ title: 'New folder', icon: icon.FolderPlus, run: () => void this.newFolder(folder) });
			if (path && row?.classList.contains('pending') === false) {
				if (row.dataset.kind === 'File' && this.canOpen(path)) itemList.unshift({ title: 'Open', run: () => this.open(path, 'Here') }, { title: 'Open in a new tab', run: () => this.open(path, 'NewTab') });
				if (row.dataset.kind === 'Folder' && this.option.colorFolder) {
					const x = event.clientX;
					const y = event.clientY;
					itemList.push({ title: 'Folder color', separatorBefore: true, run: () => this.option.colorFolder?.(path, x, y) });
				}
				if (row.dataset.kind === 'File' && path.endsWith('.oi') && this.option.colorNote) {
					const x = event.clientX;
					const y = event.clientY;
					itemList.push({ title: 'Note color', separatorBefore: true, run: () => this.option.colorNote?.(path, x, y) });
				}
				itemList.push(
					{ title: 'Rename', hint: 'F2', separatorBefore: true, run: () => this.startRename(path) },
					...(row.dataset.kind === 'File' ? [{ title: 'Copy link', run: () => this.option.copyLink(path) }] : []),
					{ title: workspace.deletesForGood() ? 'Delete' : 'Move to trash', hint: 'Del', icon: icon.Trash, danger: true, separatorBefore: true, run: () => void workspace.delete(path) },
				);
			}
			new Menu(itemList, { x: event.clientX, y: event.clientY });
		});
		// F2 renames and Delete deletes what is open, as in a file manager
		this.tree.addEventListener('keydown', (event) => {
			const workspace = this.option.workspace;
			const note = workspace.note;
			const shown = workspace.file ?? (note && !note.external ? note.path : undefined);
			if (!shown || (event.key !== 'F2' && event.key !== 'Delete')) return;
			event.preventDefault();
			if (event.key === 'F2') this.startRename(shown);
			else void workspace.delete(shown);
		});
		// drag files and folders onto folders (or the empty area for the vault root)
		let dragPath: string | undefined;
		this.tree.addEventListener('dragstart', (event) => {
			const row = (event.target as Element).closest<HTMLElement>('.tree-item');
			dragPath = row?.dataset.path;
			if (dragPath && event.dataTransfer) {
				event.dataTransfer.setData('text/plain', dragPath);
				// a file dropped on a note is linked there (a picture shows): the page reads this type
				if (row?.dataset.kind === 'File') event.dataTransfer.setData(vaultPathType, dragPath);
				event.dataTransfer.effectAllowed = 'copyMove';
			}
		});
		const targetFolder = (event: DragEvent): string | undefined => {
			const row = (event.target as Element).closest<HTMLElement>('.tree-item');
			if (!row) return '';
			const path = row.dataset.path!;
			return row.dataset.kind === 'Folder' ? path : parentPath(path);
		};
		this.tree.addEventListener('dragover', (event) => {
			const folder = targetFolder(event);
			if (dragPath === undefined || folder === undefined || isInside(folder, dragPath)) return;
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
			for (const row of this.tree.querySelectorAll('.drop-target')) row.classList.remove('drop-target');
			if (folder === '') this.tree.classList.add('drop-target');
			else {
				this.tree.classList.remove('drop-target');
				this.tree.querySelector(`[data-path="${folder.replace(/["\\]/g, '\\$&')}"]`)?.classList.add('drop-target');
			}
		});
		const clear = (): void => {
			this.tree.classList.remove('drop-target');
			for (const row of this.tree.querySelectorAll('.drop-target')) row.classList.remove('drop-target');
		};
		this.tree.addEventListener('dragleave', (event) => {
			if (!this.tree.contains(event.relatedTarget as Node)) clear();
		});
		this.tree.addEventListener('drop', (event) => {
			event.preventDefault();
			const folder = targetFolder(event);
			const path = dragPath;
			dragPath = undefined;
			clear();
			if (path === undefined || folder === undefined || isInside(folder, path)) return;
			void this.option.workspace.move(path, folder).then(() => {
				if (folder) this.expandedSet.add(folder);
				this.render();
			});
		});
		this.tree.addEventListener('dragend', () => {
			dragPath = undefined;
			clear();
		});
	}

	private bindResize(): void {
		const handle = this.element.querySelector<HTMLElement>('.sidebar-resize')!;
		handle.addEventListener('pointerdown', (event) => {
			event.preventDefault();
			handle.setPointerCapture(event.pointerId);
			const start = event.clientX;
			const startWidth = this.element.getBoundingClientRect().width;
			const move = (moveEvent: PointerEvent): void => {
				// a sidebar on the right grows to the left
				const way = document.documentElement.dataset.oiSidebar === 'Right' ? -1 : 1;
				const width = Math.max(180, Math.min(520, startWidth + (moveEvent.clientX - start) * way));
				this.element.style.width = `${width}px`;
				this.layout.width = width;
			};
			const up = (): void => {
				handle.removeEventListener('pointermove', move);
				handle.removeEventListener('pointerup', up);
				this.saveLayout();
			};
			handle.addEventListener('pointermove', move);
			handle.addEventListener('pointerup', up);
		});
	}

	// ------------------------------------------------------------ search

	private renderSearch(): void {
		const vault = this.option.workspace.vault;
		const query = this.searchInput.value;
		if (!vault || query.trim() === '') {
			this.searchResult.replaceChildren();
			return;
		}
		// tag: lists the vault's tags (filtered by what follows); a click searches one, a right-click opens its menu
		const tagPart = /^tag:#?(.*)$/i.exec(query.trim());
		const tagMatchList = tagPart ? vault.allTagList().filter((entry) => entry.tag.toLowerCase().includes(tagPart[1]!.trim().toLowerCase())) : [];
		const exact = tagPart !== null && tagMatchList.some((entry) => entry.tag.toLowerCase() === tagPart[1]!.trim().toLowerCase());
		const tagHtml =
			tagPart && !exact
				? tagMatchList.length
					? `<div class="search-summary">${escapeHtml(tagMatchList.length === 1 ? t('1 tag') : tr`${tagMatchList.length} tags`)}</div><div class="search-tag-list">${tagMatchList
							.slice(0, 200)
							.map((entry) => `<button type="button" class="search-tag" data-search-tag="${escapeHtml(entry.tag)}" data-oi-tag="${escapeHtml(entry.tag)}" title="${escapeHtml(t('Right-click for its color and Rename everywhere'))}">#${escapeHtml(entry.tag)}<span class="search-count">${entry.count}</span></button>`)
							.join('')}</div>`
					: `<div class="search-none">${escapeHtml(t('No tag matches.'))}</div>`
				: '';
		if (tagHtml) {
			this.searchResult.innerHTML = tagHtml;
			for (const item of this.searchResult.querySelectorAll<HTMLElement>('[data-search-tag]')) {
				item.addEventListener('click', () => {
					this.searchInput.value = `tag:${item.dataset.searchTag}`;
					this.renderSearch();
				});
				item.addEventListener('contextmenu', (event) => {
					event.preventDefault();
					this.option.tagMenu?.(item.dataset.searchTag!, event.clientX, event.clientY);
				});
			}
			return;
		}
		const resultList = vault.search(query, { matchCase: this.matchCase, regex: this.regex });
		if (resultList.length === 0) {
			this.searchResult.innerHTML = '<div class="search-none">No notes match.</div>';
			return;
		}
		const total = resultList.reduce((sum, result) => sum + result.matchList.length, 0);
		this.searchResult.innerHTML =
			`<div class="search-summary">${resultList.length} ${resultList.length === 1 ? 'note' : 'notes'}${total ? `, ${total} ${total === 1 ? 'match' : 'matches'}` : ''}</div>` +
			resultList
				.map(
					(result) =>
						`<div class="search-file" data-path="${escapeHtml(result.path)}" role="button" tabindex="0"><span>${escapeHtml(stemOf(result.path))}</span>${result.matchList.length ? `<span class="search-count">${result.matchList.length}</span>` : ''}</div>` +
						result.matchList
							.map(
								(match) =>
									`<div class="search-line" data-path="${escapeHtml(result.path)}" role="button" tabindex="0">${escapeHtml(match.text.slice(0, match.start))}<mark>${escapeHtml(match.text.slice(match.start, match.end))}</mark>${escapeHtml(match.text.slice(match.end))}</div>`,
							)
							.join(''),
				)
				.join('');
		for (const item of this.searchResult.querySelectorAll<HTMLElement>('[data-path]')) {
			item.addEventListener('click', (event) => {
				const tagQuery = /^tag:#?(.+)$/i.exec(query.trim());
				this.option.openSearchResult(item.dataset.path!, tagQuery ? `#${tagQuery[1]}` : query, this.matchCase, this.regex, event.ctrlKey || event.metaKey ? 'Background' : 'Here');
			});
		}
	}

	/** Searches again after notes changed. */
	refreshSearch(): void {
		if (this.tab === 'Search' && this.searchInput.value.trim() !== '') this.renderSearch();
	}
}
