// Tag, folder, and note colors: their menus (the Palette plugin's color menu), the CSS that tints them, undoable.

import { type PropertyValue } from '@octaether/core-format';
import { type ColorPicker, colorPickerExtension, noteIndexExtension, tagExtension, type TagAccess, type NoteIndex, t, tr } from '@octaether/core-sdk';
import { cssColorOf, tagColorCss, tagColorMap, tagColorSetting, withTagColor } from './tag-color';
import { folderColorMap, folderColorSetting, noteColorSetting, pathColorOf, withFolderColor } from './folder-color';
import { Menu, type MenuItem, confirmDialog, promptDialog, toast } from './ui';
import type { AppContext } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface ColorMenuApi {
	/** Tints every #tag and tag chip of a colored tag, in every note, property, and table. */
	applyTagColor(): void;
	/** A folder's color menu (the Palette's); undoable. */
	colorFolder(path: string, x: number, y: number): void;
	/** A note's own color menu (over its folder's); undoable. */
	colorNote(path: string, x: number, y: number): void;
	/** The Palette plugin's color menu; without the plugin there is no color choice. */
	colorPicker(): ColorPicker | undefined;
	/** A file's or folder's color (a note's own, else its folder's), as CSS; `own`: only its own color. */
	folderCss(path: string, own?: boolean): string | undefined;
	/** A tag's menu (a #tag in the text, a tag in the properties): its color for the whole vault, and the notes that have it. */
	tagMenu(tag: string, x: number, y: number): void;
}

