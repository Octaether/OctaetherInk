// What the app gives modules and plugins: assets, block guides, the note index, menus, commands, the
// vault's files, and its settings (the AI uses these).

import { RenderHost } from '@octaether/core-render';
import {
	type AssetResolver,
	type BlockGuide,
	type MenuEntry,
	type PopupMenu,
	type SettingDefinition,
	assetExtension,
	blockGuideExtension,
	menuExtension,
	type CommandAccess,
	type VaultChange,
	type VaultFile,
	commandExtension,
	noteIndexExtension,
	t,
	vaultFileExtension,
	tr,
	normalizeHex,
	type SettingAccess,
	type SettingEntry,
	settingExtension,
	type PageAccess,
	pageExtension,
	sourceOffsetAtPoint,
} from '@octaether/core-sdk';
import { Vault, baseName, isNote, parentPath } from '@octaether/core-vault';
import { createNoteIndex } from './note-index';
import { NoteModel } from '@octaether/core-model';
import { boardPageChanged, isBoardNote } from '@octaether/module-board';
import { Menu, type MenuItem, closeAllMenu, confirmDialog, promptDialog, toast } from './ui';
import { newNoteText } from './workspace';
import { appSettingList, modeSetting, themeSetting } from './setting-definition';
import { cssColorOf } from './tag-color';
import type { AppContext } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface AppExtensionApi {
	assetUrl(source: string): Promise<string | undefined>;
	forgetAsset(): void;
	/** Tells tools on the page (Ink's pen) that the page on screen changed: another view, note, or pane. */
	pageChanged(): void;
}

