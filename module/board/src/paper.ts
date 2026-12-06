// What a Board and the tools on it share: how much a Board is zoomed, its own properties (a block's, or the note's
// `Layout:`), paper sizes, a page's file, the page a block is on, the page under a point. Small, so it can be read
// without the pages' layout (page.ts, loaded later).

import { type PropertyMap, type PropertyValue, formatInline, formatPairLineList, parseFlowMapText } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import type { VaultFile } from '@octaether/core-sdk';
import type { Point } from './arrow';

/** Asks a free Board to lay itself out again (board.ts). */
export const boardLayoutEvent = 'oi-board-layout';

/** How many screen px one of a Board's px is: the view of a canvas, or the zoom of a Board shrunk to fit its column. */
export function areaZoom(area: HTMLElement): number {
	return Number(area.dataset.oiView) || Number.parseFloat(area.style.zoom || '1') || 1;
}

/** A Board's properties: a block's own, or (`key` null) those of the note's layout. */
export function boardPropertyOf(note: NoteModel, key: string | null): PropertyMap {
	if (key !== null) return note.get(key)?.property ?? new Map();
	const value = note.noteProperty('Layout');
	const match = typeof value === 'string' ? /^\s*Board\s*(\{.*\})?\s*$/.exec(value) : null;
	return match?.[1] ? parseFlowMapText(match[1]).value : new Map();
}

/** Whether a note is a free Board itself (a canvas, pages), not a document that may hold some. */
export function isBoardNote(note: NoteModel): boolean {
	const value = note.noteProperty('Layout');
	return typeof value === 'string' && /^\s*Board\s*(\{.*\})?\s*$/.test(value) && boardPropertyOf(note, null).get('Arrange') !== 'Masonry';
}

/** Changes some of a Board's properties (undefined takes one away), as one step: a block's, or the note's layout. */
export function setBoard(note: NoteModel, key: string | null, patch: Readonly<Record<string, PropertyValue | undefined>>): void {
	note.transact(() => {
		if (key !== null) {
			for (const [name, value] of Object.entries(patch)) note.setProperty(key, name, value);
			return;
		}
		const property = new Map(boardPropertyOf(note, null));
		for (const [name, value] of Object.entries(patch)) {
			if (value === undefined) property.delete(name);
			else property.set(name, value);
		}
		note.setNoteProperty('Layout', property.size > 0 ? `Board ${formatInline(property, true)}` : 'Board');
	});
}

export interface PageSize {
	width: number;
	height: number;
}

/** The paper new pages and writing areas start with: Setting's (Board.Lines), else the theme's (New paper); none when blank. */
export function newLines(setting: unknown): string | undefined {
	const own = typeof setting === 'string' && setting !== 'Theme' ? setting : document.documentElement.dataset.oiNewpaper;
	return own && own !== 'Blank' ? own : undefined;
}

/** How many px a point of a PDF or a slide is: a page is measured in px, 96 to the inch, as everything on it is. */
export const pointPx = 96 / 72;
export const toPagePx = (size: PageSize): PageSize => ({ width: size.width * pointPx, height: size.height * pointPx });

/** Paper sizes in px (96 to the inch): what is on a page is as big as in a document. */
export const paperSize: Readonly<Record<string, PageSize>> = {
	A4: { width: 794, height: 1123 },
	A5: { width: 559, height: 794 },
	Letter: { width: 816, height: 1056 },
	Legal: { width: 816, height: 1344 },
	Slide: { width: 1280, height: 720 },
};

/** The text on a page: 16 px on paper, larger on a slide (read from farther away), a little smaller on a small page. */
export const pageEm = (width: number): number => Math.max(13, Math.min(24, Math.round(width / 50)));

/** The gap between pages, in CSS px. */
export const pageGap = 16;

/** The file a Board in pages shows: `Lecture.pdf`, `[[Lecture.pdf]]`, a list of one. */
export function backgroundOf(property: PropertyMap): string | undefined {
	let value: PropertyValue | undefined = property.get('Background');
	while (Array.isArray(value) && value.length === 1) value = value[0];
	if (typeof value !== 'string') return undefined;
	const text = value.trim().replace(/^\[\[(.*)\]\]$/, '$1').trim();
	return text === '' ? undefined : text;
}

