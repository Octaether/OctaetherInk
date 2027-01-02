// Setting, Obsidian-style: sections on the left, details on the right. Every setting explains
// itself. Each module and plugin has its own page with its switch and its own settings.

import type { CustomCssApi } from './custom-css';
import { bindSnippetList, snippetSectionHtml } from './snippet-list';
import type { PropertyValue } from '@octaether/core-format';
import type { CommandRegistry } from '@octaether/core-edit';
import type { Registry, ThemeRegistry } from '@octaether/core-render';
import type { ColorPicker, Definition, SettingDefinition, StatusItemDefinition, ThemeBlockGroup, ThemeDefinition, ThemeLibrary } from '@octaether/core-sdk';
import { colorPickerExtension, t, themeLibraryExtension, tr } from '@octaether/core-sdk';
import { normalizeHex } from './color';
import { languageList, resolveLanguage, savedLanguage } from './language';
import { layoutGrid } from './layout-grid';
import { renderHotkeyEditor } from './hotkey-editor';
import { markIcon } from './icon';
import type { SettingStore } from './setting-store';
import { isStatusItemOn } from './status-bar';
import { holdScroll, scrollBoxTo } from './scroll-hold';
import { supportLinkHtml } from './support';
import { Menu, escapeHtml, openModal, promptDialog } from './ui';

export interface SettingModalOption {
	/** Your CSS snippets and the theme's own CSS (Appearance → CSS snippets). */
	customCss?: CustomCssApi;
	registry: Registry;
	themeRegistry: ThemeRegistry;
	setting: SettingStore;
	appSettingList: readonly SettingDefinition[];
	commandRegistry: CommandRegistry;
	chooseTheme(name: string, option?: { history?: boolean }): void;
	setEnabled(name: string, enabled: boolean): void;
	statusItemList(): StatusItemDefinition[];
	ribbonItemList?(): { id: string; title: string; on: boolean }[];
	headerItemList?(): { id: string; title: string; on: boolean }[];
	onHotkeyChange(): void;
	keyText(key: string): string;
	/** The color a Color setting shows while it is left at its default (the theme's accent…). */
	defaultColor(id: string): string;
	/** Where settings are saved, e.g. "this browser and Chemistry/.oi/Setting.oi". */
	storageText(): string;
	version: string;
	formatName: string;
	/** A short note at the foot of the window, with an action (Undo). */
	toast(message: string, action?: { title: string; run(): void }): void;
	/** Another language now (no restart): the app draws again in it; a step of Ctrl+Z. */
	setLanguage(choice: string): Promise<void>;
	/** Takes back the last setting change (Ctrl+Z here), or makes it again; false when there is none. */
	undoSetting(kind: 'Undo' | 'Redo'): boolean;
}

