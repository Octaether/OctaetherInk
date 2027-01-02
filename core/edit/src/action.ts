// Block actions shared by the editor, menus, hotkeys, and drag and drop. Each one is a single
// undo step built from model operations.

import { type BlockNode, createBlockNode, createTextNode, isBound } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';

const markerPattern = /^(?:(#{1,6})[ \t]+|([-*+])[ \t]+(\[[ xX]\][ \t]+)?|(\d{1,9})([.)])[ \t]+(\[[ xX]\][ \t]+)?|>[ \t]?)/;

/** Splits `- [ ] text` into its marker and text. */
export function splitMarker(body: string): { marker: string; text: string } {
	const match = markerPattern.exec(body);
	return match ? { marker: match[0], text: body.slice(match[0].length) } : { marker: '', text: body };
}

/** The marker the next block gets after Enter: bullets repeat, numbers count up, tasks restart open. */
export function nextMarker(marker: string): string {
	const match = markerPattern.exec(marker);
	if (!match) return '';
	if (match[1]) return '';
	if (match[2]) return `${match[2]} ${match[3] ? '[ ] ' : ''}`;
	if (match[4]) return `${Number(match[4]) + 1}${match[5]} ${match[6] ? '[ ] ' : ''}`;
	return marker.startsWith('>') ? '> ' : '';
}

/** Blocks in reading order (depth first), without what is drawn over them. */
export function orderedList(model: NoteModel): BlockNode[] {
	const list: BlockNode[] = [];
	const walk = (nodeList: readonly BlockNode[]): void => {
		for (const node of nodeList) {
			if (isBound(node)) continue;
			list.push(node);
			walk(node.childList);
		}
	};
	walk(model.document.itemList);
	return list;
}

export function neighbourKey(model: NoteModel, key: string, step: -1 | 1, accept: (node: BlockNode) => boolean = () => true): string | undefined {
	const list = orderedList(model);
	for (let index = list.findIndex((node) => node.key === key) + step; index >= 0 && index < list.length; index += step) {
		if (accept(list[index]!)) return list[index]!.key;
	}
	return undefined;
}

const listLikePattern = /^([-*+]|\d{1,9}[.)])[ \t]/;

/** Enter inside a text block: the text after the caret becomes a new block below. Returns where to edit next. */
export function splitText(model: NoteModel, key: string, at: number): { key: string; caret: number } {
	const body = model.bodyOf(key);
	const { marker, text } = splitMarker(body);
	const place = model.placeOf(key);
	if (marker && text.trim() === '') {
		// Enter on an empty list item ends the list: leave the nesting, or become a paragraph
		const parent = model.parentOf(key);
		if (parent && parent.type === 'Text' && listLikePattern.test(parent.body)) {
			outdentBlock(model, key);
			return { key, caret: model.bodyOf(key).length };
		}
		model.transact(() => {
			model.setBody(key, '');
			renumber(model, place.parentKey);
		});
		return { key, caret: 0 };
	}
	if (at <= marker.length && body !== '') {
		// caret before the words: open an empty block above and stay here
		const above = listLikePattern.test(marker) ? nextMarker(marker).replace(/^\d+/, (number) => String(Number(number) - 1)) : '';
		model.transact(() => {
			model.insert(place.parentKey, place.index > 0 ? place.list[place.index - 1]!.key : null, createTextNode(above));
			renumber(model, place.parentKey);
		});
		return { key, caret: model.bodyOf(key).length - body.length + at };
	}
	const carry = nextMarker(marker);
	let newKey = '';
	model.transact(() => {
		if (at < body.length) model.setBody(key, body.slice(0, at));
		newKey = model.insert(place.parentKey, key, createTextNode(carry + body.slice(at)));
		renumber(model, place.parentKey);
	});
	return { key: newKey, caret: carry.length };
}

/** Backspace at the very start of a text block. Returns where the caret goes, or undefined to do nothing. */
export function mergeBackward(model: NoteModel, key: string): { key: string; caret: number } | undefined {
	const node = model.get(key);
	if (!node) return undefined;
	const { marker, text } = splitMarker(node.body);
	if (marker) {
		// first remove the marker: a list item or heading becomes a paragraph (in a list, still in its place there)
		model.transact(() => {
			model.setBody(key, text);
			renumber(model, model.placeOf(key).parentKey);
		});
		return { key, caret: 0 };
	}
	const previousKey = neighbourKey(model, key, -1, (candidate) => candidate.type === 'Text');
	if (!previousKey) return undefined;
	const previous = model.get(previousKey)!;
	if (model.parentOf(key)?.key !== model.parentOf(previousKey)?.key && node.childList.length > 0) return undefined;
	const caret = previous.body.length;
	model.transact(() => {
		model.setBody(previousKey, previous.body + node.body);
		let afterKey: string | null = previous.childList.at(-1)?.key ?? null;
		for (const child of [...node.childList]) {
			model.move(child.key, previousKey, afterKey);
			afterKey = child.key;
		}
		model.delete(key);
	});
	return { key: previousKey, caret };
}

/**
 * The block just above a paragraph when it isn't text (a table, a plot): Backspace at the start
 * selects it rather than joining the text above it. Undefined when the block above is text, or is the
 * one this paragraph sits in (a callout's first line keeps its own Backspace).
 */
export function blockAcrossBackward(model: NoteModel, key: string): string | undefined {
	const previousKey = neighbourKey(model, key, -1);
	if (!previousKey) return undefined;
	for (let parent = model.parentOf(key); parent; parent = model.parentOf(parent.key)) if (parent.key === previousKey) return undefined;
	return model.get(previousKey)?.type === 'Text' ? undefined : previousKey;
}

/**
 * Delete at the end of a paragraph: the next paragraph's text joins it, as the next line does in the
 * Source view. A block that isn't text comes back as `{ select }` (Delete selects it, then deletes it).
 */
export function mergeForward(model: NoteModel, key: string): { key: string; caret: number } | { select: string } | undefined {
	const node = model.get(key);
	if (!node) return undefined;
	const nextKey = neighbourKey(model, key, 1);
	const next = nextKey ? model.get(nextKey) : undefined;
	if (!next) return undefined;
	if (next.type !== 'Text') return { select: next.key };
	// only a paragraph beside this one, or the first one inside it
	const sameParent = model.parentOf(next.key)?.key === model.parentOf(key)?.key;
	const firstChild = model.parentOf(next.key)?.key === key;
	if (!sameParent && !firstChild) return undefined;
	const caret = node.body.length;
	model.transact(() => {
		model.setBody(key, node.body + next.body);
		let afterKey: string | null = firstChild ? next.key : (node.childList.at(-1)?.key ?? null);
		for (const child of [...next.childList]) {
			model.move(child.key, firstChild ? model.parentOf(next.key)!.key : key, afterKey);
			afterKey = child.key;
		}
		model.delete(next.key);
	});
	return { key, caret };
}

/** Tab: nest the block under the block above it (a numbered item that starts a list there counts from 1). */
export function indentBlock(model: NoteModel, key: string): boolean {
	const place = model.placeOf(key);
	const previous = place.list[place.index - 1];
	if (!previous || previous.content !== 'Item') return false;
	model.transact(() => {
		const last = previous.childList.at(-1);
		model.move(key, previous.key, last?.key ?? null);
		renumber(model, place.parentKey);
		renumber(model, previous.key, last && orderedPattern.test(last.type === 'Text' ? last.body : '') ? undefined : key);
	});
	return true;
}

/**
 * Shift+Tab: move the block out of its parent, right after it. Out of a list item, the items after it in
 * that list go with it, under it (as in Markdown), so nothing changes its order; numbers follow.
 */
export function outdentBlock(model: NoteModel, key: string): boolean {
	const parent = model.parentOf(key);
	if (!parent) return false;
	const grand = model.parentOf(parent.key);
	model.transact(() => {
		const node = model.get(key)!;
		const place = model.placeOf(key);
		if (isListItem(parent) && node.content === 'Item') {
			let afterKey: string | null = node.childList.at(-1)?.key ?? null;
			for (const sibling of place.list.slice(place.index + 1)) {
				if (isBound(sibling)) continue;
				model.move(sibling.key, key, afterKey);
				afterKey = sibling.key;
			}
		}
		model.move(key, grand?.key ?? null, parent.key);
		renumber(model, parent.key);
		renumber(model, key);
		renumber(model, grand?.key ?? null);
	});
	return true;
}

/** A Text block that is a bulleted, numbered, or to-do list item. */
export function isListItem(node: BlockNode | undefined): boolean {
	return node?.type === 'Text' && listLikePattern.test(node.body);
}

const orderedPattern = /^(\d{1,9})([.)])([ \t]+)/;

