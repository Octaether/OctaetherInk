// What is drawn over a document and bound to a block of it (`On: ^a1b2`): in the file right under the block it names
// (core/format `isBound`), drawn over that block wherever it is (moved, in a column, rewrapped). Three kinds:
//
//   Ink on a text that grows (a paragraph, a list, code, a table):  Ink {On: ^a1b2, At: 132, X: -4, Y: 9}:
//     drawn from the character `At` of the block's text (its top left), `X` and `Y` px from there, so an underline
//     stays under its word: typing after it moves nothing, typing before it carries it along, a rewrap takes it to
//     the word's new line. `At` and `On` follow the text, in the same step as the text's own change: a paragraph split in
//     two, or joined to another, takes its ink along, and Ctrl+Z takes both back.
//   Ink on a drawn block (a picture, a plot, a structure) or in its margin:  Ink {On: ^c3d4, Width: 640, X: 120, Y: 40}:
//     drawn from the block's top left, scaled with the block (`Width` is how wide it was when written on).
//   Shapes, arrows, and text put over a document:  Board {On: ^a1b2}:
//     a Board with no size of its own; what is on it has its X and Y from the block's top left.
//
// A block taken away takes them along (core/model `dropBound`).

import type { BlockNode } from '@octaether/core-format';
import type { Change, NoteModel } from '@octaether/core-model';
import { type PageView, textFieldOf } from '@octaether/core-sdk';
import { ensureId } from './change';
import { boardHost } from './kit';

/** Where a source offset of a block's text is drawn: the rect of that character, or of the piece holding it. */
export function rectAtSource(content: HTMLElement, at: number): DOMRect | undefined {
	let best: { element: HTMLElement; start: number } | undefined;
	for (const element of content.querySelectorAll<HTMLElement>('[data-oi-s]')) {
		const start = Number(element.dataset.oiS);
		if (!Number.isFinite(start) || start > at) continue;
		const text = element.textContent ?? '';
		const end = element.dataset.oiE !== undefined ? Number(element.dataset.oiE) : start + text.length;
		if (at > end) continue;
		// the innermost piece that holds it (a later, deeper one starts nearer)
		if (!best || start >= best.start) best = { element, start };
	}
	if (!best) return undefined;
	const { element, start } = best;
	const text = element.textContent ?? '';
	const end = element.dataset.oiE !== undefined ? Number(element.dataset.oiE) : start + text.length;
	if (end - start !== text.length) return element.getBoundingClientRect();
	// the character itself, through the text nodes of the piece
	let rest = at - start;
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		if (rest <= node.length) {
			const range = document.createRange();
			const from = Math.min(rest, Math.max(0, node.length - 1));
			range.setStart(node, from);
			range.setEnd(node, Math.min(node.length, from + 1));
			const rect = [...range.getClientRects()].find((item) => item.width > 0 || item.height > 0) ?? range.getBoundingClientRect();
			// at the end of a line: its right edge
			return rest === node.length && rest > 0 ? new DOMRect(rect.right, rect.top, 0, rect.height) : rect;
		}
		rest -= node.length;
	}
	return element.getBoundingClientRect();
}

/** The block a bound Ink names (`^a1b2`), anywhere in the note. */
export function boundTarget(note: NoteModel, on: unknown): BlockNode | undefined {
	if (typeof on !== 'string' || !on.startsWith('^')) return undefined;
	const id = on.slice(1);
	let found: BlockNode | undefined;
	const walk = (list: readonly BlockNode[]): void => {
		for (const node of list) {
			if (found) return;
			if (node.id === id) found = node;
			else walk(node.childList);
		}
	};
	walk(note.document.itemList);
	return found;
}

/** Where `at` goes when a text changes from `before` to `after` (the changed part found by its common start and end). */
export function mapOffset(before: string, after: string, at: number): number {
	if (before === after) return at;
	let start = 0;
	while (start < before.length && start < after.length && before[start] === after[start]) start++;
	let end = 0;
	while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
	// after the change (text put in just before it included): it moves with the text; before it: it stays; inside a
	// part that changed: to that part's start
	if (at >= before.length - end) return at + (after.length - before.length);
	if (at < start) return at;
	return start;
}

interface Watcher {
	placerSet: Set<() => void>;
	placeAll?: () => void;
	/** The note elements watched for blocks drawn again (an editor closing redraws its block, with no change of the note). */
	rootSet: WeakSet<Element>;
	/** The text of each block something is bound to, by its ID, as last seen. */
	bodyMap: Map<string, string>;
	frame: number;
}