/** A small picture of the app in a theme: its colors, where its parts sit, its corners. */
export function themeThumbHtml(theme: ThemeDefinition): string {
	const token = theme.token;
	const layout = theme.layout ?? {};
	// a wallpaper drawn in CSS shows behind the picture, the frame seen through over it
	const wall = token['Wallpaper.Gradient'];
	const hasWall = wall !== undefined && wall !== 'none' && /^[a-z0-9#%.,()\s/-]+$/i.test(wall) && !/url\(/i.test(wall);
	const chrome = token['Color.Chrome'] ?? token['Color.Surface1'] ?? '#f4f4f4';
	const page = token['Color.Page'] ?? token['Color.Background'] ?? '#ffffff';
	// a color that follows another (var(--oi-color-chrome)) would read the theme in use here, not this one
	const own = (value: string | undefined, fallback: string): string => (value && !/^var\(/.test(value) ? value : fallback);
	const side = own(token['Color.Sidebar'], chrome);
	const seen = (color: string, glass: string): string => (hasWall ? `color-mix(in srgb, ${color} ${token[glass] ?? '100%'}, transparent)` : color);
	const grid = layoutGrid(layout.Ribbon ?? 'Left', layout.Sidebar ?? 'Left', { ribbon: '9px', sidebar: '34px', main: 'minmax(0, 1fr)' }, { ribbon: 'ribbon', sidebar: 'side', main: 'main' });
	const style = [
		hasWall ? `--tt-wall:${wall}` : '',
		`--tt-chrome:${seen(chrome, 'Glass.Frame')}`,
		`--tt-side:${seen(side, 'Glass.Sidebar')}`,
		`--tt-page:${page}`,
		`--tt-card:${seen(own(token['Color.Card'], token['Color.Surface1'] ?? page), 'Glass.Card')}`,
		`--tt-text:${token['Color.Text'] ?? '#222'}`,
		`--tt-muted:${token['Color.TextMuted'] ?? '#888'}`,
		`--tt-accent:${token['Color.Accent'] ?? '#8a6a1c'}`,
		`--tt-border:${token['Color.Border'] ?? '#ddd'}`,
		`--tt-radius:${Math.min(6, (Number.parseFloat(token['Radius.Window'] ?? '12') || 0) / 2)}px`,
		// its parts placed as the window places them
		`grid-template-columns:${grid.columns}`,
		`grid-template-rows:${grid.rows}`,
		`grid-template-areas:${grid.areas}`,
	]
		.filter(Boolean)
		.join(';');
	const line = '<i class="tt-line"></i><i class="tt-line short"></i><i class="tt-line"></i>';
	return (
		`<span class="theme-thumb" aria-hidden="true" style="${escapeHtml(style)}" data-ribbon="${escapeHtml(layout.Ribbon ?? 'Left')}" data-sidebar="${escapeHtml(layout.Sidebar ?? 'Left')}" data-tab="${escapeHtml(layout.Tab ?? 'Line')}" data-page="${escapeHtml(layout.Page ?? 'Flat')}" data-tree="${escapeHtml(layout.Tree ?? 'Plain')}"${hasWall ? ' data-wall' : ''}>` +
		'<i class="tt-ribbon"></i><i class="tt-side"><i class="tt-item"></i><i class="tt-item"></i><i class="tt-item"></i></i>' +
		`<i class="tt-main"><i class="tt-tabs"><i class="tt-tab on"></i><i class="tt-tab"></i></i><i class="tt-page"><i class="tt-title"></i>${line}<i class="tt-card-row"><i class="tt-card"></i><i class="tt-card"></i></i></i></i>` +
		'</span>'
	);
}

/** A theme's main colors, as dots under its card: what it looks like at a glance. */
function themeSwatchHtml(theme: ThemeDefinition): string {
	const token = theme.token;
	const list = ['Color.Accent', 'Color.Text', 'Color.Page', 'Color.Chrome', 'Color.Surface2', 'Color.Highlight', 'Plot.Color2', 'Plot.Color3'].map((key) => token[key]).filter((value): value is string => Boolean(value) && !/^var\(/.test(value!));
	return `<span class="theme-swatch-row" aria-hidden="true">${[...new Set(list)].map((color) => `<i style="background:${escapeHtml(color)}"></i>`).join('')}</span>`;
}

const deleteMark = '<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

/** The language choice: the app's and the welcome guide's (Match system follows the device), each under its own name. */
function languageSelectHtml(): string {
	return `<select data-language aria-label="Language"><option value="System"${savedLanguage() === 'System' ? ' selected' : ''}>${escapeHtml(t('Match system'))} (${escapeHtml(resolveLanguage('System').title)})</option>${languageList.map((language) => `<option data-oi-literal value="${escapeHtml(language.id)}"${savedLanguage() === language.id ? ' selected' : ''}>${escapeHtml(language.title)}</option>`).join('')}</select>`;
}

/** What the Appearance page keeps while Setting is open: a block type to open the editor on, and where the page was. */
interface ThemeGalleryState {
	/** Deleting: each theme of yours has a red × (and Delete all yours is offered). */
	deleting?: boolean;
	/** The editor opens on this block type's colors (a block's menu → Theme → Colors of every block of this kind). */
	block?: string | undefined;
	/** Where the page was, put back once the editor opened again is there (it comes a moment after the page). */
	scroll?: number | undefined;
	/** Where the editor's top was on screen before the page was drawn again: it is put back there (nothing jumps). */
	anchor?: number | undefined;
}

/**
 * The theme cards, the mode, Import and Export (the Theme plugin's library), and under them the editor on
 * the theme in use: a built-in one shown as it is, made a theme of yours by the first change.
 */
function bindThemeGallery(body: HTMLElement, gallery: HTMLElement, option: SettingModalOption, state: ThemeGalleryState): void {
	const library = option.registry.extension<ThemeLibrary>(themeLibraryExtension);
	const editorHost = body.querySelector<HTMLElement>('.theme-editor-host')!;
	const resolveShown = (name: string): ThemeDefinition | undefined => option.themeRegistry.resolve(name, option.themeRegistry.currentMode());
	const draw = (): void => {
		const current = option.themeRegistry.current().name;
		gallery.innerHTML = option.themeRegistry
			.list()
			.map((theme) => {
				const shown = resolveShown(theme.name) ?? theme;
				const own = library?.isOwn(theme.name) === true;
				// yours: where it is kept, said on the card (a built-in one is the app's)
				const badge = own
					? `<span class="theme-badge" title="${escapeHtml(theme.origin === 'Vault' ? t('A file in the vault’s .oi/Theme folder') : t('In this browser, for every vault opened here'))}">${escapeHtml(theme.origin === 'Vault' ? t('Vault') : t('Browser'))}</span>`
					: '';
				return (
					`<div class="theme-card" data-theme-card="${escapeHtml(theme.name)}" aria-pressed="${theme.name === current}"${own ? ' data-own draggable="true"' : ''}>` +
					`<button type="button" class="theme-card-pick" title="${escapeHtml(theme.explain ? t(theme.explain) : theme.name)}">${themeThumbHtml(shown)}<span class="theme-card-name"><span class="theme-card-title" data-oi-literal>${escapeHtml(theme.name)}</span>${badge}</span>${themeSwatchHtml(shown)}</button>` +
					// over the corner of its picture: its menu, or (deleting) a red ×
					(own && state.deleting
						? `<button type="button" class="theme-card-delete" data-theme-delete title="${escapeHtml(t('Delete'))}" aria-label="${escapeHtml(t('Delete {name}', { name: theme.name }))}">${deleteMark}</button>`
						: own
							? `<button type="button" class="theme-card-more" data-theme-more title="${escapeHtml(t('More'))}" aria-label="${escapeHtml(t('More'))}">⋯</button>`
							: '') +
					'</div>'
				);
			})
			.join('');
		// Delete themes, and while deleting, Delete all yours and Done (only with themes of yours)
		const ownCount = library?.ownList().length ?? 0;
		if (ownCount === 0) state.deleting = false;
		gallery.classList.toggle('deleting', state.deleting === true);
		const holder = body.querySelector<HTMLElement>('.theme-delete-action');
		if (holder)
			holder.innerHTML = !ownCount
				? ''
				: state.deleting
					? `<button type="button" class="setting-button danger" data-theme-action="DeleteAll">${escapeHtml(t('Delete all yours ({count})', { count: ownCount }))}</button><button type="button" class="setting-button" data-theme-action="DeleteDone">${escapeHtml(t('Done'))}</button>`
					: `<button type="button" class="setting-button" data-theme-action="DeleteMode">${escapeHtml(t('Delete themes'))}</button>`;
		for (const button of body.querySelectorAll<HTMLElement>('[data-theme-mode]')) button.setAttribute('aria-checked', String(button.dataset.themeMode === String(option.setting.get('Theme.Mode') ?? 'System')));
	};
	/** Every kind of block with colors of its own: its tokens, what each is called, and its picture. */
	const blockGroupList = (): ThemeBlockGroup[] =>
		[...option.registry.tokenBlockList()].sort((a, b) => a.name.localeCompare(b.name)).map((blockType) => ({
			module: blockType.name,
			...(blockType.tokenSample ? { sample: blockType.tokenSample() } : {}),
			tokenList: Object.entries(blockType.token ?? {}).map(([token, entry]) => ({ token, Light: entry.Light, Dark: entry.Dark, ...(entry.title ? { title: entry.title } : {}) })),
		}));
	const openEditor = (name: string, block?: string, scroll = false): void => {
		if (!library) return;
		void library
			.edit(editorHost, name, draw, {
				blockGroupList: blockGroupList(),
				...(block ? { part: 'Block', block } : {}),
				thumb: (theme: string) => themeThumbHtml(resolveShown(theme) ?? option.themeRegistry.current()),
				// the status bar's items, each as Setting has it (the theme turns them on or off)
				statusItemList: option.statusItemList().map((item) => ({ id: item.id, title: t(item.title), on: isStatusItemOn(option.setting, item.id) })),
				// the ribbon's buttons and the view header's, for the theme to order and leave out
				ribbonItemList: option.ribbonItemList?.().map((item) => ({ ...item, title: t(item.title) })),
				headerItemList: option.headerItemList?.().map((item) => ({ ...item, title: t(item.title) })),
				// the language is the app's, whatever the theme: a row of its own at the top of Type
				slot: {
					Type: (host) => {
						host.innerHTML = `<div class="theme-editor-line"><span>${escapeHtml(t('Language'))}</span>${languageSelectHtml()}</div><p class="theme-editor-explain" style="margin: 8px 0 6px">${escapeHtml(t('The app’s and the welcome guide’s, whatever the theme; Match system follows your device. What a note is written in (Math:, Code:, True) stays the same in every language.'))}</p>`;
						host.querySelector<HTMLSelectElement>('[data-language]')?.addEventListener('change', (event) => void option.setLanguage((event.target as HTMLSelectElement).value));
					},
				},
			})
			.then(() => {
				if (scroll) editorHost.scrollIntoView({ block: 'start', behavior: 'smooth' });
				// drawn again (an undo, another theme): the editor where it was on screen, so nothing jumps
				else if (state.anchor !== undefined) scrollBoxTo(body, body.scrollTop + editorHost.getBoundingClientRect().top - state.anchor);
				else if (state.scroll !== undefined) scrollBoxTo(body, state.scroll);
				state.scroll = undefined;
				state.anchor = undefined;
			});
	};
	/** The editor on the theme in use (after another was picked, made, or taken away). */
	const editCurrent = (): void => openEditor(option.themeRegistry.current().name);
	const exportTheme = (name: string): void => {
		const theme = option.themeRegistry.get(name);
		if (!theme || !library) return;
		const url = URL.createObjectURL(new Blob([library.format(theme)], { type: 'text/plain' }));
		const link = Object.assign(document.createElement('a'), { href: url, download: `${theme.name}.oi` });
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	};
	/** A copy of a theme, built on it (yours to change). */
	const copyOf = async (name: string): Promise<string | undefined> => {
		if (!library) return undefined;
		const base = option.themeRegistry.get(name);
		const own = library.isOwn(name);
		const stem = own ? name.replace(/\d+$/, '') : `My${name}`;
		let copy = stem;
		for (let index = 2; option.themeRegistry.get(copy); index++) copy = `${stem}${index}`;
		const both = !base || base.color !== undefined;
		// your own theme is copied whole; a built-in one is the base of an empty copy
		const theme: ThemeDefinition = own && base ? { ...structuredClone(base), name: copy, origin: undefined } : { name: copy, mode: base?.mode ?? 'Light', base: name, token: {}, ...(both ? { color: { Light: {}, Dark: {} } } : {}) };
		await library.save(theme, 'Device');
		return copy;
	};
	/**
	 * Themes of yours deleted at once, no asking: Undo in its note (or Ctrl+Z) brings them all back, the one
	 * in use in use again. The theme in use deleted: Classic.
	 */
	const deleteTheme = (nameList: readonly string[]): void => {
		if (!library || nameList.length === 0) return;
		const goneList = nameList.flatMap((name) => {
			const theme = option.themeRegistry.get(name);
			return theme ? [{ theme, where: library.whereOf(name) ?? 'Device' }] : [];
		});
		const active = option.themeRegistry.current().name;
		const activeGone = nameList.includes(active);
		const bringBack = (): void =>
			void Promise.all(goneList.map(({ theme, where }) => library.save({ ...theme, origin: undefined }, where))).then(() => {
				if (activeGone) option.chooseTheme(active, { history: false });
				document.dispatchEvent(new Event('oi-setting-redraw'));
			});
		const remove = (): Promise<void> =>
			Promise.all(nameList.map((name) => library.remove(name))).then(() => {
				const lost = activeGone || !option.themeRegistry.get(String(option.setting.get('Theme.Active')));
				if (lost) option.chooseTheme('Classic', { history: false });
				draw();
				// the editor follows the theme in use
				if (lost) editCurrent();
			});
		void remove().then(() => {
			if (goneList.length === 0) return;
			option.setting.recordStep(`Theme:${nameList.join(',')}:delete`, bringBack, () => void remove());
			option.toast(nameList.length === 1 ? t('“{name}” is deleted.', { name: nameList[0]! }) : t('{count} themes are deleted.', { count: nameList.length }), { title: t('Undo'), run: bringBack });
		});
	};
	const move = (name: string, step: number): void => {
		if (!library) return;
		const list = library.ownList();
		const from = list.indexOf(name);
		const to = Math.max(0, Math.min(list.length - 1, from + step));
		if (from < 0 || to === from) return;
		list.splice(to, 0, ...list.splice(from, 1));
		library.order(list);
		draw();
	};
	gallery.addEventListener('click', (event) => {
		const target = event.target as Element;
		const card = target.closest<HTMLElement>('[data-theme-card]');
		if (!card) return;
		const name = card.dataset.themeCard!;
		if (target.closest('[data-theme-delete]')) {
			deleteTheme([name]);
			return;
		}
		if (target.closest('[data-theme-more]') && library) {
			const rect = target.closest('[data-theme-more]')!.getBoundingClientRect();
			new Menu(
				[
					{ title: 'Duplicate', run: () => void copyOf(name).then((copy) => copy && (option.chooseTheme(copy), draw(), openEditor(copy))) },
					{ title: 'Export', run: () => exportTheme(name) },
					{ title: 'Move earlier', separatorBefore: true, run: () => move(name, -1) },
					{ title: 'Move later', run: () => move(name, 1) },
					// at once, no asking: Undo in its note (or Ctrl+Z) brings it back
					{ title: 'Delete', danger: true, separatorBefore: true, run: () => deleteTheme([name]) },
				],
				{ x: rect.left, y: rect.bottom + 4 },
			);
			return;
		}
		option.chooseTheme(name);
		draw();
		openEditor(name);
	});
	// your themes are dragged into the order you want (among your own)
	let dragged: string | undefined;
	gallery.addEventListener('dragstart', (event) => {
		const card = (event.target as Element).closest<HTMLElement>('[data-own]');
		dragged = card?.dataset.themeCard;
		if (!dragged || !event.dataTransfer) return;
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', dragged);
		card!.classList.add('dragging');
	});
	gallery.addEventListener('dragover', (event) => {
		const card = (event.target as Element).closest<HTMLElement>('[data-own]');
		if (!dragged || !card || card.dataset.themeCard === dragged) return;
		event.preventDefault();
		for (const item of gallery.querySelectorAll('.drop-before, .drop-after')) item.classList.remove('drop-before', 'drop-after');
		const rect = card.getBoundingClientRect();
		card.classList.add(event.clientX < rect.left + rect.width / 2 ? 'drop-before' : 'drop-after');
	});
	gallery.addEventListener('drop', (event) => {
		const card = (event.target as Element).closest<HTMLElement>('[data-own]');
		if (!dragged || !card || !library) return;
		event.preventDefault();
		const list = library.ownList().filter((name) => name !== dragged);
		const rect = card.getBoundingClientRect();
		const at = list.indexOf(card.dataset.themeCard!) + (event.clientX < rect.left + rect.width / 2 ? 0 : 1);
		list.splice(at, 0, dragged);
		library.order(list);
		dragged = undefined;
		draw();
	});
	gallery.addEventListener('dragend', () => {
		dragged = undefined;
		draw();
	});
	for (const button of body.querySelectorAll<HTMLElement>('[data-theme-mode]')) {
		button.addEventListener('click', () => {
			option.chooseTheme(button.dataset.themeMode!);
			draw();
			// the editor shows the mode chosen (its Light and Dark are this setting)
			editCurrent();
		});
	}
	body.querySelector('.theme-action')?.addEventListener('click', (event) => {
		const action = (event.target as Element).closest<HTMLElement>('[data-theme-action]')?.dataset.themeAction;
		if (!action || !library) return;
		const current = option.themeRegistry.current().name;
		if (action === 'Export') exportTheme(current);
		else if (action === 'DeleteMode' || action === 'DeleteDone') {
			state.deleting = action === 'DeleteMode';
			draw();
		} else if (action === 'DeleteAll') deleteTheme(library.ownList());
		else if (action === 'Import') {
			const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.oi,text/plain' });
			input.addEventListener('change', () => {
				const file = input.files?.[0];
				if (!file) return;
				void file.text().then(async (text) => {
					const { theme, problemList } = library.parse(text);
					if (!theme) {
						editorHost.innerHTML = `<p class="theme-import-problem">${escapeHtml(t('That file isn’t a theme:'))} ${escapeHtml(problemList.join('; '))}</p>`;
						return;
					}
					// a name already taken by a theme you can't change gets a number
					let name = theme.name;
					for (let index = 2; option.themeRegistry.get(name) && !library.isOwn(name); index++) name = `${theme.name}${index}`;
					// one of yours of that name is replaced: Ctrl+Z puts it back
					const replaced = library.isOwn(name) ? option.themeRegistry.get(name) : undefined;
					const replacedWhere = library.whereOf(name) ?? 'Device';
					const active = option.themeRegistry.current().name;
					const imported: ThemeDefinition = { ...theme, name };
					await library.save(imported, 'Device');
					option.chooseTheme(name, { history: false });
					draw();
					openEditor(name);
					// a theme with CSS of its own: said so, with what the filter took out (safe mode turns it off)
					if (theme.css?.trim()) {
						const { safeCss } = await import('./css-filter');
						const removed = safeCss(theme.css).removedList;
						option.toast(
							removed.length
								? tr`“${name}” brings CSS of its own. What in it loads from the web was taken out (${removed.length}). If anything looks wrong, Ctrl+Shift+Alt+S turns its CSS off.`
								: tr`“${name}” brings CSS of its own. If anything looks wrong, Ctrl+Shift+Alt+S turns its CSS off.`,
						);
					}
					option.setting.recordStep(
						`Theme:${name}:import`,
						() =>
							void (replaced ? library.save({ ...replaced, origin: undefined }, replacedWhere) : library.remove(name)).then(() => {
								option.chooseTheme(active, { history: false });
								document.dispatchEvent(new Event('oi-setting-redraw'));
							}),
						() =>
							void library.save(imported, 'Device').then(() => {
								option.chooseTheme(name, { history: false });
								document.dispatchEvent(new Event('oi-setting-redraw'));
							}),
					);
				});
			});
			input.click();
		}
	});
	draw();
	// the editor on the theme in use, as it was when drawn again (an undo, another language); from a block's
	// menu, on that kind of block, brought into view
	openEditor(option.themeRegistry.current().name, state.block, state.block !== undefined);
	state.block = undefined;
}

export type SettingSection = 'Editor' | 'File' | 'Appearance' | 'Hotkey' | 'Module' | 'Plugin' | 'About';

/** Looks chosen over every theme: Appearance shows them only with the Theme plugin off (on, a theme has its own). */
export const quickColorSet: ReadonlySet<string> = new Set(['Appearance.AccentColor', 'Appearance.BackgroundColor', 'Appearance.HoverHighlight', 'Appearance.HoverColor', 'Appearance.FontSize']);

const sectionList: readonly SettingSection[] = ['Editor', 'File', 'Appearance', 'Hotkey', 'Module', 'Plugin', 'About'];

function control(definition: SettingDefinition, value: PropertyValue | undefined, defaultColor: string): string {
	const label = escapeHtml(definition.title);
	if (definition.type === 'Toggle') return `<label class="switch"><input type="checkbox" data-setting="${definition.id}"${value === true ? ' checked' : ''} aria-label="${label}"><span></span></label>`;
	if (definition.type === 'Choice') {
		return `<select data-setting="${definition.id}" aria-label="${label}">${(definition.choiceList ?? []).map((choice) => `<option${choice === value ? ' selected' : ''}>${escapeHtml(choice)}</option>`).join('')}</select>`;
	}
	// a button that runs a command (the AI plugin's Connect): what it opens takes the place of this window
	if (definition.type === 'Range' && definition.range) {
		const { min, max, step = 1, unit = '' } = definition.range;
		const now = Number.parseFloat(String(value ?? definition.default)) || min;
		return `<div class="setting-range"><input type="range" data-setting="${definition.id}" min="${min}" max="${max}" step="${step}" value="${now}" aria-label="${label}"><output>${now}${escapeHtml(unit)}</output></div>`;
	}
		if (definition.type === 'Action') return `<button type="button" class="setting-button" data-run="${escapeHtml(definition.command ?? '')}">${escapeHtml(definition.action ?? definition.title)}</button>`;
	if (definition.type === 'Color') {
		const hex = typeof value === 'string' ? (normalizeHex(value) ?? '') : '';
		return (
			`<span class="color-control"><input type="color" data-color-pick="${definition.id}" value="${escapeHtml(hex || defaultColor)}" aria-label="${escapeHtml(t('Pick {name}', { name: t(definition.title) }))}">` +
			`<input class="color-hex" data-setting="${definition.id}" value="${escapeHtml(hex)}" placeholder="Default" maxlength="7" spellcheck="false" aria-label="${escapeHtml(t('{name} (hex)', { name: t(definition.title) }))}">` +
			`<button type="button" class="setting-button" data-color-reset="${definition.id}" title="Back to the default"${hex ? '' : ' disabled'} aria-label="Back to the default">↺</button></span>`
		);
	}
	return `<input data-setting="${definition.id}" type="${definition.type === 'Number' ? 'number' : 'text'}" value="${escapeHtml(value === undefined || value === null ? '' : String(value))}" aria-label="${label}">`;
}

function settingRow(definition: SettingDefinition, value: PropertyValue | undefined, defaultColor: string): string {
	// a control of the plugin's own: across the whole row, under its name
	if (definition.type === 'Custom') return `<div class="setting-row setting-row-custom"><div class="setting-text"><div class="setting-name">${escapeHtml(definition.title)}</div><div class="setting-explain">${escapeHtml(definition.explain)}</div></div><div class="setting-custom" data-custom="${escapeHtml(definition.id)}"></div></div>`;
	return `<div class="setting-row"><div class="setting-text"><div class="setting-name">${escapeHtml(definition.title)}</div><div class="setting-explain">${escapeHtml(definition.explain)}</div></div><div class="setting-control">${control(definition, value, defaultColor)}</div></div>`;
}



/** `themeBlock`: Appearance opens with the theme editor on that block type's colors (a block's menu → Theme color). */
export function openSettingModal(option: SettingModalOption, start: SettingSection | `Module:${string}` = 'Editor', themeBlock?: string): void {
	let unmountPage: (() => void) | undefined;
	const themeState: ThemeGalleryState = { block: themeBlock };
	openModal('setting-modal', (modal, close) => {
		modal.innerHTML = `<nav class="setting-nav" aria-label="Setting">${sectionList.map((name) => `<button type="button" data-section="${name}">${name}</button>`).join('')}</nav><section class="setting-body"></section><button type="button" class="modal-close" aria-label="Close">${markIcon.CrossLarge}</button>`;
		const body = modal.querySelector<HTMLElement>('.setting-body')!;
		// a shorter part of the theme editor (or a page drawn again) leaves the page where it was
		const hold = holdScroll(body);
		modal.querySelector('.modal-close')!.addEventListener('click', close);
		let shown: SettingSection | `Module:${string}` = start;
		let unmountList: (() => void)[] = [];
		const unmount = (): void => {
			for (const stop of unmountList) stop();
			unmountList = [];
		};
		const row = (definition: SettingDefinition): string => settingRow(definition, option.setting.get(definition.id), option.defaultColor(definition.id));

		const bindSetting = (): void => {
			for (const field of body.querySelectorAll<HTMLSelectElement | HTMLInputElement>('[data-setting]')) {
				// a slider: changed as it moves, its value shown beside it (one step of Ctrl+Z while it is dragged)
				if (field instanceof HTMLInputElement && field.type === 'range') {
					field.addEventListener('input', () => {
						const unit = option.setting.definition(field.dataset.setting!)?.range?.unit ?? '';
						const output = field.nextElementSibling;
						if (output) output.textContent = `${field.value}${unit}`;
						option.setting.set(field.dataset.setting!, `${field.value}${unit}`);
					});
					continue;
				}
				field.addEventListener('change', () => {
					const id = field.dataset.setting!;
					const definition = option.setting.definition(id);
					let value: PropertyValue | undefined;
					if (field instanceof HTMLInputElement && field.type === 'checkbox') value = field.checked;
					else if (definition?.type === 'Number') value = Number(field.value);
					else if (definition?.type === 'Color') {
						// a hex code, or empty for the default; anything else goes back to what it was
						const hex = field.value.trim() === '' ? '' : normalizeHex(field.value);
						if (hex === undefined) {
							const saved = option.setting.get(id);
							field.value = typeof saved === 'string' ? saved : '';
							return;
						}
						value = hex === '' ? undefined : hex;
					} else value = field.value;
					option.setting.set(id, value);
					// a color shows its reset; an alias change may clash with another module's; a feature's switch changes what it needs
					if (definition?.type === 'Color' || /\.Alias(?:Marker)?$/.test(id) || option.registry.featureList().some((item) => item.feature.id === id)) show(shown);
				});
			}
			for (const button of body.querySelectorAll<HTMLButtonElement>('[data-run]')) {
				button.addEventListener('click', () => {
					close();
					option.commandRegistry.run(button.dataset.run!);
				});
			}
			for (const picker of body.querySelectorAll<HTMLInputElement>('[data-color-pick]')) {
				const id = picker.dataset.colorPick!;
				const hexField = body.querySelector<HTMLInputElement>(`.color-hex[data-setting="${id}"]`);
				// the color follows the picker live; the page settles when the picker closes
				picker.addEventListener('input', () => {
					if (hexField) hexField.value = picker.value;
					option.setting.set(id, picker.value);
				});
				picker.addEventListener('change', () => show(shown));
				// the Palette's panel instead of the browser's own, where it is on
				picker.addEventListener('click', (event) => {
					const panel = option.registry.extension<ColorPicker>(colorPickerExtension);
					if (!panel) return;
					event.preventDefault();
					const rect = picker.getBoundingClientRect();
					panel.open({ x: rect.left, y: rect.bottom + 6, title: t(option.setting.definition(id)?.title ?? id), current: picker.value, none: false, plain: true, onPick: (color) => color && (option.setting.set(id, color), show(shown)) });
				});
			}
			for (const button of body.querySelectorAll<HTMLButtonElement>('[data-color-reset]')) {
				button.addEventListener('click', () => {
					option.setting.set(button.dataset.colorReset!, undefined);
					show(shown);
				});
			}
		};

		/** A module's own settings, with the alias settings of its block types (not its features'). */
		const ownSettingList = (definition: Definition): SettingDefinition[] =>
			option.registry
				.settingList()
				.filter((item) => item.owner === definition.name && item.feature === undefined)
				.map((item) => item.setting);

		/** Each feature: its switch, what it needs that is off, and its own settings under it. */
		const featureSection = (definition: Definition): string => {
			const featureList = definition.featureList ?? [];
			if (featureList.length === 0) return '';
			return (
				'<h3>Feature</h3><p class="setting-explain">Parts of this module that switch on and off by themselves, each with what it needs.</p>' +
				featureList
					.map((feature) => {
						const missing = option.registry.missingFor(feature.id).filter((name) => name !== definition.name);
						const need = (feature.use ?? []).map((name) => {
							const title = option.registry.get(name)?.title ?? name;
							return `<button type="button" class="setting-link" data-open="${escapeHtml(name)}">${escapeHtml(title)}</button>${missing.includes(name) ? ' (off)' : ''}`;
						});
						const own = option.registry.settingList().filter((item) => item.feature === feature.id && item.setting.id !== feature.id);
						return (
							`<div class="setting-feature${missing.length > 0 ? ' setting-feature-blocked' : ''}">` +
							row({ id: feature.id, title: feature.title, type: 'Toggle', default: feature.default, explain: feature.explain }) +
							(need.length > 0 ? `<p class="setting-need">Needs ${need.join(', ')}${missing.length > 0 ? ': it stays off until that is on.' : '.'}</p>` : '') +
							own.map((item) => row(item.setting)).join('') +
							'</div>'
						);
					})
					.join('')
			);
		};

		/** The features of other modules that need this one. */
		const usedBySection = (definition: Definition): string => {
			const userList = option.registry.featureList().filter((item) => item.owner !== definition.name && (item.feature.use ?? []).includes(definition.name));
			if (userList.length === 0) return '';
			return `<p class="setting-need">Used by ${userList
				.map((item) => `<button type="button" class="setting-link" data-open="${escapeHtml(item.owner)}">${escapeHtml(option.registry.get(item.owner)?.title ?? item.owner)}</button>: ${escapeHtml(item.feature.title)}`)
				.join(', ')}. Off: those features switch off too.</p>`;
		};

		const definitionPage = (definition: Definition): string => {
			const enabled = option.registry.isEnabled(definition.name);
			const core = option.registry.isCore(definition);
			const settingList = ownSettingList(definition);
			const back = definition.kind === 'Module' ? 'Module' : 'Plugin';
			const problemList = option.registry.aliasState().problemList.filter((problem) => problem.name === definition.name);
			return (
				`<button type="button" class="setting-back" data-back="${back}">‹ ${escapeHtml(t(back))}</button>` +
				`<h2>${escapeHtml(definition.title)}</h2><p class="setting-explain">${escapeHtml(definition.explain)}</p>` +
				problemList.map((problem) => `<p class="setting-problem" role="alert">${escapeHtml(problem.message)}</p>`).join('') +
				`<div class="setting-row"><div class="setting-text"><div class="setting-name">On${core ? '<span class="setting-badge">always on</span>' : ''}</div><div class="setting-explain">${definition.kind === 'Module' ? 'Off: its blocks show their text in an outlined box, and nothing is lost.' : 'Off: the function goes away; its files stay.'}</div></div><div class="setting-control"><label class="switch"><input type="checkbox" data-name="${definition.name}"${enabled ? ' checked' : ''}${core ? ' disabled' : ''} aria-label="${escapeHtml(t('{name} on', { name: t(definition.title) }))}"><span></span></label></div></div>` +
				usedBySection(definition) +
				// its controls live on another page (the theme editor, in Appearance): a way there
				(definition.settingHome && enabled
					? `<div class="setting-row"><div class="setting-text"><div class="setting-name">${escapeHtml(t('Its controls'))}</div><div class="setting-explain">${escapeHtml(t('In Setting → {page}, with the rest of how the app looks.', { page: t(definition.settingHome) }))}</div></div><div class="setting-control"><button type="button" class="setting-button" data-back="${definition.settingHome}">${escapeHtml(t('Open {page}', { page: t(definition.settingHome) }))} ›</button></div></div>`
					: '') +
				(settingList.length ? settingList.map(row).join('') : (definition.featureList ?? []).length > 0 || definition.settingHome ? '' : '<p class="setting-explain">No setting of its own.</p>') +
				featureSection(definition) +
				`<p class="setting-meta">${escapeHtml(definition.publisher)}.${escapeHtml(definition.name)} · ${escapeHtml(t('version {version}', { version: definition.version }))}</p>`
			);
		};

		const show = (name: SettingSection | `Module:${string}`): void => {
			const previous = shown;
			// where the page goes: where it was when drawn again (an undo, another language), else the top
			const target = name === previous ? body.scrollTop : 0;
			themeState.scroll = target;
			shown = name;
			const section = name.startsWith('Module:') ? (option.registry.get(name.slice(7))?.kind === 'Plugin' ? 'Plugin' : 'Module') : (name as SettingSection);
			for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-section]')) button.classList.toggle('active', button.dataset.section === section);
			modal.querySelector('.setting-nav .active')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
			let html = '';
			if (name.startsWith('Module:')) {
				const definition = option.registry.get(name.slice(7));
				if (definition) html = definitionPage(definition);
			} else if (name === 'Editor' || name === 'File') {
				html = `<h2>${name}</h2>${option.appSettingList
					.filter((item) => item.id.startsWith(`${name}.`))
					.map(row)
					.join('')}<p class="setting-meta">Saved in ${escapeHtml(option.storageText())}.</p>`;
			} else if (name === 'Appearance') {
				const modeSaved = String(option.setting.get('Theme.Mode') ?? 'System');
				const library = option.registry.extension<ThemeLibrary>(themeLibraryExtension);
				html =
					'<h2>Appearance</h2>' +
					// every theme as a small picture of the app in it; the mode beside; your own themes made and shared here
					`<div class="setting-row theme-row"><div class="setting-text"><div class="setting-name">${escapeHtml(t('Theme'))}</div><div class="setting-explain">${escapeHtml(t('How the app and every note look: where the ribbon, sidebar, and tabs sit, the shapes, fonts, and colors. A note can have its own (note ⋯ → Page theme).'))}</div></div>` +
					`<div class="setting-control"><span class="theme-mode" role="radiogroup" aria-label="${escapeHtml(t('Light or dark'))}">${['System', 'Light', 'Dark'].map((mode) => `<button type="button" role="radio" data-theme-mode="${mode}" aria-checked="${mode === modeSaved}">${escapeHtml(t(mode === 'System' ? 'Match system' : mode))}</button>`).join('')}</span>` +
					// the language too, where it is found first: each under its own name, whatever the app is in now
					`<label class="theme-language" title="${escapeHtml(t('The app’s and the welcome guide’s, whatever the theme; Match system follows your device. What a note is written in (Math:, Code:, True) stays the same in every language.'))}"><span>${escapeHtml(t('Language'))}</span>${languageSelectHtml()}</label></div></div>` +
					'<div class="theme-gallery"></div>' +
					`<div class="theme-action">${library ? `<button type="button" class="setting-button" data-theme-action="Import">${escapeHtml(t('Import'))}</button><button type="button" class="setting-button" data-theme-action="Export">${escapeHtml(t('Export'))}</button><span class="theme-delete-action"></span>` : `<span class="setting-explain">${escapeHtml(t('Turn on the Theme plugin for more themes and your own.'))}</span>`}</div>` +
					'<div class="theme-editor-host"></div>' +
					option.appSettingList
						.filter((item) => item.id.startsWith('Appearance.') && item.id !== 'Appearance.Snippet' && !(library && quickColorSet.has(item.id)))
						.map(row)
						.join('') +
					// the status bar's items (in the editor's Layout part, for each theme, when there is one)
					(library
						? ''
						: '<h3>Status bar</h3><p class="setting-explain">What the bar at the bottom right shows. Modules and plugins can add their own items.</p>' +
							option
								.statusItemList()
								.map((item) => `<div class="setting-row"><div class="setting-text"><div class="setting-name">${escapeHtml(item.title)}</div><div class="setting-explain">${escapeHtml(item.id)}</div></div><div class="setting-control"><label class="switch"><input type="checkbox" data-status="${escapeHtml(item.id)}"${isStatusItemOn(option.setting, item.id) ? ' checked' : ''} aria-label="${escapeHtml(item.title)}"><span></span></label></div></div>`)
								.join('')) +
					// your own CSS over every theme
					(option.customCss ? snippetSectionHtml(option.customCss) : '');
			} else if (name === 'Hotkey') {
				html = '<h2>Hotkey</h2><div class="hotkey-editor"></div>';
			} else if (name === 'Module' || name === 'Plugin') {
				html =
					`<h2>${name}</h2><p class="setting-explain">${name === 'Module' ? 'A module adds a kind of block. Switched off, its blocks keep their text in an outlined box and nothing is lost.' : 'A plugin adds a system function. Switched off, it goes away; its files stay.'} Open one for its settings.</p>` +
					option.registry
						.definitionList()
						.filter((definition) => definition.kind === name)
						.map((definition) => {
							const core = option.registry.isCore(definition);
							const count = ownSettingList(definition).length;
							return `<div class="setting-row"><button type="button" class="setting-text setting-open" data-open="${definition.name}"><div class="setting-name">${escapeHtml(definition.title)}${core ? '<span class="setting-badge">always on</span>' : ''}</div><div class="setting-explain">${escapeHtml(definition.explain)}</div>${count ? `<div class="setting-more">${escapeHtml(t('Setting ({count})', { count }))} ›</div>` : ''}</button><div class="setting-control"><label class="switch"><input type="checkbox" data-name="${definition.name}"${option.registry.isEnabled(definition.name) ? ' checked' : ''}${core ? ' disabled' : ''} aria-label="${escapeHtml(definition.title)}"><span></span></label></div></div>`;
						})
						.join('');
			} else if (name === 'About') {
				html =
					'<h2>About</h2>' +
					`<p><b>Octaether Ink</b> (OI) ${escapeHtml(option.version)} · <a href="https://octaether.com" target="_blank" rel="noopener noreferrer">octaether.com</a> · MIT license</p>` +
					`<p class="setting-explain">Notes are plain <code>.oi</code> text files (format “${escapeHtml(option.formatName)}”). Everything is a block; every block type comes from a module, every system function from a plugin. Settings and hotkeys are saved in ${escapeHtml(option.storageText())}.</p>` +
					`<p><a href="https://github.com/Octaether/OctaetherInk" target="_blank" rel="noopener noreferrer">GitHub repository</a> — browse the source code or report an issue.</p>` +
					`<h3>${escapeHtml(t('Your setup'))}</h3><p class="setting-explain">${escapeHtml(t('Everything you set, in one file: settings (the modules’ and plugins’ too), hotkeys and macros, the language, your themes, CSS snippets, palettes. Import it on another device and it is set up the same. The AI key stays here.'))}</p>` +
					`<p><button type="button" class="setting-button" data-run="Setup.Export">${escapeHtml(t('Export setup'))}</button> <button type="button" class="setting-button" data-run="Setup.Import">${escapeHtml(t('Import setup'))}</button></p>` +
					`<h3>Support</h3><p class="setting-explain">${escapeHtml(t('Octaether Ink is free, open source, and has no ads or account. If it helps you, you can support its work on {link}.')).replace('{link}', supportLinkHtml())}</p>`;
			}
			// the same page drawn again (an undo, a change from elsewhere): the editor as it was stays on screen
			// until the new one is drawn, a moment later, so nothing blinks and the page keeps its length
			const oldHost = name === previous ? body.querySelector<HTMLElement>('.theme-editor-host') : null;
			themeState.anchor = oldHost?.firstChild ? oldHost.getBoundingClientRect().top : undefined;
			const keptNodeList = oldHost ? [...oldHost.childNodes] : [];
			unmount();
			body.innerHTML = html;
			if (keptNodeList.length) body.querySelector<HTMLElement>('.theme-editor-host')?.append(...keptNodeList);
			for (const element of body.querySelectorAll<HTMLElement>('[data-custom]')) {
				const stop = option.setting.definition(element.dataset.custom!)?.mount?.(element);
				if (stop) unmountList.push(stop);
			}
			bindSetting();
			if (option.customCss && name === 'Appearance') unmountList.push(bindSnippetList(body, option.customCss, option.setting, (message, value) => promptDialog(message, value, t('Make'))));
			// another language now: the page drawn again in it, where it was (oi-setting-redraw)
			body.querySelector<HTMLSelectElement>('.theme-language [data-language]')?.addEventListener('change', (event) => void option.setLanguage((event.target as HTMLSelectElement).value));
			const gallery = body.querySelector<HTMLElement>('.theme-gallery');
			if (gallery) bindThemeGallery(body, gallery, option, themeState);
			for (const input of body.querySelectorAll<HTMLInputElement>('input[data-name]')) {
				input.addEventListener('change', () => {
					option.setEnabled(input.dataset.name!, input.checked);
					show(name);
				});
			}
			for (const input of body.querySelectorAll<HTMLInputElement>('input[data-status]')) input.addEventListener('change', () => option.setting.set(`Status.${input.dataset.status}`, input.checked));
			for (const button of body.querySelectorAll<HTMLButtonElement>('[data-open]')) button.addEventListener('click', () => show(`Module:${button.dataset.open}`));
			body.querySelector<HTMLButtonElement>('[data-back]')?.addEventListener('click', (event) => show((event.currentTarget as HTMLElement).dataset.back as SettingSection));
			const hotkey = body.querySelector<HTMLElement>('.hotkey-editor');
			if (hotkey) {
				renderHotkeyEditor(hotkey, {
					setting: option.setting,
					commandRegistry: option.commandRegistry,
					onChange: option.onHotkeyChange,
					themeList: () => option.themeRegistry.list().map((theme) => theme.name),
					settingList: () => [...option.appSettingList, ...option.registry.settingList().map((item) => item.setting)],
					keyText: option.keyText,
				});
			}
			// a page redrawn after a change keeps its place: the space it needs is kept until the theme editor,
			// a moment later, fills it
			hold.jump(target);
		};
		for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-section]')) button.addEventListener('click', () => show(button.dataset.section as SettingSection));
		// Ctrl+Z while Setting is open takes back the last setting change (a field keeps its own; the theme
		// editor its own). On the document: a card or a switch redrawn under the pointer leaves the focus on the page
		const onKey = (event: KeyboardEvent): void => {
			if (!modal.isConnected) {
				document.removeEventListener('keydown', onKey);
				return;
			}
			const key = event.key.toLowerCase();
			if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y') || event.defaultPrevented) return;
			const target = event.target as Element;
			if (target.closest('input[type="text"], input:not([type]), textarea, [contenteditable="true"]')) return;
			event.preventDefault();
			if (option.undoSetting(key === 'y' || event.shiftKey ? 'Redo' : 'Undo')) redraw();
		};
		document.addEventListener('keydown', onKey);
		// a change made from outside the page (the theme's hotkey, an undo): the page drawn again, once however
		// many ask in the same moment (an undo and the editor it changed), so the editor is held where it was
		let redrawing = false;
		const redraw = (): void => {
			if (redrawing) return;
			redrawing = true;
			queueMicrotask(() => {
				redrawing = false;
				if (modal.isConnected) show(shown);
			});
		};
		document.addEventListener('oi-setting-redraw', redraw);
		unmountPage = () => {
			document.removeEventListener('oi-setting-redraw', redraw);
			hold.stop();
			unmount();
		};
		show(start);
	}, () => unmountPage?.());
}