export function installAppExtension(app: AppContext): AppExtensionApi {
	const { commandRegistry, registry, setting, themeRegistry } = app;
	// Files notes show (pictures, videos): found in the open vault as Obsidian finds them, read once,
	// and kept as blob URLs until the vault closes.
	const assetUrlMap = new Map<string, Promise<string | undefined>>();
	let assetVault: Vault | undefined;

	function forgetAsset(): void {
		for (const url of assetUrlMap.values()) void url.then((value) => value && URL.revokeObjectURL(value));
		assetUrlMap.clear();
	}

	function assetUrl(source: string): Promise<string | undefined> {
		const vault = app.workspace.vault;
		if (vault !== assetVault) {
			forgetAsset();
			assetVault = vault;
		}
		const path = vault?.findFile(source, app.workspace.note?.path ?? '');
		if (!vault || !path) return Promise.resolve(undefined);
		let url = assetUrlMap.get(path);
		if (!url) {
			url = vault.readBinary(path).then(
				(blob) => URL.createObjectURL(blob),
				() => undefined,
			);
			assetUrlMap.set(path, url);
		}
		return url;
	}

	registry.registerExtension(assetExtension, {
		url: assetUrl,
		blob: async (source) => {
			const vault = app.workspace.vault;
			const path = vault?.findFile(source, app.workspace.note?.path ?? '');
			return vault && path ? vault.readBinary(path).catch(() => undefined) : undefined;
		},
	} satisfies AssetResolver);
	// the note on screen in the Edit view, for a tool that writes across its blocks (Ink's pen)
	const pageListenerSet = new Set<() => void>();
	const pageChanged = (): void => {
		// the Board's tools come with a note that is a Board, and go with the page (the Source or Read view, another note)
		const note = app.workspace.note;
		boardPageChanged(note !== undefined && app.viewMode === 'Edit' && !app.graphShown() && isBoardNote(note.model));
		for (const listener of pageListenerSet) listener();
	};
	app.workspace.subscribe((event) => {
		if (event === 'Note' || event === 'Tab') pageChanged();
	});
	registry.registerExtension(pageExtension, {
		current() {
			const note = app.workspace.note;
			if (!note || app.viewMode !== 'Edit' || app.graphShown() || app.pageElement.hidden) return undefined;
			return {
				noteElement: app.noteElement,
				pageElement: app.pageElement,
				note: note.model,
				release: () => {
					app.session.close();
					app.session.select(undefined);
				},
				select: (key) => app.session.select(key),
				edit(key, at) {
					const node = note.model.get(key);
					const definition = node && registry.blockType(node.type);
					// (a block that holds blocks has none of its own to type, unless it has words of its own: a shape's)
					if (!node || (definition?.layout && definition.edit?.label !== true) || definition?.edit?.kind === 'Structured') return false;
					const content = at ? app.host.contentOf(key) : undefined;
					const offset = content && at ? sourceOffsetAtPoint(content, at.x, at.y, document.elementFromPoint(at.x, at.y)) : undefined;
					app.session.edit(key, offset === undefined ? undefined : { start: offset, end: offset });
					return app.session.editingKey() === key;
				},
				editing: () => app.session.editingKey(),
				insert: (source) => app.insertBlock(source),
				pickTemplate: (at, run) => void new Menu(app.templateItemList((template) => run(template.source)), { ...at, search: true }),
				menu: (key, at) => app.blockMenu(key, at.x, at.y),
			};
		},
		shown() {
			const note = app.workspace.note;
			if (!note || app.graphShown()) return undefined;
			return { note: note.model, name: note.path.replace(/^.*\//, '').replace(/\.oi$/i, ''), path: note.external ? undefined : note.path };
		},
		onChange(listener) {
			pageListenerSet.add(listener);
			return () => pageListenerSet.delete(listener);
		},
	} satisfies PageAccess);
	// how each block type that is on is written, in its module's own words (what the AI plugin reads)
	registry.registerExtension(blockGuideExtension, { list: () => registry.guideList() } satisfies BlockGuide);
	// the vault's notes, for calendars and tables of notes
	registry.registerExtension(
		noteIndexExtension,
		createNoteIndex({
			workspace: app.workspace,
			formatOption: () => registry.formatOption(),
			newNoteText,
			open: (path, newTab) => (isNote(path) ? void app.workspace.openNote(path, { newTab }) : void app.workspace.openFile(path, { newTab })),
			// what blocks write into other notes and files: steps of the app's Ctrl+Z
			record: (key, undo, redo) => app.setting.recordStep(key, undo, redo),
			forgetStep: (key) => app.setting.forgetStep(key),
			notify: (message, action) => toast(message, undefined, action),
		}),
	);
	// the app's menus, for modules' own (a table's column menu, a calendar event's)
	const menuItemOf = (entry: MenuEntry): MenuItem => ({
		// a module's menu holds names of yours (columns, choices) beside its own words: it says them itself
		literal: true,
		title: entry.title,
		explain: entry.explain,
		hint: entry.checked && entry.icon ? (entry.hint || '✓') : entry.hint,
		danger: entry.danger,
		separatorBefore: entry.separatorBefore,
		icon: entry.checked && !entry.icon ? '✓' : entry.icon,
		group: entry.group,
		keywordList: entry.keywordList,
		stay: entry.stay,
		run: entry.run,
		itemList: entry.childList?.map(menuItemOf),
	});
	registry.registerExtension(menuExtension, {
		open: ({ x, y, itemList, search, onClose, refresh }) => void new Menu(itemList.map(menuItemOf), { x, y, search, onClose, ...(refresh ? { refresh: () => refresh().map(menuItemOf) } : {}) }),
		openQuery: ({ x, y, itemList, emptyText, free, className, onClose }) => {
			const menu = new Menu(itemList.map(menuItemOf), { x, y, externalQuery: true, emptyText, free, onClose });
			if (className) menu.element.classList.add(className);
			return { setQuery: (query) => menu.setQuery(query), place: (left, top, above) => menu.place(left, top, above), replace: (next) => menu.replace(next.map(menuItemOf)), close: () => menu.close() };
		},
		close: () => closeAllMenu(),
		prompt: (message, value, action) => promptDialog(message, value, action),
		confirm: (message, action, danger) => confirmDialog(message, action, danger),
		notify: (message) => toast(message),
	} satisfies PopupMenu);
	registry.registerExtension(commandExtension, {
		list: () =>
			commandRegistry
				.list()
				.filter((command) => command.when === undefined && !command.id.startsWith('Macro.'))
				.map((command) => ({ id: command.id, title: command.title, ...(command.explain ? { explain: command.explain } : {}) })),
		run: (id, argument) => commandRegistry.run(id, argument),
	} satisfies CommandAccess);

	/** A picture of a note as the app draws it, made off screen so nothing on screen moves. */
	/** One block of a drawn note: by its type (`Plot`, `Plot 2`), or the innermost block whose text has these words. */
	function frameOf(root: HTMLElement, block: string): HTMLElement | undefined {
		const frameList = [...root.querySelectorAll<HTMLElement>('.oi-frame')];
		const typed = /^([A-Z][A-Za-z]*)(?:\s+(\d+))?$/.exec(block.trim());
		if (typed) {
			const ofType = frameList.filter((frame) => frame.dataset.oiType === typed[1]);
			if (ofType.length) return ofType[Number(typed[2] ?? 1) - 1];
		}
		const words = block.replace(/\s+/g, ' ').trim().toLowerCase();
		const textOf = (frame: HTMLElement): string => (frame.textContent ?? '').replace(/\s+/g, ' ').toLowerCase();
		const matchList = frameList.filter((frame) => textOf(frame).includes(words));
		return matchList.find((frame) => !matchList.some((other) => other !== frame && frame.contains(other)));
	}

	async function notePicture(path: string, block?: string): Promise<Blob | undefined> {
		const vault = app.workspace.vault;
		if (!vault?.has(path) || !isNote(path)) return undefined;
		const text = app.workspace.openNoteList().find((note) => note.path === path)?.model.serialize() ?? (await vault.read(path));
		const stage = document.createElement('div');
		stage.setAttribute('style', 'position:fixed;left:-20000px;top:0;width:760px;background:var(--oi-color-background)');
		stage.setAttribute('aria-hidden', 'true');
		const root = document.createElement('div');
		stage.append(root);
		document.body.append(stage);
		const pictureHost = new RenderHost(root, registry, themeRegistry);
		try {
			pictureHost.setReadOnly(true);
			pictureHost.mount(NoteModel.fromText(text, registry.formatOption()));
			// modules that load on first use (plots, tables) draw a moment later
			for (let round = 0; round < 6; round++) await new Promise((done) => setTimeout(done, 80));
			// the whole note, or one block of it (a plot to check, without the rest made small around it)
			const target = block?.trim() ? frameOf(root, block) : root;
			if (!target) return undefined;
			const { elementPicture } = await import('./export-image');
			return await elementPicture(target, { background: themeRegistry.current().token['Color.Background'] ?? '#ffffff', padding: target === root ? 24 : 16, scale: 1 });
		} catch {
			return undefined;
		} finally {
			pictureHost.destroy();
			stage.remove();
		}
	}

	/** A change of the vault the plugin made, and its way back. */
	const change = (path: string, undo: () => Promise<void>): VaultChange => ({ path, undo });

	registry.registerExtension(vaultFileExtension, {
		name: () => (app.workspace.kind === 'Vault' ? app.workspace.source?.name : undefined),
		// the guide lives in memory: snippets, themes, and languages of yours are not kept in it
		lasting: () => app.workspace.kind === 'Vault' && app.workspace.source?.kind !== 'Guide',
		list(folder = '') {
			const vault = app.workspace.vault;
			if (!vault || app.workspace.kind !== 'Vault') return [];
			const hidden = folder === '.oi' || folder.startsWith('.oi/');
			const list = hidden ? vault.allEntryList() : vault.visibleEntryList();
			return list.filter((entry) => folder === '' || entry.path.startsWith(`${folder}/`)).map((entry) => ({ path: entry.path, kind: entry.kind }));
		},
		has: (path) => app.workspace.kind === 'Vault' && (app.workspace.vault?.has(path) ?? false),
		async read(path) {
			const vault = app.workspace.vault;
			if (!vault || app.workspace.kind !== 'Vault' || vault.kindOf(path) !== 'File') return undefined;
			const open = app.workspace.openNoteList().find((note) => !note.external && note.path === path);
			if (open) return open.model.serialize();
			if (!/\.(?:oi|md|txt|csv|tsv|json|svg|html|css|js|ts|py|tex|bib|yaml|yml|xml)$/i.test(path)) return undefined;
			return vault.read(path);
		},
		async write(path, text) {
			const vault = app.workspace.vault;
			if (!vault || app.workspace.kind !== 'Vault') throw new Error(t('No vault is open'));
			const open = app.workspace.openNoteList().find((note) => !note.external && note.path === path);
			if (open) {
				// a note that is open changes in its tab: one undo step there, saved as typing is
				const before = open.model.serialize();
				open.model.setText(text);
				await app.workspace.save(false, open);
				return change(path, async () => {
					const now = app.workspace.openNoteList().find((note) => note.path === path);
					if (now) {
						now.model.setText(before);
						await app.workspace.save(false, now);
					} else await vault.write(path, before);
				});
			}
			const existed = vault.kindOf(path) === 'File';
			const before = existed ? await vault.read(path) : undefined;
			await vault.write(path, text);
			return change(path, async () => {
				if (before !== undefined) await vault.write(path, before);
				else await app.workspace.trashQuietly(path);
			});
		},
		async addFile(folder, name, data) {
			const vault = app.workspace.vault;
			if (!vault || app.workspace.kind !== 'Vault') throw new Error(t('No vault is open'));
			return vault.addFile(folder, name, data);
		},
		async makeFolder(path) {
			const vault = app.workspace.vault;
			if (!vault || app.workspace.kind !== 'Vault') throw new Error(t('No vault is open'));
			const made = await vault.createFolder(parentPath(path), baseName(path));
			return change(made, async () => void (await app.workspace.trashQuietly(made)));
		},
		async move(path, target) {
			const moved = await app.workspace.relocate(path, target);
			return change(moved, async () => void (await app.workspace.relocate(moved, path)));
		},
		async remove(path) {
			// only the app's own files: a note never goes without the trash
			if (!path.startsWith('.oi/') || path.startsWith('.oi/Trash')) throw new Error(tr`Couldn’t delete “${path}”.`);
			await app.workspace.vault?.deleteForever(path);
		},
		async trash(path) {
			const undo = await app.workspace.trashQuietly(path);
			if (!undo) throw new Error(tr`Couldn’t delete “${path}”.`);
			return change(path, undo);
		},
		search(query, limit = 20) {
			const vault = app.workspace.vault;
			if (!vault || app.workspace.kind !== 'Vault') return [];
			return vault
				.search(query)
				.slice(0, limit)
				.map((result) => ({ path: result.path, line: result.matchList[0]?.text ?? '' }));
		},
		open(path, option = {}) {
			if (isNote(path)) void app.workspace.openNote(path, { newTab: option.background === true, background: option.background });
			else app.workspace.openFile(path, { newTab: option.background === true, background: option.background });
		},
		picture: notePicture,
		// with a plugin's page in front (the chat), the note you were last looking at, as VS Code's chat does
		currentPath: () => (app.workspace.note && !app.workspace.note.external ? app.workspace.note.path : app.lastNote && !app.lastNote.external && app.workspace.vault?.has(app.lastNote.path) ? app.lastNote.path : undefined),
	} satisfies VaultFile);
	// ---------------------------------------------------------------- settings for plugins (the AI)

	/** Lists the app keeps as settings but draws elsewhere (the sidebar, the tag menu): the AI writes each whole. */
	const colorListSettingList: SettingDefinition[] = [
		{ id: 'Folder.Color', title: 'Folder colors', type: 'Custom', default: null, explain: 'A list of "Folder/Path: color" (#rrggbb, or a theme color: Accent, Danger, Success, Warning, TextMuted). Its notes take it in the graph and the sidebar; Notebook draws its notebooks in it. The whole list: keep the ones that are there.' },
		{ id: 'Note.Color', title: 'Note colors', type: 'Custom', default: null, explain: 'A list of "Folder/Note.oi: color": a note’s own color, over its folder’s. The whole list: keep the ones that are there.' },
		{ id: 'Tag.Color', title: 'Tag colors', type: 'Custom', default: null, explain: 'A list of "Tag: color": a tag’s color everywhere (text, properties, tables). The whole list: keep the ones that are there.' },
	];
	const listSettingSet = new Set(['Appearance.Snippet', ...colorListSettingList.map((item) => item.id)]);

	/** Every setting that takes a value, as Setting shows it (not the ones that open a page or run a command); and the lists above. */
	function settingDefinitionList(): SettingDefinition[] {
		return [...appSettingList, themeSetting, modeSetting, ...registry.settingList().map((item) => item.setting), ...colorListSettingList].filter((item) => listSettingSet.has(item.id) || (item.type !== 'Custom' && item.type !== 'Action'));
	}

	/** A list as the AI writes it: `[A, B]`, `["A: #fff"]`, or `A, B`. */
	function listOfText(text: string): string[] {
		const trimmed = text.trim();
		if (trimmed.startsWith('[') && trimmed.includes('"')) {
			try {
				const parsed: unknown = JSON.parse(trimmed);
				if (Array.isArray(parsed)) return parsed.map(String).map((item) => item.trim()).filter(Boolean);
			} catch {
				// not JSON: read as below
			}
		}
		return trimmed
			.replace(/^\[|\]$/g, '')
			.split(',')
			.map((item) => item.trim().replace(/^"|"$/g, ''))
			.filter(Boolean);
	}

	registry.registerExtension(settingExtension, {
		list: () =>
			settingDefinitionList().map(
				(item): SettingEntry => ({
					id: item.id,
					title: item.title,
					type: item.type,
					...(item.id === 'Theme.Active' ? { choiceList: themeRegistry.list().map((theme) => theme.name) } : item.choiceList ? { choiceList: item.choiceList } : {}),
					explain: item.explain,
					value: setting.get(item.id),
				}),
			),
		get: (id) => setting.get(id),
		set(id, value) {
			const definition = settingDefinitionList().find((item) => item.id === id);
			if (!definition) return tr`There is no setting “${id}”.`;
			if (value === undefined) {
				setting.set(id, definition.default);
				return undefined;
			}
			const text = String(value).trim();
			// a list drawn elsewhere: the snippets that are on, or "name: color" lines
			if (listSettingSet.has(id)) {
				const list = Array.isArray(value) ? value.map(String) : listOfText(text);
				if (id !== 'Appearance.Snippet') {
					const bad = list.find((item) => {
						const at = item.lastIndexOf(': ');
						return at <= 0 || cssColorOf(item.slice(at + 2).trim()) === undefined;
					});
					if (bad !== undefined) return tr`Each item of ${id} is “name: color” (#rrggbb or a theme color), not “${bad}”.`;
				}
				setting.set(id, list.length ? list : undefined);
				return undefined;
			}
			// the theme goes through the app's own choice (Light, Dark, System choose the mode)
			if (id === 'Theme.Active' || id === 'Theme.Mode') {
				const list = id === 'Theme.Mode' ? ['System', 'Light', 'Dark'] : [...themeRegistry.list().map((theme) => theme.name), 'Light', 'Dark', 'System'];
				if (!list.includes(text)) return tr`${id} is one of: ${list.join(', ')}.`;
				app.chooseTheme(text);
				return undefined;
			}
			switch (definition.type) {
				case 'Toggle': {
					const on = value === true || /^(true|on|yes)$/i.test(text) ? true : value === false || /^(false|off|no)$/i.test(text) ? false : undefined;
					if (on === undefined) return tr`${id} is True or False.`;
					setting.set(id, on);
					return undefined;
				}
				case 'Choice':
					if (!(definition.choiceList ?? []).includes(text)) return tr`${id} is one of: ${(definition.choiceList ?? []).join(', ')}.`;
					setting.set(id, text);
					return undefined;
				case 'Range': {
					const { min = 0, max = 100, unit = '' } = definition.range ?? {};
					const number = Number.parseFloat(text);
					if (!Number.isFinite(number) || number < min || number > max) return tr`${id} is from ${min}${unit} to ${max}${unit}.`;
					setting.set(id, `${number}${unit}`);
					return undefined;
				}
				case 'Number': {
					const number = Number(text);
					if (!Number.isFinite(number)) return tr`${id} is a number.`;
					setting.set(id, number);
					return undefined;
				}
				case 'Color': {
					const hex = text === '' ? '' : normalizeHex(text);
					if (hex === undefined) return tr`${id} is a color as #rrggbb, or empty for the default.`;
					setting.set(id, hex);
					return undefined;
				}
				default:
					setting.set(id, Array.isArray(value) ? value : text);
					return undefined;
			}
		},
	} satisfies SettingAccess);
	return { assetUrl, forgetAsset, pageChanged };
}