/**
 * Numbered items in a row (in one parent) count up from the first one's number; `restartKey`: an item
 * that starts its row at 1 (a list just made by Tab). Nothing changes when the numbers are right.
 */
export function renumber(model: NoteModel, parentKey: string | null, restartKey?: string): void {
	const list = parentKey === null ? model.document.itemList : model.get(parentKey)?.childList;
	if (!list) return;
	let next: number | undefined;
	for (const node of [...list]) {
		if (isBound(node)) continue;
		const match = node.type === 'Text' ? orderedPattern.exec(node.body) : null;
		if (!match) {
			next = undefined;
			continue;
		}
		const number = next ?? (node.key === restartKey ? 1 : Number(match[1]));
		if (Number(match[1]) !== number) model.setBody(node.key, `${number}${match[2]}${match[3]}${node.body.slice(match[0].length)}`);
		next = number + 1;
	}
}

export function moveBlock(model: NoteModel, key: string, step: -1 | 1): boolean {
	const place = model.placeOf(key);
	if (step === -1) {
		if (place.index === 0) return false;
		model.move(key, place.parentKey, place.index >= 2 ? place.list[place.index - 2]!.key : null);
	} else {
		const next = place.list[place.index + 1];
		if (!next || isBound(next)) return false;
		model.move(key, place.parentKey, next.key);
	}
	return true;
}