/** A blank page's size: `Page: A4` (the default), `Letter`, or `[width, height]` in px (96 to the inch). */
export function blankSizeOf(property: PropertyMap): PageSize {
	const value = property.get('Page');
	if (Array.isArray(value) && typeof value[0] === 'number' && typeof value[1] === 'number' && value[0] > 0 && value[1] > 0) return { width: value[0], height: value[1] };
	return paperSize[typeof value === 'string' ? value : 'A4'] ?? paperSize.A4!;
}

/** The blank pages turned sideways (`Sideways: [2, 5]`, from 1): a page of its own wider than high among the others. */
export function sidewaysOf(property: PropertyMap): Set<number> {
	const value = property.get('Sideways');
	const list = Array.isArray(value) ? value : [value];
	return new Set(list.filter((item): item is number => typeof item === 'number' && Number.isInteger(item) && item >= 1));
}

/** The page a block is on (from 1). */
export function pageOf(property: PropertyMap): number {
	const page = Number(property.get('Page') ?? 1);
	return Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
}

/** `Roll: True`: its pages joined, with nothing between them, and more of them as you write. */
export function isRoll(property: PropertyMap): boolean {
	return property.get('Roll') === true && backgroundOf(property) === undefined;
}

/** How many pages a Board asks for: its `PageCount`, or as many as its blocks are on. */
export function pageCountOf(property: PropertyMap, childList: readonly { property: PropertyMap }[]): number {
	const count = Number(property.get('PageCount') ?? 1);
	return Math.max(Number.isFinite(count) && count >= 1 ? Math.floor(count) : 1, ...childList.map((child) => pageOf(child.property)));
}

/** One page of a Board in pages: its size in px, and the page of its file drawn on it (from 0; none: blank). */
export interface Sheet {
	size: PageSize;
	index?: number;
}

/**
 * A Board's pages. Blank: as many as it asks for (a roll: as many as what is on it takes, `bottom` px down, and always some room under that). A
 * file's: its own, then blank ones when the Board asks for more; a file of one page (a template) is on every page.
 */
export function sheetListOf(property: PropertyMap, childList: readonly { property: PropertyMap }[], fileList: readonly PageSize[] = [], bottom = 0): Sheet[] {
	const blank = blankSizeOf(property);
	if (fileList.length === 0 && isRoll(property)) return Array.from({ length: Math.max(pageCountOf(property, childList), Math.ceil(bottom / blank.height + 0.2)) }, () => ({ size: blank }));
	const count = pageCountOf(property, childList);
	if (fileList.length === 1) return Array.from({ length: count }, () => ({ size: fileList[0]!, index: 0 }));
	const list: Sheet[] = fileList.map((size, index) => ({ size, index }));
	const turned = sidewaysOf(property);
	while (list.length < count) list.push({ size: fileList.at(-1) ?? (turned.has(list.length + 1) ? { width: blank.height, height: blank.width } : blank) });
	return list;
}

/** One more page after `count`: turned as the last one is. */
export function addPage(property: PropertyMap, count: number): Record<string, PropertyValue | undefined> {
	const turned = sidewaysOf(property);
	return { PageCount: count + 1, ...(turned.has(count) ? { Sideways: [...turned, count + 1].sort((a, b) => a - b) } : {}) };
}

/** On a roll a block may be further down than its page is long: it goes to the page it is on, an arrow with what it starts at. Gives how many pages they take. */
export function settlePage(note: NoteModel, key: string | null): number {
	const height = blankSizeOf(boardPropertyOf(note, key)).height;
	let count = 1;
	const movedMap = new Map<string, number>();
	const childList = [...note.childListOf(key)];
	note.transact(() => {
		for (const child of childList) {
			const y = Number(child.property.get('Y') ?? 0) || 0;
			const further = Math.max(0, Math.floor(y / height));
			const page = pageOf(child.property) + further;
			count = Math.max(count, page);
			if (further === 0) continue;
			note.setProperty(child.key, 'Y', Math.round((y - further * height) * 10) / 10);
			note.setProperty(child.key, 'Page', page);
			if (child.id) movedMap.set(child.id, page);
		}
		for (const child of childList) {
			const from = child.type === 'Arrow' ? /^\^([a-z0-9]+)/.exec(String(child.property.get('From')))?.[1] : undefined;
			const page = from === undefined ? undefined : movedMap.get(from);
			if (page !== undefined) note.setProperty(child.key, 'Page', page);
		}
	});
	return count;
}