export function installColorMenu(app: AppContext): ColorMenuApi {
	const { registry, setting } = app;
	// ---------------------------------------------------------------- tag colors

	/** Tints every #tag and tag chip of a colored tag, in every note, property, and table. */
	function applyTagColor(): void {
		let element = document.getElementById('oiTagColor');
		if (!element) {
			element = document.createElement('style');
			element.id = 'oiTagColor';
			document.head.append(element);
		}
		element.textContent = `@layer oi.layout {
${tagColorCss(setting.get(tagColorSetting))}
}`;
	}
	applyTagColor();

	/**
	 * Changes a setting as a step of the open note's history, so Ctrl+Z takes it back in order with the
	 * note's edits (a tag's or a folder's color, chosen from a menu). Without a note it is only set.
	 */
	function setSettingUndoable(id: string, value: PropertyValue | undefined, label: string): void {
		const before = setting.get(id);
		if (JSON.stringify(before) === JSON.stringify(value)) return;
		const note = app.workspace.note;
		// with a note open, the step is the note's (in order with its edits); else the settings' own
		setting.set(id, value, { history: !note });
		note?.model.record({ label, undo: () => setting.set(id, before, { history: false }), redo: () => setting.set(id, value, { history: false }) });
	}

	/** Sets (or removes, with undefined) a tag's color for the whole vault; undoable. */
	function setTagColor(tag: string, color: string | undefined): void {
		setSettingUndoable(tagColorSetting, withTagColor(setting.get(tagColorSetting), tag, color), 'Tag color');
	}

	/** A file's or folder's color (a note's own, else its folder's), as CSS; `own`: only its own color. */
	function folderCss(path: string, own = false): string | undefined {
		const color = pathColorOf(setting.get(folderColorSetting), setting.get(noteColorSetting), path, own);
		return color ? cssColorOf(color) : undefined;
	}

	/** A note's own color menu (over its folder's; none goes back to the folder's); undoable. */
	function colorNote(path: string, x: number, y: number): void {
		const picker = colorPicker();
		if (!picker) return;
		const current = folderColorMap(setting.get(noteColorSetting)).get(path);
		picker.open({ x, y: y + 8, current, title: path.split('/').pop()?.replace(/\.oi$/, '') ?? path, onPick: (color) => setSettingUndoable(noteColorSetting, withFolderColor(setting.get(noteColorSetting), path, color), 'Note color') });
	}

	/** A folder's color menu (the Palette's); undoable. */
	function colorFolder(path: string, x: number, y: number): void {
		const picker = colorPicker();
		if (!picker) return;
		const current = folderColorMap(setting.get(folderColorSetting)).get(path);
		picker.open({ x, y: y + 8, current, title: path.split('/').pop() ?? path, onPick: (color) => setSettingUndoable(folderColorSetting, withFolderColor(setting.get(folderColorSetting), path, color), 'Folder color') });
	}

	/** A tag's menu (a #tag in the text, a tag in the properties): its color for the whole vault, and the notes that have it. */
	function tagMenu(tag: string, x: number, y: number): void {
		const picker = colorPicker();
		const current = tagColorMap(setting.get(tagColorSetting)).get(tag.toLowerCase())?.color;
		const itemList: MenuItem[] = [];
		if (picker)
			itemList.push({
				title: 'Tag color',
				explain: 'The same color wherever this tag is',
				run: () => picker.open({ x, y: y + 8, current, title: `#${tag}`, onPick: (color) => setTagColor(tag, color) }),
			});
		if (current) itemList.push({ title: 'Remove tag color', run: () => setTagColor(tag, undefined) });
		itemList.push({ title: 'Notes with this tag', separatorBefore: itemList.length > 0, run: () => app.openVaultSearch(`tag:${tag}`) });
		if (app.workspace.vault) itemList.push({ title: 'Rename everywhere', explain: 'In properties, #tags in text, and tables', run: () => void renameTag(tag) });
		new Menu(itemList, { x, y });
	}

	/** Renames a tag in every note of the vault (asked first, with how many notes change); its color goes with it. */
	async function renameTag(tag: string): Promise<void> {
		const index = registry.extension<NoteIndex>(noteIndexExtension);
		if (!index) return;
		const to = (await promptDialog(tr`Rename the tag ${tag} everywhere to`, tag, t('Rename')))?.trim();
		if (!to || to === tag) return;
		const { renameTagEverywhere } = await import('./tag-rename');
		const { noteList } = await renameTagEverywhere(index, tag, to, true);
		if (noteList.length === 0) {
			toast(tr`No note has the tag ${tag}.`);
			return;
		}
		if (!(await confirmDialog(noteList.length === 1 ? tr`Rename ${tag} to ${to} in 1 note?` : tr`Rename ${tag} to ${to} in ${noteList.length} notes?`, t('Rename')))) return;
		await renameTagEverywhere(index, tag, to);
		const color = tagColorMap(setting.get(tagColorSetting)).get(tag.toLowerCase())?.color;
		if (color) setting.set(tagColorSetting, withTagColor(withTagColor(setting.get(tagColorSetting), tag, undefined), to, color));
		toast(noteList.length === 1 ? tr`Renamed in 1 note.` : tr`Renamed in ${noteList.length} notes.`);
	}

	registry.registerExtension(tagExtension, {
		colorOf: (tag) => tagColorMap(setting.get(tagColorSetting)).get(tag.toLowerCase())?.color,
		setColor: (tag, color) => setTagColor(tag, color),
		openMenu: (tag, x, y) => tagMenu(tag, x, y),
	} satisfies TagAccess);
	// before the block's own menu: a right-click on a tag is about the tag
	app.host.root.addEventListener(
		'contextmenu',
		(event) => {
			const tag = (event.target as Element).closest<HTMLElement>('[data-oi-tag]:not([data-oi-part])');
			if (!tag?.dataset.oiTag) return;
			event.preventDefault();
			event.stopPropagation();
			tagMenu(tag.dataset.oiTag, event.clientX, event.clientY);
		},
		true,
	);
	/** The Palette plugin's color menu; without the plugin there is no color choice. */
	function colorPicker(): ColorPicker | undefined {
		return registry.extension<ColorPicker>(colorPickerExtension);
	}
	return { applyTagColor, colorFolder, colorNote, colorPicker, folderCss, tagMenu };
}