const watcherMap = new WeakMap<NoteModel, Watcher>();

/**
 * Keeps a note's bound ink where it belongs: `At` follows the text it is in (the note's own change, not a step of
 * Ctrl+Z), and every bound Ink is drawn again in its place after a change, a resize, or fonts arriving.
 */
export function watchBound(note: NoteModel, place: () => void): () => void {
	let watcher = watcherMap.get(note);
	if (!watcher) {
		const created: Watcher = { placerSet: new Set(), rootSet: new WeakSet(), bodyMap: new Map(), frame: 0 };
		watcher = created;
		watcherMap.set(note, created);
		const placeAll = (): void => {
			if (created.frame) return;
			created.frame = requestAnimationFrame(() => {
				created.frame = 0;
				for (const placer of created.placerSet) placer();
			});
		};
		remember(note, created);
		note.follow((change) => followText(note, created, change));
		note.subscribe(() => {
			remember(note, created);
			placeAll();
		});
		if (typeof window !== 'undefined') window.addEventListener('resize', placeAll);
		void document.fonts?.ready.then(placeAll);
		created.placeAll = placeAll;
	}
	watcher.placerSet.add(place);
	const added = watcher;
	return () => added.placerSet.delete(place);
}

/** Watches the element a note is drawn in, once: its blocks drawn again or resized place the bound ink again. */
export function observeRoot(note: NoteModel, root: Element): void {
	const watcher = watcherMap.get(note);
	if (watcher && !watcher.rootSet.has(root) && typeof MutationObserver === 'function') {
		watcher.rootSet.add(root);
		const placeAll = watcher.placeAll;
		// blocks drawn again or resized (an editor closing, a picture loading): placed again; changes inside bound ink
		// itself (its own placing) don't count
		const observer = new MutationObserver((recordList) => {
			if (recordList.some((record) => !(record.target as Element).closest?.('.oi-frame[data-oi-property-on]'))) placeAll?.();
		});
		observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-oi-editing'] });
		if (typeof ResizeObserver === 'function') new ResizeObserver(() => placeAll?.()).observe(root);
	}
}

/** The texts things are bound to, as they are now. */
function remember(note: NoteModel, watcher: Watcher): void {
	watcher.bodyMap.clear();
	for (const node of note.document.itemList) {
		const on = node.property.get('On');
		const target = boundTarget(note, on);
		if (target) watcher.bodyMap.set(String(on), target.body);
	}
}