export function duplicateBlock(model: NoteModel, key: string): string {
	const node = model.get(key)!;
	return model.insert(model.placeOf(key).parentKey, key, node);
}

/** Inserts a template (OI source; '' = empty paragraph) after `afterKey`. Returns the new top keys. */
export function insertTemplate(model: NoteModel, parentKey: string | null, afterKey: string | null, source: string): string[] {
	const nodeList = source === '' ? [createTextNode('')] : model.parseFragment(source);
	const keyList: string[] = [];
	model.transact(() => {
		let after = afterKey;
		for (const node of nodeList) {
			after = model.insert(parentKey, after, node);
			keyList.push(after);
		}
	});
	return keyList;
}

function percentOf(node: BlockNode): number | undefined {
	const width = node.property.get('Width');
	return typeof width === 'string' && /^\d+(?:\.\d+)?%$/.test(width) ? parseFloat(width) : undefined;
}

/**
 * Adds a column beside a column (or at the end of a grid) and returns the new column's key.
 * A column on its own is first put in a grid where it stands, so the two sit side by side.
 * When every column has a `Width` in %, the new one gets the average share and all are scaled
 * back to 100%, so the existing columns keep their proportions.
 */
export function addColumn(model: NoteModel, key: string, side: 'Left' | 'Right', source = 'Column:\n\tNew column'): string {
	const node = model.get(key)!;
	let columnKey = '';
	model.transact(() => {
		let gridKey = key;
		let afterKey: string | null = side === 'Right' ? (node.childList.at(-1)?.key ?? null) : null;
		if (node.type !== 'Grid') {
			const parent = model.parentOf(key);
			if (parent?.type === 'Grid') gridKey = parent.key;
			else {
				const place = model.placeOf(key);
				gridKey = model.insert(place.parentKey, place.index > 0 ? place.list[place.index - 1]!.key : null, createBlockNode('Grid'));
				model.move(key, gridKey, null);
			}
			const place = model.placeOf(key);
			afterKey = side === 'Right' ? key : place.index > 0 ? place.list[place.index - 1]!.key : null;
		}
		columnKey = insertTemplate(model, gridKey, afterKey, source)[0]!;
		const otherList = model.childListOf(gridKey).filter((child) => child.key !== columnKey && child.type === 'Column');
		const shareList = otherList.map(percentOf);
		if (otherList.length === 0 || shareList.some((share) => share === undefined)) return;
		const total = (shareList as number[]).reduce((sum, share) => sum + share, 0);
		const added = total / otherList.length;
		const round = (share: number): string => `${Math.round((share / (total + added)) * 1000) / 10}%`;
		otherList.forEach((child, index) => model.setProperty(child.key, 'Width', round(shareList[index]!)));
		model.setProperty(columnKey, 'Width', round(added));
	});
	return columnKey;
}

/** What places a block on a Board: it stays with the place when another block takes it. */
export const placeKeyList = ['Page', 'X', 'Y', 'Near', 'Side', 'Gap', 'At', 'Rotate', 'Scale', 'Layer'];

/** A block on a Board put in a box of its own (a Column) at its place, so more blocks can go under it. Gives the box's key. */
export function wrapColumn(model: NoteModel, key: string): string {
	const node = model.get(key)!;
	const moved = [...placeKeyList, 'Width'].filter((name) => node.property.has(name));
	const place = model.placeOf(key);
	let columnKey = '';
	model.transact(() => {
		columnKey = model.insert(place.parentKey, key, createBlockNode('Column', { property: new Map(moved.map((name) => [name, node.property.get(name)!])) }));
		for (const name of moved) model.setProperty(key, name, undefined);
		model.move(key, columnKey, null);
	});
	return columnKey;
}

