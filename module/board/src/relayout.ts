// A note's page layout changed: its blocks get places where they need them, and lose them where they don't, so nothing
// piles up at the top left and nothing is lost. One step of Ctrl+Z.
//
//   to a canvas                each block goes where it was on the page; a note in sections (two headings or more of
//                              its highest level) has each section as a column of its own, side by side, a few to a
//                              row, as on a whiteboard
//   to pages                   one under another, page after page
//                              either way items of a list stay together in a box, a Board in the note becomes part of
//                              the canvas, and what was drawn over a block (ink, a Board over the page) goes with it
//   back to a document         blocks in reading order: rows top to bottom, in a row the columns left to right, each
//                              column top to bottom (a block added anywhere goes where it is read); their places gone.
//                              What can't flow (arrows, ink, shapes) keeps everything together on a Board in the note
//   between canvas and pages   the same places on the paper

import { type BlockNode, type PropertyValue, createBlockNode } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import { ensureId, numberOf, round } from './change';
import { boundTarget } from './bound';
import { boardHost } from './kit';
import { backgroundOf, blankSizeOf, boardPropertyOf, newLines, pageOf, setBoard } from './paper';

export type PageKind = 'Flow' | 'Masonry' | 'Canvas' | 'Page';

/** Where a block is drawn before the change, in the note's px (on a Board: only its size counts, in the Board's). */
export interface Drawn {
	x: number;
	y: number;
	width: number;
	height: number;
	/** Its height when as wide as a page's text. */
	heightAt(width: number): number;
}

const gapOf = 14;
/** The margin inside a page. */
const margin = 64;

const isEmptyText = (node: BlockNode): boolean => node.type === 'Text' && node.body.trim() === '' && node.childList.length === 0;
const isListItem = (node: BlockNode): boolean => node.type === 'Text' && /^(?:[-*+]|\d+[.)])\s/.test(node.body);
const cannotFlow = new Set(['Arrow', 'Ink', 'Shape']);
const placeKeyList = ['Page', 'X', 'Y', 'Near', 'Side', 'Gap', 'Rotate', 'Scale', 'Layer', 'Lane'];
/** Blocks that keep the width they had on a Board when they flow again: theirs is a choice, text's is the page's. */
const keepWidth = new Set(['Image', 'Video', 'PDF', 'HTML']);

/** The properties a page layout starts with. */
export const kindProperty: Readonly<Record<'Canvas' | 'Page', Readonly<Record<string, PropertyValue>>>> = { Canvas: { Paper: 'Infinite', Lines: 'Dotted' }, Page: { Paper: 'Page' } };

/** The kind of page a note is now (undefined: a Board with properties of its own, as text). */
export function pageKindOf(note: NoteModel): PageKind | 'Board' {
	const value = note.noteProperty('Layout');
	if (typeof value !== 'string' || !/^\s*Board\b/.test(value)) return 'Flow';
	const property = boardPropertyOf(note, null);
	if (property.get('Arrange') === 'Masonry') return 'Masonry';
	return property.get('Paper') === 'Page' ? 'Page' : property.get('Paper') === 'Infinite' ? 'Canvas' : 'Board';
}

/** Moves a placed block (or an arrow's points) by some px, onto a page. */
function shift(note: NoteModel, node: BlockNode, dx: number, dy: number, page: number | undefined): void {
	const { key } = node;
	const set = (name: string, value: PropertyValue | undefined): void => {
		if (note.get(key)!.property.get(name) !== value) note.setProperty(key, name, value);
	};
	for (const name of ['From', 'To']) {
		const value = node.property.get(name);
		if (Array.isArray(value) && value.length === 2) set(name, [round(numberOf(value[0]) + dx), round(numberOf(value[1]) + dy)]);
	}
	if (node.type !== 'Arrow' ? !node.property.has('Near') : node.property.has('X') || node.property.has('Y')) {
		set('X', round(numberOf(node.property.get('X')) + dx));
		set('Y', round(numberOf(node.property.get('Y')) + dy));
	}
	set('Page', page !== undefined && page > 1 ? page : undefined);
}

