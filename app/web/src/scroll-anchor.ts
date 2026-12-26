// Where a note's view is, by the block at its top rather than by pixels. Blocks that draw a moment after
// the note shows (math, tables, plots, pictures) change the heights above, so a pixel position comes back
// somewhere else, often the very top or the very bottom. The block at the top, and how far into it, comes
// back to the same place; it is put there again while those blocks are still drawing.

import { scrollBoxTo } from './scroll-hold';

export interface ScrollAnchor {
	/** The block at the top of the view (undefined: none). */
	key: string | undefined;
	/** How far the view's top is below that block's top, in px (negative: above it, in the space before it). */
	offset: number;
	/** The view's scrollTop, for when the block is gone. */
	top: number;
}

/** The innermost block whose frame crosses the view's top (the first below it, if none does). */
export function captureAnchor(box: HTMLElement, root: ParentNode): ScrollAnchor {
	const boxTop = box.getBoundingClientRect().top;
	let crossing: HTMLElement | undefined;
	let below: { frame: HTMLElement; top: number } | undefined;
	for (const frame of root.querySelectorAll<HTMLElement>('.oi-frame[data-oi-key]')) {
		if (frame.offsetParent === null) continue;
		const rect = frame.getBoundingClientRect();
		if (rect.height === 0) continue;
		// later in the document and crossing too: inside the one found, or after it
		if (rect.top <= boxTop + 0.5 && rect.bottom > boxTop + 0.5) crossing = frame;
		else if (rect.top > boxTop && (!below || rect.top < below.top)) below = { frame, top: rect.top };
	}
	const frame = crossing ?? below?.frame;
	if (!frame) return { key: undefined, offset: 0, top: box.scrollTop };
	return { key: frame.dataset.oiKey, offset: boxTop - frame.getBoundingClientRect().top, top: box.scrollTop };
}

function frameOf(root: ParentNode, key: string): HTMLElement | undefined {
	for (const frame of root.querySelectorAll<HTMLElement>('.oi-frame[data-oi-key]')) if (frame.dataset.oiKey === key) return frame;
	return undefined;
}

/** Puts the view back at an anchor once; false when its block is gone (the pixel position is used then). */
export function applyAnchor(box: HTMLElement, root: ParentNode, anchor: ScrollAnchor): boolean {
	const frame = anchor.key === undefined ? undefined : frameOf(root, anchor.key);
	if (!frame) {
		scrollBoxTo(box, anchor.top);
		return false;
	}
	const target = box.scrollTop + frame.getBoundingClientRect().top - box.getBoundingClientRect().top + anchor.offset;
	if (Math.abs(target - box.scrollTop) > 0.5) scrollBoxTo(box, Math.max(0, target));
	return true;
}

let stopHolding: (() => void) | undefined;

/**
 * Puts the view at an anchor and keeps it there while what is above keeps changing height, for up to
 * `time` ms; anything you do (scroll, press, type), and any other part of the app scrolling, ends it at once. Only one at a time: a newer one ends
 * the one before. Returns: stop.
 */
export function holdAnchor(box: HTMLElement, root: HTMLElement, anchor: ScrollAnchor, time = 1500): () => void {
	stopHolding?.();
	if (!applyAnchor(box, root, anchor)) return () => undefined;
	/** Where the view was put, and where in the page the block is: a scroll with the block in the same place is somebody's. */
	const placeNow = (): { scroll: number; at: number } => {
		const frame = anchor.key === undefined ? undefined : frameOf(root, anchor.key);
		return { scroll: box.scrollTop, at: frame ? box.scrollTop + frame.getBoundingClientRect().top - box.getBoundingClientRect().top : 0 };
	};
	let put = placeNow();
	const apply = (): void => {
		applyAnchor(box, root, anchor);
		put = placeNow();
	};
	const onScroll = (): void => {
		const now = placeNow();
		if (Math.abs(now.at - put.at) < 1 && Math.abs(now.scroll - put.scroll) > 2) stop();
	};
	const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : undefined;
	resize?.observe(root);
	for (const child of root.querySelectorAll<HTMLElement>(':scope > .oi-frame')) resize?.observe(child);
	const mutation = new MutationObserver(apply);
	mutation.observe(root, { childList: true, subtree: true });
	const typeList = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
	const stop = (): void => {
		resize?.disconnect();
		mutation.disconnect();
		clearTimeout(timer);
		box.removeEventListener('scroll', onScroll);
		for (const type of typeList) document.removeEventListener(type, stop, true);
		if (stopHolding === stop) stopHolding = undefined;
	};
	const timer = setTimeout(stop, time);
	box.addEventListener('scroll', onScroll, { passive: true });
	for (const type of typeList) document.addEventListener(type, stop, { capture: true, passive: true });
	stopHolding = stop;
	return stop;
}

/**
 * A place in a note that outlives its blocks' keys (made anew each time the note is read): the block at the
 * top by where it is (its index in each list, from the note's top), how far into it, and the pixels. Kept in
 * a tab's history, so Back returns to where you were.
 */
export interface NoteSpot {
	path: number[];
	offset: number;
	top: number;
}

interface NodeTree {
	key: string;
	childList: readonly NodeTree[];
}

/** The spot of an anchor, in a note's blocks (undefined: the block isn't there). */
export function spotOf(itemList: readonly NodeTree[], anchor: ScrollAnchor): NoteSpot {
	const path: number[] = [];
	const find = (list: readonly NodeTree[]): boolean => {
		for (let index = 0; index < list.length; index++) {
			path.push(index);
			if (list[index]!.key === anchor.key || find(list[index]!.childList)) return true;
			path.pop();
		}
		return false;
	};
	if (anchor.key === undefined || !find(itemList)) path.length = 0;
	return { path, offset: anchor.offset, top: anchor.top };
}

/** The anchor of a spot in a note as it is now (the block at that place, or as near as there is one). */
export function anchorOf(itemList: readonly NodeTree[], spot: NoteSpot): ScrollAnchor {
	let list = itemList;
	let key: string | undefined;
	for (const index of spot.path) {
		const node = list[Math.min(index, list.length - 1)];
		if (!node) break;
		// a block that moved up the list (one above it went): its place is no longer the same, so only as near as that
		if (index >= list.length) return { key: node.key, offset: 0, top: spot.top };
		key = node.key;
		list = node.childList;
	}
	return { key, offset: key === undefined ? 0 : spot.offset, top: spot.top };
}