/** Changes a block's kind. Text kinds keep the words; other kinds replace the block (children move along). */
export function turnInto(model: NoteModel, key: string, source: string): string {
	const node = model.get(key)!;
	const template = source === '' ? [createTextNode('')] : model.parseFragment(source);
	const first = template[0];
	if (!first) return key;
	const oldText = node.type === 'Text' ? splitMarker(node.body).text : node.body;
	if (node.type === 'Text' && first.type === 'Text' && template.length === 1 && first.childList.length === 0) {
		model.setBody(key, splitMarker(first.body).marker + oldText);
		return key;
	}
	let newKey = key;
	model.transact(() => {
		const place = model.placeOf(key);
		// the text goes along, in place of the template's example (a heading keeps its #)
		if (oldText.trim() !== '' && template.length === 1) {
			first.body = first.type === 'Text' ? splitMarker(first.body).marker + oldText : oldText;
			first.rawLineList = undefined;
			first.headLineList = undefined;
		}
		// on a Board, the new block takes the old one's place
		if (node.property.has('X') || node.property.has('Near') || node.property.has('Side')) {
			for (const name of placeKeyList) if (node.property.has(name) && !first.property.has(name)) first.property.set(name, node.property.get(name)!);
			first.rawLineList = undefined;
			first.headLineList = undefined;
		}
		newKey = model.insert(place.parentKey, key, first);
		if (first.content === 'Item') {
			let afterKey: string | null = model.get(newKey)!.childList.at(-1)?.key ?? null;
			for (const child of [...node.childList]) {
				model.move(child.key, newKey, afterKey);
				afterKey = child.key;
			}
		} else {
			let afterKey = newKey;
			for (const child of [...node.childList]) {
				model.move(child.key, place.parentKey, afterKey);
				afterKey = child.key;
			}
		}
		model.delete(key);
	});
	return newKey;
}

// ---------------------------------------------------------------- inline format

export type FormatKind = 'Bold' | 'Italic' | 'Strike' | 'Highlight' | 'Code' | 'Math' | 'Link';

const wrapMap: Readonly<Record<FormatKind, readonly [string, string]>> = {
	Bold: ['**', '**'],
	Italic: ['*', '*'],
	Strike: ['~~', '~~'],
	Highlight: ['==', '=='],
	Code: ['`', '`'],
	// every inline block is written {Name: …}, math included
	Math: ['{Math: ', '}'],
	Link: ['[', '](https://)'],
};

/** Whether `text` has a mark at its end (-1) or its start (1). Italic's `*` and bold's `**` share their letter: how many there are says which (three: both). */
function hasMark(text: string, side: -1 | 1, mark: string, kind: FormatKind): boolean {
	if (kind !== 'Bold' && kind !== 'Italic') return side < 0 ? text.endsWith(mark) : text.startsWith(mark);
	const count = (side < 0 ? /\*+$/ : /^\*+/).exec(text)?.[0].length ?? 0;
	return kind === 'Bold' ? count >= 2 : count % 2 === 1;
}

/** Wraps (or unwraps, when already wrapped) the range [start, end) of `text`. */
export function toggleFormat(text: string, start: number, end: number, kind: FormatKind): { text: string; start: number; end: number } {
	const [open, close] = wrapMap[kind];
	if (kind !== 'Link' && hasMark(text.slice(0, start), -1, open, kind) && hasMark(text.slice(end), 1, close, kind)) {
		return { text: text.slice(0, start - open.length) + text.slice(start, end) + text.slice(end + close.length), start: start - open.length, end: end - open.length };
	}
	const inner = text.slice(start, end);
	if (kind !== 'Link' && hasMark(inner, 1, open, kind) && hasMark(inner, -1, close, kind) && inner.length >= open.length + close.length) {
		const bare = inner.slice(open.length, inner.length - close.length);
		return { text: text.slice(0, start) + bare + text.slice(end), start, end: start + bare.length };
	}
	return { text: text.slice(0, start) + open + inner + close + text.slice(end), start: start + open.length, end: end + open.length };
}

/** Colors the range with a styled span `[text]{Color: Token}` (or removes the color with `undefined`). */
export function colorRange(text: string, start: number, end: number, color: string | undefined): { text: string; start: number; end: number } {
	const inner = text.slice(start, end);
	const existing = /^\[([^\]]*)\]\{Color: [A-Za-z0-9.#]+\}$/.exec(inner);
	const bare = existing ? existing[1]! : inner;
	if (!color) return { text: text.slice(0, start) + bare + text.slice(end), start, end: start + bare.length };
	const wrapped = `[${bare}]{Color: ${color}}`;
	return { text: text.slice(0, start) + wrapped + text.slice(end), start: start + 1, end: start + 1 + bare.length };
}