/** A free Board's blocks: on a page, each down the paper from the first page's top. */
const downOf = (node: BlockNode, height: number): number => (pageOf(node.property) - 1) * (height + 24);

/** Changes a note's page layout to a kind, moving its blocks as it needs. */
export function setPageKind(note: NoteModel, to: PageKind, drawnOf: (key: string) => Drawn | undefined): void {
	const from = pageKindOf(note);
	if (from === to) return;
	note.transact(() => {
		const free = to === 'Canvas' || to === 'Page';
		const wasFree = from !== 'Flow' && from !== 'Masonry';
		// the empty line a new note starts with would sit on the page
		if (free) for (const node of [...note.document.itemList]) if (isEmptyText(node)) note.delete(node.key);
		if (free && !wasFree) toFree(note, to, from === 'Masonry' ? stacked(note, drawnOf) : drawnOf);
		else if (!free && wasFree) toFlow(note, to, drawnOf);
		else if (free) paperToPaper(note, to, drawnOf);
		else note.setNoteProperty('Layout', to === 'Masonry' ? 'Board {Arrange: Masonry}' : undefined);
	});
}

function setKind(note: NoteModel, to: 'Canvas' | 'Page', more: Readonly<Record<string, PropertyValue | undefined>> = {}): void {
	note.setNoteProperty('Layout', undefined);
	// new pages: the paper the theme or Setting says
	const lines = to === 'Page' ? newLines(boardHost()?.setting('Board.Lines')) : undefined;
	setBoard(note, null, { ...kindProperty[to], ...(lines ? { Lines: lines } : {}), ...more });
}

