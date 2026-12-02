// What you do to blocks: insert, turn into, format, the block menu, the page layout and theme.

import { type BlockNode, formatPairLineList, serializeNode } from '@octaether/core-format';
import {
	type FormatKind,
	addColumn,
	colorRange,
	duplicateBlock,
	indentBlock,
	insertTemplate,
	moveBlock,
	outdentBlock,
	toggleFormat,
	turnInto,
} from '@octaether/core-edit';
import { type TemplateEntry, readLayout } from '@octaether/core-render';
import { t, type ThemeLibrary, themeLibraryExtension } from '@octaether/core-sdk';
import { openPropertyForm } from '@octaether/module-property';
import { icon } from './icon';
import { headerKeyList, propertyBlockOf, systemKeySet } from './note-head';
import { Menu, type MenuItem, toast } from './ui';
import type { AppContext } from './app-context';

/** A note's page layout: blocks one under another, cards in columns, or a free board. */
export type PageLayout = 'Flow' | 'Masonry' | 'Board';

/** What this file gives the rest of the app (app-context.ts). */
export interface BlockActionApi {
	/** Adds the note's Property block at the top (or opens its "add property" form). */
	addProperty(): void;
	applyFormat(kind: FormatKind): void;
	applyPageLayout(): void;
	applySlash(key: string, template: TemplateEntry): void;
	blockMenu(key: string, x: number, y: number): void;
	deleteBlock(key: string): void;
	editFirst(keyList: readonly string[]): void;
	insertBlock(source: string, place?: { parentKey: string | null; afterKey: string | null }): void;
	/** Moves the fields an older note keeps in its header into a Property block, as one step. */
	moveHeaderProperty(): void;
	/** Colors the selected text from the Palette plugin's menu, opened at (x, y). */
	openTextColor(x: number, y: number): void;
	pageLayoutItemList(): MenuItem[];
	/** The note's page layout (its `Layout:` header): Flow, or a Masonry Board, which uses the whole width. */
	pageLayoutOf(note: import('@octaether/core-model').NoteModel | undefined): PageLayout;
	pageThemeItemList(): MenuItem[];
	/** Sets the note's page layout (one undo step); Flow takes the header away. */
	setPageLayout(layout: 'Flow' | 'Masonry'): void;
	templateItemList(run: (template: TemplateEntry) => void): MenuItem[];
}

