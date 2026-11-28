// A folder's color: its icon in the sidebar, its notes in the graph, and (in the Notebook theme)
// its rows and the tabs of its notes, as OneNote colors its notebooks and sections. Kept as a
// setting of the vault (`Folder.Color: ["Biology: #3d8a7a", "Biology/Cell: Accent"]`, a list so it
// reads plainly in `.oi/Setting.oi`); a folder without a color of its own takes its parent's. A note
// can have its own over its folder's (`Note.Color: ["Biology/Cell/Mitosis.oi: Danger"]`).

import type { PropertyValue } from '@octaether/core-format';
import { isInside } from '@octaether/core-vault';

export const folderColorSetting = 'Folder.Color';
export const noteColorSetting = 'Note.Color';

/** Folder path → its own color as written: a theme color's name (`Danger`) or `#rrggbb`. */
export function folderColorMap(value: PropertyValue | undefined): Map<string, string> {
	const map = new Map<string, string>();
	for (const item of Array.isArray(value) ? value : []) {
		const text = String(item);
		const at = text.lastIndexOf(': ');
		if (at <= 0) continue;
		const path = text.slice(0, at).trim().replace(/\/+$/, '');
		const color = text.slice(at + 2).trim();
		if (path && color) map.set(path, color);
	}
	return map;
}

function listOf(map: Map<string, string>): string[] | undefined {
	const list = [...map].map(([path, color]) => `${path}: ${color}`);
	return list.length ? list : undefined;
}

/** The setting with one folder's color set (or taken away, with no color); undefined when none is left. */
export function withFolderColor(value: PropertyValue | undefined, path: string, color: string | undefined): string[] | undefined {
	const map = folderColorMap(value);
	if (color) map.set(path, color);
	else map.delete(path);
	return listOf(map);
}

/** The color a file or folder shows: its own (a folder), else its nearest folder's. */
export function folderColorOf(map: ReadonlyMap<string, string>, path: string, ownOnly = false): string | undefined {
	if (map.size === 0) return undefined;
	if (ownOnly) return map.get(path);
	for (let at = path; at; at = at.includes('/') ? at.slice(0, at.lastIndexOf('/')) : '') {
		const color = map.get(at);
		if (color) return color;
	}
	return undefined;
}

/**
 * The color a file or folder shows, as written: a note's own, else its folder's (the nearest with one).
 * `own`: only its own (a folder's, or a note's).
 */
export function pathColorOf(folderValue: PropertyValue | undefined, noteValue: PropertyValue | undefined, path: string, own = false): string | undefined {
	return folderColorMap(noteValue).get(path) ?? folderColorOf(folderColorMap(folderValue), path, own);
}

/** The setting after a folder (or a folder above others) moved from `from` to `to`; the same when nothing changes. */
export function movedFolderColor(value: PropertyValue | undefined, from: string, to: string): string[] | undefined {
	const map = folderColorMap(value);
	const next = new Map<string, string>();
	for (const [path, color] of map) next.set(isInside(path, from) ? to + path.slice(from.length) : path, color);
	return listOf(next);
}