/** Pages joined into a roll, or a roll cut into its pages: what is on them stays where it is on the paper. One step. */
export function setRoll(note: NoteModel, key: string | null, roll: boolean): void {
	note.transact(() => {
		const asked = Number(boardPropertyOf(note, key).get('PageCount') ?? 1) || 1;
		const count = roll ? asked : Math.max(asked, settlePage(note, key));
		setBoard(note, key, { Roll: roll || undefined, PageCount: count > 1 ? count : undefined, Sideways: undefined });
	});
}

/** A place on a Board's area: what turns px on screen into the Board's own (a page's) and back. */
export interface BoardSpot {
	/** The Board's block, or null for a note laid out as a Board. */
	key: string | null;
	area: HTMLElement;
	/** How many screen px one of the Board's px is (a Board shrunk to fit a phone, a canvas's view, a page's scale). */
	zoom: number;
	/** On a Board in pages: the page (from 1), whose px these are, and its size. */
	page?: number;
	size?: PageSize;
	/** How big text is there, against 16 px: new things are in proportion. */
	em?: number;
	toBoard(point: Point): Point;
	toScreen(point: Point): Point;
}

/** An area's spot; `at` (px on screen) picks the page on a Board in pages. */
export function spotOf(area: HTMLElement, key: string | null, at: Point): BoardSpot {
	const sheet = area.dataset.oiPaper === 'Page' ? pageAt(area, at.y) : undefined;
	const rect = sheet?.rect ?? area.getBoundingClientRect();
	const zoom = sheet?.scale ?? areaZoom(area);
	const shiftX = sheet ? 0 : Number(area.dataset.oiShiftX) || 0;
	const shiftY = sheet ? 0 : Number(area.dataset.oiShiftY) || 0;
	return {
		key,
		area,
		zoom,
		...(sheet ? { page: sheet.page, size: { width: sheet.rect.width / zoom, height: sheet.rect.height / zoom } } : {}),
		em: sheet ? (Number.parseFloat(area.style.fontSize) || 16) / 16 : 1,
		toBoard: (point) => ({ x: (point.x - rect.left) / zoom + shiftX, y: (point.y - rect.top) / zoom + shiftY }),
		toScreen: (point) => ({ x: (point.x - shiftX) * zoom + rect.left, y: (point.y - shiftY) * zoom + rect.top }),
	};
}

/** The page under a point on screen (or the nearest one above or below it), with what turns the point into its px. */
export function pageAt(area: HTMLElement, y: number): { page: number; scale: number; rect: DOMRect } | undefined {
	const pageList = [...area.querySelectorAll<HTMLElement>(':scope > .oi-board-pages > .oi-board-page')];
	let best: { page: number; scale: number; rect: DOMRect; distance: number } | undefined;
	for (const element of pageList) {
		const rect = element.getBoundingClientRect();
		const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
		if (!best || distance < best.distance) best = { page: Number(element.dataset.page), scale: Number(element.dataset.oiScale) || 1, rect, distance };
	}
	return best && { page: best.page, scale: best.scale, rect: best.rect };
}

/** The OI text of a note whose pages are a file's. */
export function pageNoteText(path: string): string {
	return `---\n${formatPairLineList('Layout', `Board ${formatInline(new Map([['Paper', 'Page'], ['Background', path]]), true)}`, 0).join('\n')}\n---\n`;
}

/** Makes a note beside a file of the vault whose pages are the file's, and opens it: what is written is there, the file stays as it is. */
export async function openPageNote(vault: VaultFile, path: string): Promise<void> {
	const stem = path.replace(/\.[^./]+$/, '');
	let notePath = `${stem}.oi`;
	for (let count = 2; vault.has(notePath); count++) notePath = `${stem} ${count}.oi`;
	await vault.write(notePath, pageNoteText(path));
	vault.open(notePath);
}