/** The level of a heading paragraph (`## ` is 2), or none. */
const headingOf = (node: BlockNode): number | undefined => (node.type === 'Text' ? /^(#{1,6})\s/.exec(node.body)?.[1]?.length : undefined);

/**
 * A note in sections on a canvas: how far each block moves so each section is a column of its own, side by side (a few to a
 * row). Nothing when it has fewer than two headings of its highest level.
 */
export function sectionShift(list: readonly BlockNode[], drawn: ReadonlyMap<string, Drawn | undefined>): Map<string, { dx: number; dy: number }> {
	const flowList = list.filter((node) => !node.property.has('On') && drawn.get(node.key));
	const levelList = flowList.map(headingOf).filter((level) => level !== undefined);
	const shift = new Map<string, { dx: number; dy: number }>();
	if (levelList.length < 2) return shift;
	const top = Math.min(...levelList);
	const sectionList: BlockNode[][] = [];
	// (what comes before the first heading, an introduction, is the first section's)
	for (const node of flowList) {
		if (sectionList.length === 0 || (headingOf(node) === top && sectionList.at(-1)!.some((item) => headingOf(item) === top))) sectionList.push([]);
		sectionList.at(-1)!.push(node);
	}
	if (sectionList.filter((section) => section.some((node) => headingOf(node) === top)).length < 2) return shift;
	const boxOf = (section: readonly BlockNode[]): { left: number; top: number; width: number; height: number } => {
		const boxList = section.map((node) => drawn.get(node.key)!);
		const left = Math.min(...boxList.map((box) => box.x));
		const upper = Math.min(...boxList.map((box) => box.y));
		return { left, top: upper, width: Math.max(...boxList.map((box) => box.x + box.width)) - left, height: Math.max(...boxList.map((box) => box.y + box.height)) - upper };
	};
	const boxList = sectionList.map(boxOf);
	const width = Math.max(...boxList.map((box) => box.width));
	const columnCount = Math.min(4, Math.ceil(Math.sqrt(sectionList.length)));
	const origin = { x: boxList[0]!.left, y: boxList[0]!.top };
	let rowTop = origin.y;
	for (let row = 0; row * columnCount < sectionList.length; row++) {
		const inRow = sectionList.slice(row * columnCount, (row + 1) * columnCount);
		inRow.forEach((section, column) => {
			const box = boxList[row * columnCount + column]!;
			const move = { dx: origin.x + column * (width + columnGap) - box.left, dy: rowTop - box.top };
			for (const node of section) shift.set(node.key, move);
		});
		rowTop += Math.max(...inRow.map((_, column) => boxList[row * columnCount + column]!.height)) + rowGap;
	}
	return shift;
}

/** Between the columns of sections on a canvas, and their rows. */
const columnGap = 96;
const rowGap = 128;

/** The block of the note's own list a block is in (itself, when it is in that list). */
function topOf(note: NoteModel, node: BlockNode): BlockNode {
	let top = node;
	for (let parent = note.parentOf(top.key); parent; parent = note.parentOf(parent.key)) top = parent;
	return top;
}

/**
 * A wall's cards where they would be one under another, in the order of the file: a wall puts each in the shortest column,
 * so where it stands says nothing of the order it is read in.
 */
function stacked(note: NoteModel, drawnOf: (key: string) => Drawn | undefined): (key: string) => Drawn | undefined {
	const placeMap = new Map<string, Drawn>();
	let down = 0;
	for (const node of note.document.itemList) {
		const drawn = drawnOf(node.key);
		if (!drawn) continue;
		const width = 680;
		const height = drawn.heightAt(width);
		placeMap.set(node.key, { ...drawn, x: 0, y: down, width, height });
		down += height + gapOf;
	}
	return (key) => placeMap.get(key);
}

function toFree(note: NoteModel, to: 'Canvas' | 'Page', drawnOf: (key: string) => Drawn | undefined): void {
	// the note is one Board in pages already (a PDF to write on): the note takes its pages
	const only = note.document.itemList.length === 1 ? note.document.itemList[0]! : undefined;
	if (to === 'Page' && only?.type === 'Board' && only.property.get('Paper') === 'Page') {
		const property = new Map(only.property);
		let afterKey: string | null = only.key;
		for (const child of [...only.childList]) {
			note.move(child.key, null, afterKey);
			afterKey = child.key;
		}
		note.delete(only.key);
		for (const name of ['Paper', 'Width', 'Height']) property.delete(name);
		setKind(note, 'Page', Object.fromEntries(property));
		return;
	}
	const drawn = new Map(note.document.itemList.map((node) => [node.key, drawnOf(node.key)]));
	const shiftMap = to === 'Canvas' ? sectionShift(note.document.itemList, drawn) : new Map<string, { dx: number; dy: number }>();
	/** Where each block of the note's list went, and how far that is from where it was drawn (what is bound to it goes as far). */
	const movedMap = new Map<string, { dx: number; dy: number; page: number | undefined }>();
	const size = blankSizeOf(new Map());
	const textWidth = Math.round(size.width - 2 * margin);
	setKind(note, to);
	let page = 1;
	let down = margin;
	let last: { x: number; y: number; width: number; height: number } = { x: 0, y: -gapOf, width: 680, height: 0 };
	/** Where the next block goes, and how wide it is there. */
	const next = (node: BlockNode, count = [node]): { x: number; y: number; width: number; page: number | undefined } => {
		const box = drawn.get(node.key);
		if (to === 'Canvas') {
			const move = shiftMap.get(node.key) ?? { dx: 0, dy: 0 };
			const place = box ? { ...box, x: box.x + move.dx, y: box.y + move.dy } : { x: last.x, y: last.y + last.height + gapOf, width: last.width, height: 24 };
			last = { x: place.x, y: place.y, width: place.width, height: place.height };
			return { x: round(place.x), y: round(place.y), width: Math.round(place.width), page: undefined };
		}
		const width = Math.min(textWidth, Math.round(box?.width ?? textWidth));
		const height = count.reduce((sum, item) => sum + (drawn.get(item.key)?.heightAt(width) ?? 24), 0);
		if (down > margin && down + height > size.height - margin) {
			page++;
			down = margin;
		}
		const place = { x: margin, y: round(down), width, page };
		down += height + gapOf;
		// taller than a page: what comes after starts on a page of its own
		while (down > size.height) {
			page++;
			down = margin;
		}
		return place;
	};
	const list = [...note.document.itemList];
	for (let index = 0; index < list.length; index++) {
		const node = list[index]!;
		// drawn over a block (ink, a Board over the page): by itself, as far from where it was as its block went
		const target = node.property.has('On') ? boundTarget(note, node.property.get('On')) : undefined;
		const moved = (target ? movedMap.get(topOf(note, target).key) : undefined) ?? { dx: 0, dy: 0, page: undefined };
		if (node.type === 'Ink' && node.property.has('On')) {
			const box = drawn.get(node.key);
			for (const name of ['On', 'At', 'Width']) if (node.property.has(name)) note.setProperty(node.key, name, undefined);
			if (moved.page !== undefined && moved.page > 1) note.setProperty(node.key, 'Page', moved.page);
			note.setProperty(node.key, 'X', round((box?.x ?? 0) + moved.dx));
			note.setProperty(node.key, 'Y', round((box?.y ?? 0) + moved.dy));
			continue;
		}
		if (node.type === 'Board' && node.property.has('On')) {
			const box = drawn.get(node.key);
			let afterKey: string | null = node.key;
			for (const child of [...node.childList]) {
				shift(note, child, (box?.x ?? 0) + moved.dx, (box?.y ?? 0) + moved.dy, moved.page);
				note.move(child.key, null, afterKey);
				afterKey = child.key;
			}
			note.delete(node.key);
			continue;
		}
		const place = next(node, isListItem(node) ? run(list, index) : [node]);
		const from = drawn.get(node.key);
		if (from) movedMap.set(node.key, { dx: place.x - from.x, dy: place.y - from.y, page: place.page });
		// a free Board in the note: what is on it goes on the canvas (its arrows name blocks beside them still)
		if (node.type === 'Board' && node.childList.length > 0 && node.property.get('Arrange') !== 'Masonry' && node.property.get('Paper') !== 'Page') {
			const placed = node.childList.filter((child) => child.type !== 'Arrow' && !child.property.has('Near'));
			const left = node.property.get('Paper') === 'Roll' ? 0 : Math.min(0, ...placed.map((child) => numberOf(child.property.get('X'))));
			const top = node.property.get('Paper') === 'Roll' ? 0 : Math.min(0, ...placed.map((child) => numberOf(child.property.get('Y'))));
			let afterKey: string | null = node.key;
			for (const child of [...node.childList]) {
				shift(note, child, place.x - left, place.y - top, place.page);
				note.move(child.key, null, afterKey);
				afterKey = child.key;
			}
			note.delete(node.key);
			continue;
		}
		let { key } = node;
		if (isListItem(node)) {
			const itemList = run(list, index);
			if (itemList.length > 1) {
				key = note.insert(null, node.key, createBlockNode('Column', {}));
				let afterKey: string | null = null;
				for (const item of itemList) {
					note.move(item.key, key, afterKey);
					afterKey = item.key;
				}
				index += itemList.length - 1;
			}
		}
		if (place.page !== undefined && place.page > 1) note.setProperty(key, 'Page', place.page);
		note.setProperty(key, 'X', place.x);
		note.setProperty(key, 'Y', place.y);
		if (note.get(key)!.property.get('Width') === undefined && node.type !== 'Shape') note.setProperty(key, 'Width', place.width);
	}
}

/** The items of a list from one on. */
function run(list: readonly BlockNode[], index: number): BlockNode[] {
	let end = index;
	while (end < list.length && isListItem(list[end]!)) end++;
	return list.slice(index, Math.max(end, index + 1));
}

/** Ink on a free page whose start is over a block that flows: bound to that block, as far from its top left. */
function bindInk(note: NoteModel, drawnOf: (key: string) => Drawn | undefined): void {
	const list = [...note.document.itemList];
	const blockList = list.filter((node) => !cannotFlow.has(node.type) && node.type !== 'Property');
	for (const ink of list.filter((node) => node.type === 'Ink' && !node.property.has('On'))) {
		const x = numberOf(ink.property.get('X'));
		const y = numberOf(ink.property.get('Y'));
		const page = pageOf(ink.property);
		const over = blockList.find((node) => {
			const drawn = drawnOf(node.key);
			const left = numberOf(node.property.get('X'));
			const upper = numberOf(node.property.get('Y'));
			const width = numberOf(node.property.get('Width')) || drawn?.width || 0;
			const height = drawn?.height ?? 24;
			return pageOf(node.property) === page && x >= left - 24 && x <= left + width + 24 && y >= upper - 24 && y <= upper + height + 24;
		});
		if (!over) continue;
		const id = ensureId(note, over.key);
		note.setProperty(ink.key, 'On', `^${id}`);
		note.setProperty(ink.key, 'X', round(x - numberOf(over.property.get('X'))));
		note.setProperty(ink.key, 'Y', round(y - numberOf(over.property.get('Y'))));
		note.setProperty(ink.key, 'Page', undefined);
		// (at the end of the note, as ink on a block is)
		note.move(ink.key, null, note.document.itemList.at(-1)!.key === ink.key ? (note.document.itemList.at(-2)?.key ?? null) : note.document.itemList.at(-1)!.key);
	}
}

/** A block's place and size, to read the page by. */
interface Extent {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * Blocks in the order they are read: rows top to bottom (a row: blocks with nothing between them across), in a row the
 * columns left to right, each column read the same way. On a page of one column, top to bottom.
 */
export function readingOrder<T extends Extent>(list: readonly T[]): T[] {
	if (list.length <= 1) return [...list];
	// cut across, or down, where nothing crosses: first where the space between is widest (columns of sections, then the
	// blocks in each; a block across both columns makes a row of its own)
	const cut = (start: (item: T) => number, length: (item: T) => number): { groupList: T[][]; gap: number } | undefined => {
		const sorted = [...list].sort((a, b) => start(a) - start(b));
		// where it could be cut, and how much room there is
		const cutList: { index: number; gap: number }[] = [];
		let end = start(sorted[0]!) + length(sorted[0]!);
		sorted.forEach((item, index) => {
			if (index > 0 && start(item) >= end - 2) cutList.push({ index, gap: start(item) - end });
			end = Math.max(end, start(item) + length(item));
		});
		if (cutList.length === 0) return undefined;
		// only at the widest: what is closer together is read as one, and cut in its turn
		const gap = Math.max(...cutList.map((item) => item.gap));
		const at = cutList.filter((item) => item.gap >= gap - 1).map((item) => item.index);
		const groupList = [0, ...at].map((from, index) => sorted.slice(from, at[index] ?? sorted.length));
		return { groupList, gap };
	};
	const row = cut((item) => item.y, (item) => item.height);
	const column = cut((item) => item.x, (item) => item.width);
	const best = row && column ? (column.gap > row.gap ? column : row) : (row ?? column);
	if (best) return best.groupList.flatMap(readingOrder);
	return [...list].sort((a, b) => a.y - b.y || a.x - b.x);
}

function toFlow(note: NoteModel, to: 'Flow' | 'Masonry', drawnOf: (key: string) => Drawn | undefined): void {
	const property = new Map(boardPropertyOf(note, null));
	note.setNoteProperty('Layout', to === 'Masonry' ? 'Board {Arrange: Masonry}' : undefined);
	// ink over a block stays on that block (it is drawn from its top left); ink elsewhere keeps all of it on a Board
	if (backgroundOf(property) === undefined) bindInk(note, drawnOf);
	const list = [...note.document.itemList];
	if (list.length === 0 && backgroundOf(property) === undefined) return;
	if (list.some((node) => cannotFlow.has(node.type) && !node.property.has('On')) || backgroundOf(property) !== undefined) {
		// together on a Board, as they were (a canvas is an ordinary Board in a note)
		if (property.get('Paper') === 'Infinite') property.delete('Paper');
		if (property.get('Lines') === 'Dotted' && !property.has('Paper')) property.delete('Lines');
		const key = note.insert(null, list.at(-1)?.key ?? null, createBlockNode('Board', { property }));
		let afterKey: string | null = null;
		for (const node of list) {
			if (node.type === 'Property') {
				strip(note, node);
				continue;
			}
			note.move(node.key, key, afterKey);
			afterKey = node.key;
		}
		return;
	}
	// reading order: page by page, then as each page is read
	const placed = list.filter((node) => !node.property.has('On')).map((node) => {
		const drawn = drawnOf(node.key);
		return { node, page: pageOf(node.property), x: numberOf(node.property.get('X')), y: numberOf(node.property.get('Y')), width: numberOf(node.property.get('Width')) || drawn?.width || 0, height: drawn?.height ?? 24 };
	});
	const pageList = [...new Set(placed.map((item) => item.page))].sort((a, b) => a - b);
	const ordered = pageList.flatMap((page) => readingOrder(placed.filter((item) => item.page === page)));
	let afterKey: string | null = null;
	for (const { node } of ordered) {
		if (node.property.has('On')) continue;
		strip(note, node);
		note.move(node.key, null, afterKey);
		afterKey = node.key;
		// a box made to hold a list together: its blocks, again
		if (node.type === 'Column' && node.property.size === 0) {
			for (const child of [...node.childList]) {
				note.move(child.key, null, afterKey);
				afterKey = child.key;
			}
			note.delete(node.key);
		}
	}
}

function strip(note: NoteModel, node: BlockNode): void {
	for (const name of placeKeyList) if (node.property.has(name)) note.setProperty(node.key, name, undefined);
	if (!keepWidth.has(node.type) && node.property.has('Width')) note.setProperty(node.key, 'Width', undefined);
}

function paperToPaper(note: NoteModel, to: 'Canvas' | 'Page', drawnOf: (key: string) => Drawn | undefined): void {
	const property = boardPropertyOf(note, null);
	const list = [...note.document.itemList];
	if (to === 'Canvas') {
		const background = backgroundOf(property);
		const { height } = blankSizeOf(property);
		if (background !== undefined) {
			// a file's pages stay pages, on the canvas
			const own = new Map<string, PropertyValue>([['X', 0], ['Y', 0], ['Width', 720], ...property]);
			const key = note.insert(null, list.at(-1)?.key ?? null, createBlockNode('Board', { property: own }));
			let afterKey: string | null = null;
			for (const node of list) {
				note.move(node.key, key, afterKey);
				afterKey = node.key;
			}
			setKind(note, 'Canvas');
			return;
		}
		for (const node of list) shift(note, node, 0, property.get('Paper') === 'Page' ? downOf(node, height) : 0, undefined);
		setKind(note, 'Canvas');
		return;
	}
	// onto paper: from its top left; longer than a page, or with arrows that could cross from one to the next: a roll
	const placed = list.filter((node) => node.type !== 'Arrow' && !node.property.has('Near'));
	const left = Math.min(...placed.map((node) => numberOf(node.property.get('X'))));
	const top = Math.min(...placed.map((node) => numberOf(node.property.get('Y'))));
	const boxOf = (node: BlockNode): { right: number; bottom: number } => {
		const drawn = drawnOf(node.key);
		const size = (name: 'Width' | 'Height', given: number | undefined): number => numberOf(node.property.get(name)) || given || 0;
		return { right: numberOf(node.property.get('X')) + size('Width', drawn?.width), bottom: numberOf(node.property.get('Y')) + size('Height', drawn?.height) };
	};
	if (placed.length === 0) {
		setKind(note, 'Page');
		return;
	}
	const width = Math.max(...placed.map((node) => boxOf(node).right)) - left + 72;
	const height = Math.max(...placed.map((node) => boxOf(node).bottom)) - top + 72;
	for (const node of list) shift(note, node, 36 - left, 36 - top, undefined);
	// wider than a page: a page that wide (it is shown as wide as the column), in the same proportions
	const a4 = blankSizeOf(new Map());
	const page = width > a4.width ? { width: Math.ceil(width), height: Math.ceil((width * a4.height) / a4.width) } : a4;
	setKind(note, 'Page', { ...(page === a4 ? {} : { Page: [page.width, page.height] }), ...(height > page.height ? { Roll: true } : {}) });
}