const wordsOf = (body: string): string => body.replace(/^(?:[-*+]|\d{1,9}[.)]|#{1,6}|>)[ \t]+(?:\[[ xX]\][ \t]+)?/, '');

/** Where a place in a text went when the block lost that part of it: the blocks after it, the first that has the words from there on. */
function splitPlace(note: NoteModel, target: BlockNode, before: string, at: number): { key: string; at: number } | undefined {
	if (at < target.body.length || before.length <= target.body.length || !before.startsWith(target.body)) return undefined;
	const rest = before.slice(at).split(/\n[ \t]*\n/)[0]!;
	if (rest.trim() === '') return undefined;
	const { list, index } = note.placeOf(target.key);
	for (const node of list.slice(index + 1, index + 9)) {
		if (node.type !== 'Text') continue;
		const found = node.body.endsWith(rest) ? node.body.length - rest.length : node.body.indexOf(rest);
		if (found >= 0) return { key: node.key, at: found };
	}
	return undefined;
}

/** The block a text went into when its own is gone (Backspace at its start), and where it begins there. */
function joinPlace(note: NoteModel, change: Change, before: string): { key: string; from: number; cut: number } | undefined {
	const words = wordsOf(before);
	if (words.trim() === '') return undefined;
	for (const key of change.changedKeySet) {
		const node = note.get(key);
		const from = node?.type === 'Text' ? node.body.lastIndexOf(words) : -1;
		if (from >= 0) return { key, from, cut: before.length - words.length };
	}
	return undefined;
}

/** What is bound goes along with a change of the text it is on (a part of that change: one step of Ctrl+Z). */
function followText(note: NoteModel, watcher: Watcher, change: Change): void {
	for (const node of [...note.document.itemList]) {
		const on = node.property.get('On');
		const before = typeof on === 'string' ? watcher.bodyMap.get(on) : undefined;
		if (before === undefined) continue;
		// the last thing on a Board over the page went: so does the Board
		if (node.type === 'Board' && node.childList.length === 0 && change.operationList.some((operation) => operation.kind === 'Block.Delete' || operation.kind === 'Block.Move')) {
			note.delete(node.key);
			continue;
		}
		const at = node.property.get('At');
		const target = boundTarget(note, on);
		const set = (name: string, value: string | number): void => {
			if (node.property.get(name) !== value) note.setProperty(node.key, name, value);
		};
		if (!target) {
			const joined = joinPlace(note, change, before);
			if (!joined) continue;
			set('On', `^${ensureId(note, joined.key)}`);
			if (typeof at === 'number') set('At', joined.from + Math.max(0, at - joined.cut));
			continue;
		}
		if (typeof at !== 'number' || before === target.body) continue;
		const moved = splitPlace(note, target, before, at);
		if (moved) {
			set('On', `^${ensureId(note, moved.key)}`);
			set('At', moved.at);
		} else set('At', mapOffset(before, target.body, at));
	}
}

/**
 * What a bound Ink is drawn from on screen: its anchor's top left, and how many screen px one of its units is.
 * While its block is typed in, the editor says where the character is; 'Keep' when it can't (the block's whole source is
 * shown): it stays where it is.
 */
export function anchorOf(note: NoteModel, ink: BlockNode, root: ParentNode): { x: number; y: number; scale: number } | 'Keep' | undefined {
	const target = boundTarget(note, ink.property.get('On'));
	if (!target) return undefined;
	const frame = root.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${target.key}"]`);
	const content = frame?.querySelector<HTMLElement>(':scope > .oi-content') ?? frame;
	if (!frame || !content) return undefined;
	const at = ink.property.get('At');
	if (frame.hasAttribute('data-oi-editing')) {
		const field = textFieldOf(frame.querySelector(':scope > .oi-source'));
		const rect = typeof at === 'number' && field?.value === target.body ? field.caretRect(at) : undefined;
		if (!rect) return 'Keep';
		// (the editor gives the line's box: the character stands in its middle, as high as its font)
		const line = Number.parseFloat(getComputedStyle(field!.focusElement).fontSize) * 1.15 || rect.bottom - rect.top;
		return { x: rect.left, y: rect.top + Math.max(0, (rect.bottom - rect.top - line) / 2), scale: 1 };
	}
	if (frame.offsetParent === null) return undefined;
	if (typeof at === 'number') {
		const rect = rectAtSource(content, at) ?? content.getBoundingClientRect();
		return { x: rect.left, y: rect.top, scale: 1 };
	}
	const rect = content.getBoundingClientRect();
	const width = Number(ink.property.get('Width'));
	return { x: rect.left, y: rect.top, scale: width > 0 ? rect.width / width : 1 };
}

// ---------------------------------------------------------------- the block something is bound to, and Boards over the page

/** The block of a document under a point, or the one beside it when the point is in the margin. */
export interface Anchor {
	key: string;
	frame: HTMLElement;
	kind: 'Block' | 'Margin';
}

const contentOf = (frame: HTMLElement): HTMLElement => frame.querySelector<HTMLElement>(':scope > .oi-content') ?? frame;

export function anchorAt(page: PageView, target: Element | null, x: number, y: number): Anchor | undefined {
	const frame = target?.closest<HTMLElement>('.oi-frame');
	if (frame && page.noteElement.contains(frame) && frame.dataset.oiType !== 'Ink' && frame.dataset.oiPropertyOn === undefined && frame.dataset.oiKey) return { key: frame.dataset.oiKey, frame, kind: 'Block' };
	// beside the note's column: the block there, or the nearest one above or below
	const column = page.noteElement.getBoundingClientRect();
	const margin = x < column.left || x > column.right;
	const near = nearestBlock(page, y);
	if (!near) return undefined;
	// between two blocks: a space to draw in is made there (Setting → Module → Board → Draw between blocks); just under or
	// over a block (an underline a little low) is still that block's
	if (!margin && boardHost()?.setting('Board.Between') !== false) {
		const rect = near.getBoundingClientRect();
		if ((y < rect.top ? rect.top - y : y - rect.bottom) > 5) return undefined;
		return { key: near.dataset.oiKey!, frame: near, kind: 'Block' };
	}
	// just between two blocks is still on them; a real space (or below the last one) is not
	if (!margin) {
		const rect = near.getBoundingClientRect();
		const distance = y < rect.top ? rect.top - y : y - rect.bottom;
		if (distance > smallGap || (y > rect.bottom && nearestBlock(page, rect.bottom + 2 * smallGap) === near)) return undefined;
	}
	return { key: near.dataset.oiKey!, frame: near, kind: margin ? 'Margin' : 'Block' };
}

/** Half of the space there is between two blocks of a document, at most, in px. */
const smallGap = 16;

/** The blocks of a document just above and below a height on screen (what a space made there would come between). */
export function blockAround(page: PageView, y: number): { above?: HTMLElement; below?: HTMLElement } {
	let above: HTMLElement | undefined;
	let below: HTMLElement | undefined;
	for (const child of page.noteElement.children) {
		if (!(child instanceof HTMLElement) || !child.classList.contains('oi-frame') || child.dataset.oiPropertyOn !== undefined || !child.dataset.oiKey) continue;
		const rect = child.getBoundingClientRect();
		if (rect.bottom <= y) above = child;
		else if (rect.top >= y && !below) below = child;
	}
	return { ...(above ? { above } : {}), ...(below ? { below } : {}) };
}

/** The block of a document nearest to a height on screen. */
export function nearestBlock(page: PageView, y: number): HTMLElement | undefined {
	let best: { element: HTMLElement; distance: number } | undefined;
	for (const child of page.noteElement.children) {
		if (!(child instanceof HTMLElement) || !child.classList.contains('oi-frame') || child.dataset.oiPropertyOn !== undefined || !child.dataset.oiKey) continue;
		const rect = child.getBoundingClientRect();
		const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
		if (!best || distance < best.distance) best = { element: child, distance };
	}
	return best?.element;
}

/** The Boards over a document's page, as drawn. */
export const floatList = (page: PageView): HTMLElement[] => [...page.noteElement.querySelectorAll<HTMLElement>(':scope > .oi-frame[data-oi-type="Board"][data-oi-property-on]')];

/** The Board over the page a new thing at a point goes on: one with something near there, or the block's own. */
export function floatNear(page: PageView, anchor: Anchor, x: number, y: number): HTMLElement | undefined {
	const id = page.note.get(anchor.key)?.id;
	const reach = 120;
	const near = floatList(page).find((frame) => [...frame.querySelectorAll(':scope > .oi-child > .oi-frame')].some((element) => {
		const rect = element.getBoundingClientRect();
		return x >= rect.left - reach && x <= rect.right + reach && y >= rect.top - reach && y <= rect.bottom + reach;
	}));
	return near ?? floatList(page).find((frame) => id !== undefined && frame.dataset.oiPropertyOn === `^${id}`);
}

const floatMap = new WeakMap<HTMLElement, () => void>();

/** A Board bound to a block: its frame is put at that block's top left, and again whenever the page changes. */
export function placeFloat(frame: HTMLElement, note: NoteModel): void {
	let place = floatMap.get(frame);
	if (!place) {
		const stop = watchBound(note, () => place!());
		place = () => {
			const root = frame.parentElement;
			const node = note.get(frame.dataset.oiKey ?? '');
			if (!frame.isConnected || !root || !node?.property.has('On')) {
				stop();
				floatMap.delete(frame);
				Object.assign(frame.style, { left: '', top: '', visibility: '' });
				return;
			}
			root.classList.add('oi-bound');
			observeRoot(note, root);
			const target = boundTarget(note, node.property.get('On'));
			const anchor = target && root.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${target.key}"]`);
			if (!anchor || anchor.offsetParent === null) {
				frame.style.visibility = 'hidden';
				return;
			}
			// (while its block is typed in, that block's own frame stands where its content did)
			const rect = (anchor.hasAttribute('data-oi-editing') ? anchor : contentOf(anchor)).getBoundingClientRect();
			const own = root.getBoundingClientRect();
			frame.style.visibility = '';
			const left = `${Math.round((rect.left - own.left) * 10) / 10}px`;
			const top = `${Math.round((rect.top - own.top) * 10) / 10}px`;
			if (frame.style.left !== left) frame.style.left = left;
			if (frame.style.top !== top) frame.style.top = top;
		};
		floatMap.set(frame, place);
	}
	place();
}