export function installBlockAction(app: AppContext): BlockActionApi {
	const { commandRegistry, registry, themeRegistry } = app;
	// clicking below the last block continues writing there
	app.pageElement.addEventListener('click', (event) => {
		const note = app.model();
		if (!note || app.viewMode !== 'Edit' || (event.target as Element).closest('.oi-frame, .note-head, #sourceHost')) return;
		const lastFrame = app.noteElement.lastElementChild as HTMLElement | null;
		if (lastFrame && event.clientY < lastFrame.getBoundingClientRect().bottom) return;
		const last = note.document.itemList.at(-1);
		if (last && last.type === 'Text' && last.body.trim() === '' && last.childList.length === 0) {
			app.session.edit(last.key);
			return;
		}
		insertBlock('', { parentKey: null, afterKey: last?.key ?? null });
	});

	// ---------------------------------------------------------------- blocks

	/** Where a new block goes: after the selected (or edited) block, else at the end. */
	function insertPlace(): { parentKey: string | null; afterKey: string | null } {
		const note = app.model();
		const key = app.session.editingKey() ?? app.session.selected();
		if (note && key && note.get(key)) return { parentKey: note.placeOf(key).parentKey, afterKey: key };
		return { parentKey: null, afterKey: note?.document.itemList.at(-1)?.key ?? null };
	}

	function editFirst(keyList: readonly string[]): void {
		const note = app.model();
		if (!note) return;
		for (const key of keyList) {
			let node = note.get(key);
			// for containers (Grid, Column) start typing in their first block; a callout edits its title
			while (node && registry.blockType(node.type)?.layout && !registry.blockType(node.type)?.edit && node.childList[0]) node = node.childList[0];
			if (node) {
				app.session.edit(node.key);
				return;
			}
		}
	}

	function insertBlock(source: string, place = insertPlace()): void {
		const note = app.model();
		if (!note) return;
		if (app.viewMode !== 'Edit') app.setView('Edit');
		editFirst(insertTemplate(note, place.parentKey, place.afterKey, source));
	}

	function applySlash(key: string, template: TemplateEntry): void {
		const note = app.model();
		if (!note?.get(key)) return;
		// close first (the block still holds "/…" so it isn't dropped as empty), then swap it in one step
		app.session.close();
		let next = key;
		note.transact(() => {
			note.setBody(key, '');
			next = turnInto(note, key, template.source);
		});
		editFirst([next]);
	}

	/** Adds the note's Property block at the top (or opens its "add property" form). */
	function addProperty(): void {
		const note = app.model();
		if (!note) return;
		if (app.viewMode !== 'Edit') app.setView('Edit');
		const existing = propertyBlockOf(note);
		if (existing) {
			openPropertyForm(app.host.frameOf(existing.key));
			return;
		}
		const [key] = insertTemplate(note, null, null, 'Property:');
		if (key) app.session.edit(key);
	}

	/** Moves the fields an older note keeps in its header into a Property block, as one step. */
	function moveHeaderProperty(): void {
		const note = app.model();
		if (!note) return;
		const entryList = (note.document.front?.entryList ?? []).filter((entry) => entry.kind === 'Pair' && !systemKeySet.has(entry.key!));
		if (entryList.length === 0) return;
		const lineList = entryList.flatMap((entry) => formatPairLineList(entry.key!, entry.value!, 1));
		note.transact(() => {
			for (const entry of entryList) note.setNoteProperty(entry.key!, undefined);
			insertTemplate(note, null, null, `Property:\n${lineList.join('\n')}`);
		});
		toast(headerKeyList(note).length === 0 ? t('Moved them into a Property block. Ctrl+Z puts them back.') : t('Moved what could be moved into a Property block. Ctrl+Z puts them back.'));
	}

	function templateItemList(run: (template: TemplateEntry) => void): MenuItem[] {
		return registry.templateList().map((template) => ({
			title: template.title,
			icon: template.icon,
			...(template.explain ? { explain: template.explain } : {}),
			keywordList: [...(template.keywordList ?? []), template.type, template.module],
			group: template.module,
			run: () => run(template),
		}));
	}

	function formatItemList(): MenuItem[] {
		const list: [FormatKind, string, string][] = [
			['Bold', 'Bold', 'Format.Bold'],
			['Italic', 'Italic', 'Format.Italic'],
			['Strike', 'Strikethrough', 'Format.Strike'],
			['Highlight', 'Highlight', 'Format.Highlight'],
			['Code', 'Inline code', 'Format.Code'],
			['Math', 'Inline math', 'Format.Math'],
			['Link', 'Link', 'Format.Link'],
		];
		return list.map(([kind, title, command]) => ({ title, hint: app.hotkeyText(command), run: () => applyFormat(kind) }));
	}

	/** Where the pointer last went down: a color menu opened from a menu opens there. */
	let lastPress = { x: 120, y: 120 };
	document.addEventListener('pointerdown', (event) => (lastPress = { x: event.clientX, y: event.clientY }), true);


	/** Colors the selected text from the Palette plugin's menu, opened at (x, y). */
	function openTextColor(x: number, y: number): void {
		const range = app.session.textRange();
		const picker = app.colorPicker();
		if (!picker || !range || range.start === range.end) return;
		picker.open({
			x,
			y,
			title: 'Text color',
			onPick: (color) => {
				if (app.model()?.get(range.key)?.type !== 'Text') return;
				app.session.replace(range.key, (body) => colorRange(body, range.start, range.end, color));
			},
		});
	}

	function applyFormat(kind: FormatKind): void {
		const note = app.model();
		const range = app.session.textRange();
		if (!note || !range || range.start === range.end || note.get(range.key)?.type !== 'Text') return;
		app.session.replace(range.key, (body) => toggleFormat(body, range.start, range.end, kind));
	}

	function blockMenu(key: string, x: number, y: number): void {
		const note = app.model();
		if (!note?.get(key) || app.viewMode !== 'Edit') return;
		const node = note.get(key)!;
		const range = app.session.textRange();
		const hasText = range !== undefined && range.key === key && range.start !== range.end && node.type === 'Text';
		const container = registry.blockType(node.type)?.layout !== undefined;
		const itemList: MenuItem[] = [];
		if (hasText) itemList.push({ title: 'Format', itemList: formatItemList() }, ...(app.colorPicker() ? [{ title: 'Color', run: () => openTextColor(lastPress.x, lastPress.y + 8) }] : []));
		if (!container) {
			itemList.push({
				title: 'Turn into',
				separatorBefore: hasText,
				itemList: templateItemList((template) => {
					app.session.close();
					editFirst([turnInto(note, key, template.source)]);
				}),
			});
		}
		if (commandRegistry.get('AI.Ask')) {
			itemList.push({
				title: 'Ask AI',
				icon: icon.Sparkle,
				hint: app.hotkeyText('AI.Ask'),
				explain: hasText ? 'About the selected text' : 'About this block',
				separatorBefore: true,
				run: () => {
					// without highlighted text the request is about the block: it is selected, not edited
					if (!hasText) {
						app.session.close();
						app.session.select(key);
					}
					commandRegistry.run('AI.Ask');
				},
			});
		}
		itemList.push({
			title: app.session.editingKey() === key && app.session.editingAsText() ? 'Show as drawn' : 'Edit as text',
			hint: app.hotkeyText('Block.EditAsText'),
			explain: 'Its own text in place, the drawing beside it',
			separatorBefore: !commandRegistry.get('AI.Ask'),
			run: () => app.session.editAsText(key),
		});
		itemList.push({ title: 'Add block below', icon: icon.Plus, itemList: templateItemList((template) => insertBlock(template.source, { parentKey: note.placeOf(key).parentKey, afterKey: key })) });
		// anywhere inside a column (or on a grid) a new column can go beside it
		let columnKey: string | undefined;
		for (let at: BlockNode | null | undefined = node; at; at = note.parentOf(at.key)) {
			if (at.type === 'Column') {
				columnKey = at.key;
				break;
			}
		}
		// a block at the top of the page can be wider than the text (a calendar, a table, a plot)
		if (!note.parentOf(key) && pageLayoutOf(note) === 'Flow') {
			const wide = node.property.get('Wide') === true;
			itemList.push({ title: 'Full width', icon: wide ? '✓' : undefined, explain: 'Wider than the text around it', run: () => note.setProperty(key, 'Wide', wide ? undefined : true) });
		}
		if (node.type === 'Grid') itemList.push({ title: 'Add column', run: () => insertColumn(key, 'Right') });
		else if (columnKey) {
			const column = columnKey;
			itemList.push({ title: 'Add column to the left', run: () => insertColumn(column, 'Left') }, { title: 'Add column to the right', run: () => insertColumn(column, 'Right') });
		}
		itemList.push({ title: 'Theme', itemList: blockThemeItemList(note, key) });
		itemList.push(
			{ title: 'Save as picture', run: () => void app.exportPicture(key) },
			{ title: 'Duplicate', hint: app.hotkeyText('Block.Duplicate'), separatorBefore: true, run: () => duplicateBlock(note, key) },
			{ title: 'Move up', hint: app.hotkeyText('Block.MoveUp'), run: () => moveBlock(note, key, -1) },
			{ title: 'Move down', hint: app.hotkeyText('Block.MoveDown'), run: () => moveBlock(note, key, 1) },
			{ title: 'Nest under the block above', hint: 'Tab', run: () => indentBlock(note, key) },
			{ title: 'Move out of its parent', hint: 'Shift+Tab', run: () => outdentBlock(note, key) },
			{
				title: 'Copy as OI text',
				run: () => void navigator.clipboard?.writeText(serializeNode(note.get(key)!, registry.formatOption()).map((line) => line.replace(new RegExp(`^\\t{${node.level}}`), '')).join('\n')),
			},
			{ title: 'Delete', hint: 'Del', danger: true, separatorBefore: true, run: () => deleteBlock(key) },
		);
		app.session.select(key);
		new Menu(itemList, { x, y });
	}

	function insertColumn(key: string, side: 'Left' | 'Right'): void {
		const note = app.model();
		if (!note?.get(key)) return;
		app.session.close();
		editFirst([addColumn(note, key, side)]);
	}

	function deleteBlock(key: string): void {
		const note = app.model();
		if (!note?.get(key)) return;
		app.session.close();
		app.session.select(undefined);
		note.delete(key);
	}

	/** The note's page layout (its `Layout:` header): Flow, or a Masonry Board, which uses the whole width. */
	function pageLayoutOf(note: import('@octaether/core-model').NoteModel | undefined): PageLayout {
		const layout = readLayout(note?.noteProperty('Layout'));
		if (layout.type !== 'Board') return 'Flow';
		return layout.property.get('Arrange') === 'Masonry' ? 'Masonry' : 'Board';
	}

	/** A note that is just a Table or a Calendar (a Property block aside): it gets the window's width too. */
	function fillsPage(note: import('@octaether/core-model').NoteModel | undefined): boolean {
		const list = (note?.document.itemList ?? []).filter((node) => node.type !== 'Property' && !(node.type === 'Text' && node.body.trim() === '' && node.childList.length === 0));
		return list.length === 1 && registry.blockType(list[0]!.type)?.fillPage === true;
	}

	function applyPageLayout(): void {
		app.pageElement.classList.toggle('wide', pageLayoutOf(app.model()) === 'Masonry' || fillsPage(app.model()));
	}

	/** Sets the note's page layout (one undo step); Flow takes the header away. */
	function setPageLayout(layout: 'Flow' | 'Masonry'): void {
		const note = app.model();
		if (!note || app.viewMode === 'Read') return;
		note.setNoteProperty('Layout', layout === 'Flow' ? undefined : 'Board {Arrange: Masonry}');
		applyPageLayout();
	}

	function pageLayoutItemList(): MenuItem[] {
		const current = pageLayoutOf(app.model());
		const mark = (layout: PageLayout): string => (current === layout ? '✓' : '');
		return [
			{ title: 'Flow', explain: 'Blocks one under another, as in a document', icon: mark('Flow'), run: () => setPageLayout('Flow') },
			{ title: 'Masonry', explain: 'Cards in columns, Pinterest style', icon: mark('Masonry'), run: () => setPageLayout('Masonry') },
		];
	}

	/** The note's own theme (its `Theme:` header, one undo step); undefined: the app's theme again. */
	/**
	 * A block's own theme (its `Theme:`, over the page's), and for a kind of block with colors of its own (a
	 * plot, a table) those colors in the theme in use, for every block of the kind.
	 */
	function blockThemeItemList(note: import('@octaether/core-model').NoteModel, key: string): MenuItem[] {
		const node = note.get(key);
		if (!node) return [];
		const value = node.property.get('Theme');
		const current = typeof value === 'string' && themeRegistry.get(value) ? value : undefined;
		const itemList: MenuItem[] = [
			{ title: 'Same as the page', icon: current ? '' : '✓', explain: 'This block takes the page’s theme', run: () => note.setProperty(key, 'Theme', undefined) },
			...themeRegistry.list().map((theme, index): MenuItem => ({ title: theme.name, literal: true, separatorBefore: index === 0, icon: current === theme.name ? '✓' : '', run: () => note.setProperty(key, 'Theme', theme.name) })),
		];
		if (registry.blockType(node.type)?.token && registry.extension<ThemeLibrary>(themeLibraryExtension))
			itemList.push({ title: 'Colors of every block of this kind', separatorBefore: true, explain: 'In the theme in use: opens its editor on them', run: () => app.openSetting('Appearance', node.type) });
		return itemList;
	}

	function setPageTheme(name: string | undefined): void {
		const note = app.model();
		if (!note || app.viewMode === 'Read') return;
		note.setNoteProperty('Theme', name);
	}

	function pageThemeItemList(): MenuItem[] {
		const value = app.model()?.noteProperty('Theme');
		const current = typeof value === 'string' && themeRegistry.get(value) ? value : undefined;
		return [
			{ title: 'Same as the app', icon: current ? '' : '✓', run: () => setPageTheme(undefined) },
			...themeRegistry.list().map((theme, index) => ({ title: theme.name, separatorBefore: index === 0, icon: current === theme.name ? '✓' : '', run: () => setPageTheme(theme.name) })),
		];
	}
	return { addProperty, applyFormat, applyPageLayout, applySlash, blockMenu, deleteBlock, editFirst, insertBlock, moveHeaderProperty, openTextColor, pageLayoutItemList, pageLayoutOf, pageThemeItemList, setPageLayout, templateItemList };
}
