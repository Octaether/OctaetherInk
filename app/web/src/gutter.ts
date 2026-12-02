// Picking blocks up: drag and drop to reorder, nest, or put side by side, plus right-click and
// long-press menus. Pointer Events only, so mouse, touch, and pen all work.
//
//   which block      a box outlines the block under the pointer (kept inside the block around it, so
//                    boxes never run into the next column)
//   Alt + drag       hold Alt (Option on a Mac) and drag any block from anywhere on it; the box shows
//                    which one, with its type; Alt + the wheel goes out to the block around it (a column,
//                    a callout, a Board) and back in; Alt + click selects it
//   selected block   (Esc while typing selects the block, Esc again the one around it) drags from anywhere
//   touch            hold a block still for a moment, then drag it; let go without moving for its menu
//   ⋮⋮ and +         beside the block, when Setting → Editor → Show the block handle is on
//
//   side by side     drop on the left or right edge of a block: the two sit in columns (a new Grid); on the
//                    edge of a column, a new column beside it. A column left empty goes, and a grid of one
//                    column becomes its blocks again. Only where blocks flow: not on a Board or an arrow
//   on a Board       a block on a Board (or on a page that is a Board) moves where it is dropped (its X and
//                    Y), as it follows the pointer; text on an arrow dropped on its Board leaves the arrow
//   on a Masonry     cards go before or after the card nearest the pointer
//
//   where it drops   found from the pointer's height alone (the pointer can be anywhere left or
//                    right of the text); move right over a block to drop inside it
//   what you see     a copy of the block follows the pointer, the block you drag and the one you
//                    drop into get outlines, and a line shows the exact spot; the page scrolls
//                    near the top and bottom edges

import { type EditSession, sourceOffsetAtPoint } from '@octaether/core-edit';
import { type BlockNode, formatInline } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import { type RenderHost, readLayout } from '@octaether/core-render';
import { type DragOut, type DropText, dropTextEvent, selectBlockEvent } from '@octaether/core-sdk';
import { boardLayoutEvent } from '@octaether/module-board';

export interface GutterOption {
	host: RenderHost;
	session: EditSession;
	model(): NoteModel | undefined;
	readOnly(): boolean;
	/** ⋮⋮ and + beside blocks for a mouse (Editor.BlockHandle). */
	showHandle(): boolean;
	/** + was pressed: offer blocks to add below `key`. */
	onAdd(key: string, x: number, y: number): void;
	/** ⋮⋮ clicked, right-click, or long-press: the block menu. */
	onMenu(key: string, x: number, y: number): void;
}

type DropMode = 'Before' | 'After' | 'Into' | 'First' | 'Left' | 'Right' | 'Move' | 'Inline' | 'Cell';
/**
 * `across`: before or after a card on a Masonry Board (the line stands beside it). `Inline`: into a paragraph's
 * text at `offset` (its source), the bar drawn at `bar`. `Cell`: onto `cell` (a table's), filled with `grid`.
 */
type Drop = { mode: DropMode; key: string; across?: boolean; offset?: number; bar?: { left: number; top: number; height: number }; cell?: HTMLElement; grid?: string[][] };

/**
 * What one block is as a cell's text: a paragraph its text, a one-line block `Image: a.png`, Math or Chem
 * `Chem: H_2O` (its lines joined); a block with blocks inside it, a block of lines, or several, has no one cell.
 */
function cellTextOf(nodeList: readonly BlockNode[]): string | undefined {
	const node = nodeList.length === 1 ? nodeList[0]! : undefined;
	if (!node || node.childList.length > 0) return undefined;
	if (node.type === 'Text') return node.body.trim() === '' ? undefined : node.body;
	// a block of lines (a table, code) is no one cell; math and chemistry read the same on one line
	if (node.content !== 'Raw' || (node.body.trim().includes('\n') && node.type !== 'Math' && node.type !== 'Chem')) return undefined;
	const body = node.body
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.join(' ');
	if (body === '') return undefined;
	return `${node.type}${node.property.size > 0 ? ` ${formatInline(node.property, true)}` : ''}: ${body}`;
}

/** The cells blocks fill when let go on a table's cell: one, with what they are as a cell's text; none when they aren't one. */
function cellGridOf(nodeList: readonly BlockNode[]): string[][] | undefined {
	const text = cellTextOf(nodeList);
	return text === undefined ? undefined : [[text]];
}

/** Properties that place a block in a fixed container; a block moved where blocks flow loses them. */
const placeKeyList = ['X', 'Y', 'Near', 'Side', 'Gap', 'At', 'Rotate', 'Layer'];

export function setupGutter(option: GutterOption): { hide(): void; refresh(): void; /** A block moving a part of itself (a plot's line). */ innerDrag(): boolean } {
	const { host } = option;
	const gutter = document.getElementById('gutter')!;
	const addButton = document.getElementById('gutterAdd')!;
	const handle = document.getElementById('gutterHandle')!;
	const dropLine = document.getElementById('dropLine')!;
	const view = document.getElementById('viewContent');
	const box = document.createElement('div');
	box.className = 'hover-box';
	box.hidden = true;
	box.setAttribute('aria-hidden', 'true');
	box.innerHTML = '<span class="hover-box-tag"></span>';
	document.getElementById('layer')!.append(box);
	const tag = box.querySelector<HTMLElement>('.hover-box-tag')!;
	let hoverKey: string | undefined;
	let hideTimer: number | undefined;
	/** Alt held: the block the box shows is this many steps out from the innermost one under the pointer. */
	let altLevel = 0;
	let altInner: string | undefined;
	let altKey: string | undefined;

	/** A block moving a part of itself (a plot's line): no block is outlined meanwhile, whatever would show one. */
	const innerDrag = (): boolean => document.body.classList.contains('oi-inner-dragging');

	/** The part of the window where a block can be seen: its page's scrolling area (each pane has its own). */
	const visibleRect = (element: Element): { top: number; right: number; bottom: number; left: number } => {
		const area = element.closest('.view-content') ?? view;
		const rect = area?.getBoundingClientRect();
		return rect ? { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left } : { top: 0, right: innerWidth, bottom: innerHeight, left: 0 };
	};

	const firstLineRect = (frame: HTMLElement): DOMRect => {
		const content = frame.querySelector<HTMLElement>(':scope > .oi-content');
		const rect = content?.getBoundingClientRect();
		return rect && rect.height > 0 ? rect : frame.getBoundingClientRect();
	};

	/** A container type whose blocks don't flow (a Board, an arrow): no columns there. */
	const fixedType = (type: string): boolean => host.registry.blockType(type)?.layout?.coordinate === 'Fixed';
	const isMasonry = (node: BlockNode | undefined): boolean => node?.type === 'Board' && node.property.get('Arrange') === 'Masonry';
	/** The note's own layout: a page that is a Board (free or Masonry). */
	const rootLayout = (): { type: string; masonry: boolean } => {
		const layout = readLayout(option.model()?.noteProperty('Layout'));
		return { type: layout.type, masonry: layout.type === 'Board' && layout.property.get('Arrange') === 'Masonry' };
	};
	/** Whether a block sits where blocks flow (columns can form there). */
	const flowsAt = (key: string): boolean => {
		const parent = option.model()?.parentOf(key);
		return parent ? !fixedType(parent.type) : !fixedType(rootLayout().type);
	};

	/**
	 * The box around a block: the same place and shape as the outline of the block being edited (5px out,
	 * 1.5px wide), so the two never stand side by side; kept within the block around it.
	 */
	const showBox = (key: string | undefined, strong: boolean): void => {
		const frame = key ? host.frameOf(key) : undefined;
		if (!key || !frame || option.readOnly() || frame.hasAttribute('data-oi-editing') || document.body.classList.contains('dragging')) {
			box.hidden = true;
			return;
		}
		const rect = frame.getBoundingClientRect();
		const outer = (frame.parentElement ?? host.root).getBoundingClientRect();
		// a card on a Masonry wall or a Board sits close to the next: its box hugs it instead of standing out
		const parent = option.model()?.parentOf(key);
		const tight = parent ? isMasonry(parent) || fixedType(parent.type) : rootLayout().masonry || fixedType(rootLayout().type);
		box.classList.toggle('hover-box-tight', tight);
		const pad = tight ? 1 : 6.5;
		// a Full width block is meant to be wider than the text: its box follows it
		const wide = frame.classList.contains('oi-wide');
		const left = wide ? rect.left - pad : Math.max(rect.left - pad, outer.left - pad);
		const right = wide ? rect.right + pad : Math.min(rect.right + pad, outer.right + pad);
		const top = rect.top - pad;
		const bottom = rect.bottom + pad;
		// the box is drawn over everything: cut it where the page scrolls under the tab bar and header
		const clip = visibleRect(frame);
		if (bottom <= clip.top || top >= clip.bottom || right <= clip.left || left >= clip.right) {
			box.hidden = true;
			return;
		}
		const cut = { top: Math.max(0, clip.top - top), right: Math.max(0, right - clip.right), bottom: Math.max(0, bottom - clip.bottom), left: Math.max(0, clip.left - left) };
		box.hidden = false;
		box.classList.remove('hover-box-part');
		box.classList.toggle('hover-box-strong', strong);
		box.style.left = `${left}px`;
		box.style.top = `${top}px`;
		box.style.width = `${Math.max(0, right - left)}px`;
		box.style.height = `${Math.max(0, bottom - top)}px`;
		box.style.clipPath = cut.top || cut.right || cut.bottom || cut.left ? `inset(${cut.top}px ${cut.right}px ${cut.bottom}px ${cut.left}px)` : '';
		// the type's badge sits on the top edge; when that edge is cut it moves just inside
		box.classList.toggle('hover-box-cut', cut.top > 0);
		tag.style.top = cut.top > 0 ? `${cut.top + 4}px` : '';
		tag.textContent = strong ? (option.model()?.get(key)?.type ?? '') : '';
		tag.hidden = !strong;
	};

	/**
	 * Alt over a part of a block that moves by itself with Alt + drag (a table's cell, a plot's entry, a calendar's
	 * event: `data-oi-alt-part` names it): the same strong box around that part, as around a block. Parts in one
	 * `data-oi-alt-group` (cells picked together, which move together) get one box around them all.
	 */
	const showPart = (part: HTMLElement): void => {
		const frame = part.closest<HTMLElement>('.oi-frame');
		if (!frame || option.readOnly() || document.body.classList.contains('dragging')) {
			box.hidden = true;
			return;
		}
		const group = part.dataset.oiAltGroup;
		const partList = group ? [...frame.querySelectorAll<HTMLElement>('[data-oi-alt-group]')].filter((element) => element.dataset.oiAltGroup === group && element.closest('.oi-frame') === frame) : [part];
		const rectList = partList.map((element) => element.getBoundingClientRect());
		const pad = 1;
		const left = Math.min(...rectList.map((rect) => rect.left)) - pad;
		const top = Math.min(...rectList.map((rect) => rect.top)) - pad;
		const right = Math.max(...rectList.map((rect) => rect.right)) + pad;
		const bottom = Math.max(...rectList.map((rect) => rect.bottom)) + pad;
		// cut where the part scrolls out of its block (a calendar's hours, a long plot list) or under the tab bar
		const page = visibleRect(frame);
		const own = frame.getBoundingClientRect();
		const clip = { top: Math.max(page.top, own.top), right: Math.min(page.right, own.right), bottom: Math.min(page.bottom, own.bottom), left: Math.max(page.left, own.left) };
		if (bottom <= clip.top || top >= clip.bottom || right <= clip.left || left >= clip.right) {
			box.hidden = true;
			return;
		}
		const cut = { top: Math.max(0, clip.top - top), right: Math.max(0, right - clip.right), bottom: Math.max(0, bottom - clip.bottom), left: Math.max(0, clip.left - left) };
		box.hidden = false;
		box.classList.remove('hover-box-tight');
		box.classList.add('hover-box-strong', 'hover-box-part');
		box.style.left = `${left}px`;
		box.style.top = `${top}px`;
		box.style.width = `${right - left}px`;
		box.style.height = `${bottom - top}px`;
		box.style.clipPath = cut.top || cut.right || cut.bottom || cut.left ? `inset(${cut.top}px ${cut.right}px ${cut.bottom}px ${cut.left}px)` : '';
		box.classList.toggle('hover-box-cut', cut.top > 0);
		tag.style.top = cut.top > 0 ? `${cut.top + 4}px` : '';
		tag.textContent = (partList.length > 1 ? group : part.dataset.oiAltPart) ?? '';
		tag.hidden = false;
	};
	/** Alt over a part that takes Alt + drag itself: its box when it names itself, else none (it moves, not the block). */
	const showOwnAlt = (target: Element): void => {
		altKey = undefined;
		const part = target.closest<HTMLElement>('[data-oi-alt-part]');
		if (part && host.root.contains(part)) showPart(part);
		else box.hidden = true;
	};

	const show = (key: string): void => {
		const frame = host.frameOf(key);
		if (!frame || option.readOnly()) return;
		hoverKey = key;
		showBox(key, false);
		if (!option.showHandle()) {
			gutter.hidden = true;
			return;
		}
		const rect = frame.getBoundingClientRect();
		const line = firstLineRect(frame);
		const clip = visibleRect(frame);
		// the ⋮⋮ stands by the first line: none when that line is scrolled out of sight
		if (line.top < clip.top || line.top + 20 > clip.bottom) {
			gutter.hidden = true;
			return;
		}
		gutter.hidden = false;
		gutter.style.left = `${Math.max(2, rect.left - gutter.offsetWidth - 4)}px`;
		gutter.style.top = `${line.top + Math.min(Math.max((Math.min(line.height, 40) - 24) / 2, 0), 8)}px`;
	};
	const hide = (): void => {
		box.hidden = true;
		gutter.hidden = true;
		hoverKey = undefined;
		altKey = undefined;
	};
	gutter.addEventListener('pointerenter', () => showBox(hoverKey, true));
	gutter.addEventListener('pointerleave', () => {
		if (!dragKey) showBox(hoverKey, false);
	});

	/** The strip between the gutter and its block: the pointer may cross other blocks there. */
	const inCorridor = (x: number, y: number): boolean => {
		if (!hoverKey || gutter.hidden) return false;
		const frame = host.frameOf(hoverKey);
		if (!frame) return false;
		const gutterRect = gutter.getBoundingClientRect();
		const rect = frame.getBoundingClientRect();
		const top = Math.min(gutterRect.top, rect.top) - 6;
		const bottom = Math.max(gutterRect.bottom, Math.min(rect.bottom, gutterRect.bottom + 24)) + 6;
		return x >= gutterRect.left - 6 && x <= rect.left + 8 && y >= top && y <= bottom;
	};

	/** The block Alt + drag takes: `altLevel` steps out from the innermost one at the pointer. */
	const climb = (key: string, level: number): string => {
		const model = option.model();
		let current = key;
		for (let step = 0; step < level && model; step++) {
			const parent = model.parentOf(current);
			if (!parent) break;
			current = parent.key;
		}
		return current;
	};
	const depthOut = (key: string): number => {
		const model = option.model();
		let depth = 0;
		for (let parent = model?.parentOf(key); parent; parent = model?.parentOf(parent.key)) depth++;
		return depth;
	};
	const showAlt = (inner: string | undefined): void => {
		if (inner !== altInner) altLevel = 0;
		altInner = inner;
		altKey = inner ? climb(inner, altLevel) : undefined;
		showBox(altKey, true);
	};

	let pointer: { x: number; y: number } | undefined;
	/** Alt is down (from the last key or pointer event): what the box shows stays Alt's when the page changes under it. */
	let altHeld = false;
	let scrollTimer: number | undefined;
	const keyAtPoint = (x: number, y: number): string | undefined => {
		const target = document.elementFromPoint(x, y);
		return target && host.root.contains(target) ? host.keyAt(target) : undefined;
	};

	document.addEventListener('pointermove', (event) => {
		if (event.pointerType !== 'mouse') return;
		pointer = { x: event.clientX, y: event.clientY };
		altHeld = event.altKey;
		if (dragKey || press || option.readOnly()) return;
		const target = event.target as Element | null;
		if (!target) return;
		// a block moving a part of itself (a plot's line) lights that part, not the whole block
		if (innerDrag()) return;
		if (gutter.contains(target) || inCorridor(event.clientX, event.clientY)) {
			window.clearTimeout(hideTimer);
			return;
		}
		const key = host.root.contains(target) ? host.keyAt(target) : undefined;
		// Alt over a part that takes Alt + drag itself (a plot's lines): that part moves, so no block is outlined
		if (event.altKey && target.closest('[data-oi-own-alt]')) {
			window.clearTimeout(hideTimer);
			showOwnAlt(target);
			return;
		}
		if (event.altKey) {
			window.clearTimeout(hideTimer);
			showAlt(key);
			return;
		}
		if (key) {
			window.clearTimeout(hideTimer);
			// (a hidden box may be over the block being edited: shown again once it isn't)
			if (key !== hoverKey || box.hidden || box.classList.contains('hover-box-strong')) show(key);
			return;
		}
		window.clearTimeout(hideTimer);
		hideTimer = window.setTimeout(() => {
			if (!dragKey) hide();
		}, 300);
	});
	document.addEventListener('keydown', (event) => {
		if (event.key === 'Alt') altHeld = true;
		if (event.key !== 'Alt' || event.repeat || !pointer || dragKey || option.readOnly()) return;
		const under = document.elementFromPoint(pointer.x, pointer.y);
		if (under?.closest('[data-oi-own-alt]')) {
			showOwnAlt(under);
			return;
		}
		showAlt(keyAtPoint(pointer.x, pointer.y));
	});
	document.addEventListener('keyup', (event) => {
		if (event.key !== 'Alt') return;
		altHeld = false;
		// Alt used for picking a block: not the browser's menu bar
		if (altUsed) event.preventDefault();
		altUsed = false;
		// the next Alt starts at the innermost block again
		altKey = undefined;
		altInner = undefined;
		altLevel = 0;
		if (!dragKey && pointer) {
			const key = keyAtPoint(pointer.x, pointer.y);
			if (key) show(key);
			else hide();
		}
	});
	window.addEventListener('blur', () => {
		altKey = undefined;
		altHeld = false;
		if (!dragKey) box.hidden = true;
	});
	let altUsed = false;
	// Alt + the wheel: out to the block around (wheel up), back in (down); taken before a block's own wheel (a plot's zoom)
	host.root.addEventListener(
		'wheel',
		(event) => {
			if (!event.altKey || option.readOnly() || dragKey) return;
			event.preventDefault();
			event.stopPropagation();
			altUsed = true;
			const inner = keyAtPoint(event.clientX, event.clientY);
			if (!inner) return;
			if (inner !== altInner) {
				altInner = inner;
				altLevel = 0;
			}
			altLevel = Math.max(0, Math.min(depthOut(inner), altLevel + (event.deltaY < 0 ? 1 : -1)));
			showAlt(inner);
		},
		{ passive: false, capture: true },
	);
	view?.addEventListener(
		'scroll',
		() => {
			if (dragKey) return;
			hide();
			// when the page stops scrolling under a resting mouse, the box comes back for the block there
			window.clearTimeout(scrollTimer);
			scrollTimer = window.setTimeout(() => {
				if (!pointer || dragKey || option.readOnly()) return;
				// Alt still held: Alt's box (a part's, or the block's) where the pointer now is
				if (altHeld) {
					reHit();
					return;
				}
				const key = keyAtPoint(pointer.x, pointer.y);
				if (key) show(key);
			}, 140);
		},
		{ passive: true },
	);

	addButton.addEventListener('click', () => {
		if (!hoverKey) return;
		const rect = addButton.getBoundingClientRect();
		option.onAdd(hoverKey, rect.left, rect.bottom + 4);
	});

	// ---- drag and drop
	let dragKey: string | undefined;
	let dragging = false;
	let start = { x: 0, y: 0 };
	let last = { x: 0, y: 0 };
	let drop: Drop | undefined;
	let ghost: HTMLElement | undefined;
	let scrollFrame = 0;
	/** The frame in which the dragged block's Board is laid out again. */
	let layoutFrame = 0;
	/** A press that may become a drag: what it picks up, and what a press that stays put does. */
	let press: { key: string; pointerId: number; touch: boolean; onClick: ((event: PointerEvent) => void) | undefined } | undefined;
	let swallowClick = false;
	/** A drag handed over from inside a block (a plot's line): new blocks to drop, and what takes them out of it. */
	let carry: { nodeList: BlockNode[]; take(): void; ghost: HTMLElement | undefined; inline: string | undefined; grid: string[][] | undefined } | undefined;

	const frameList = (): HTMLElement[] => {
		const dragFrame = dragKey ? host.frameOf(dragKey) : undefined;
		return [...host.root.querySelectorAll<HTMLElement>('.oi-frame')].filter((frame) => !dragFrame?.contains(frame));
	};

	/** The block at a height: the innermost one under the pointer, or the nearest one above or below. */
	const frameAt = (x: number, y: number): HTMLElement | undefined => {
		const rootRect = host.root.getBoundingClientRect();
		const probeX = Math.min(Math.max(x, rootRect.left + 6), rootRect.right - 6);
		const dragFrame = dragKey ? host.frameOf(dragKey) : undefined;
		for (const element of document.elementsFromPoint(probeX, y)) {
			if (!host.root.contains(element)) continue;
			const frame = element.closest<HTMLElement>('.oi-frame');
			if (!frame) break;
			if (dragFrame?.contains(frame)) return undefined;
			return frame;
		}
		let best: HTMLElement | undefined;
		let bestDistance = Infinity;
		for (const frame of frameList()) {
			const rect = frame.getBoundingClientRect();
			if (probeX < rect.left - 2 || probeX > rect.right + 2) continue;
			const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
			// later frames are deeper: on a tie the innermost wins
			if (distance <= bestDistance) {
				best = frame;
				bestDistance = distance;
			}
		}
		return best;
	};

	/** Whether a point is in a box grown by `across` px left and right and `down` px above and below. */
	const inside = (rect: DOMRect, x: number, y: number, across = 0, down = across): boolean => x >= rect.left - across && x <= rect.right + across && y >= rect.top - down && y <= rect.bottom + down;

	/** The free Board a dragged block moves on (its X and Y): its own Board, the Board around its arrow, or the page. */
	const freeBoardOf = (key: string): { key: string; area: HTMLElement } | undefined => {
		const model = option.model()!;
		let parent = model.parentOf(key);
		if (parent?.type === 'Arrow') parent = model.parentOf(parent.key);
		if (parent) {
			if (parent.type !== 'Board' || isMasonry(parent)) return undefined;
			const area = host.frameOf(parent.key)?.querySelector<HTMLElement>(':scope > .oi-child');
			return area ? { key: parent.key, area } : undefined;
		}
		const layout = rootLayout();
		return layout.type === 'Board' && !layout.masonry ? { key: '', area: host.root } : undefined;
	};

	/** The Masonry wall under the pointer, if any: drops go between its cards. */
	const masonryAt = (x: number, y: number): Drop | undefined => {
		const model = option.model()!;
		const dragFrame = dragKey ? host.frameOf(dragKey) : undefined;
		const area = document
			.elementsFromPoint(x, y)
			.map((element) => element.closest<HTMLElement>('.oi-masonry'))
			.find((element): element is HTMLElement => element !== null && host.root.contains(element) && !dragFrame?.contains(element));
		if (!area) return undefined;
		let best: { frame: HTMLElement; distance: number } | undefined;
		for (const frame of area.querySelectorAll<HTMLElement>(':scope > .oi-frame')) {
			if (frame === dragFrame) continue;
			const rect = frame.getBoundingClientRect();
			const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
			const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
			const distance = Math.hypot(dx, dy);
			if (!best || distance < best.distance) best = { frame, distance };
		}
		if (!best) return undefined;
		const key = best.frame.dataset.oiKey!;
		if (!model.get(key) || (dragKey && model.get(dragKey)?.type === 'Column')) return undefined;
		const rect = best.frame.getBoundingClientRect();
		return { mode: x < (rect.left + rect.right) / 2 ? 'Before' : 'After', key, across: true };
	};

	/** A place in a paragraph's text under the point (not near its edges, where a drop goes beside it), and its bar. */
	const inlineAt = (x: number, y: number): Drop | undefined => {
		const model = option.model();
		const element = document.elementFromPoint(x, y);
		const frame = element?.closest<HTMLElement>('.oi-frame');
		const key = frame?.dataset.oiKey;
		const node = key ? model?.get(key) : undefined;
		const content = key ? host.contentOf(key) : undefined;
		if (!node || node.type !== 'Text' || !content || !content.contains(element)) return undefined;
		const rect = content.getBoundingClientRect();
		if (x < rect.left + 12 || x > rect.right - 12) return undefined;
		const offset = sourceOffsetAtPoint(content, x, y, element);
		if (offset === undefined) return undefined;
		// the bar: where the caret would go there
		const range = (document as Document & { caretRangeFromPoint?(x: number, y: number): Range | null }).caretRangeFromPoint?.(x, y);
		const box = range?.getClientRects()[0] ?? range?.getBoundingClientRect();
		const line = box && box.height > 0 ? box : element!.getBoundingClientRect();
		return { mode: 'Inline', key: key!, offset, bar: { left: box && box.height > 0 ? box.left : x, top: line.top, height: line.height } };
	};

	/** A cell under the point that takes text (`data-oi-drop-text`), and what fills it; not one inside the block dragged. */
	const cellAt = (x: number, y: number): Drop | undefined => {
		const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-oi-drop-text]');
		if (!cell || !host.root.contains(cell)) return undefined;
		const dragFrame = dragKey ? host.frameOf(dragKey) : undefined;
		if (dragFrame?.contains(cell)) return undefined;
		const model = option.model();
		const dragged = dragKey ? model?.get(dragKey) : undefined;
		const grid = carry ? carry.grid : dragged ? cellGridOf([dragged]) : undefined;
		const key = cell.closest<HTMLElement>('.oi-frame')?.dataset.oiKey;
		return grid && key ? { mode: 'Cell', key, cell, grid } : undefined;
	};

	const target = (x: number, y: number): Drop | undefined => {
		const model = option.model();
		if (!model || (!dragKey && !carry)) return undefined;
		// onto a table's cell: what is dragged fills it (and the cells from there, for several)
		const onCell = cellAt(x, y);
		if (onCell) return onCell;
		// a block on a free Board moves on it (first: the block itself is under the pointer)
		const board = dragKey ? freeBoardOf(dragKey) : undefined;
		// a Board's box is tight around what's on it, so moving a block out past its edge (to grow it) stays a move:
		// a margin around it counts as on it, wider once the block is already moving there, so it doesn't flip back
		// to a drop between blocks at the edge; more at the sides, where a Board has room to grow, than above and
		// below, where the blocks before and after it are
		if (board) {
			// (on a narrow screen the sides take a share of its width, or a block could never leave a Board sideways)
			const moving = drop?.mode === 'Move';
			const across = Math.min(moving ? 200 : 96, innerWidth * (moving ? 0.16 : 0.1));
			if (inside(board.area.getBoundingClientRect(), x, y, across, moving ? 110 : 48)) return { mode: 'Move', key: board.key };
		}
		const masonry = masonryAt(x, y);
		if (masonry) return masonry;
		// something handed over that can sit in a sentence ({Chem: …}): into a paragraph's text, where it is let go
		const inText = carry?.inline !== undefined ? inlineAt(x, y) : undefined;
		if (inText) return inText;
		const frame = frameAt(x, y);
		if (!frame) return undefined;
		const key = frame.dataset.oiKey!;
		const node = model.get(key);
		const dragged = dragKey ? model.get(dragKey) : carry?.nodeList[0];
		if (!node || !dragged || key === dragKey) return undefined;
		const rect = frame.getBoundingClientRect();
		// the left or right edge of a block where blocks flow: side by side (beside a block in a column, a new column)
		if (dragged.type !== 'Column' && node.type !== 'Grid' && flowsAt(key)) {
			const column = node.type === 'Column' ? frame : model.parentOf(key)?.type === 'Column' ? host.frameOf(model.parentOf(key)!.key) : undefined;
			const side = (column ?? frame).getBoundingClientRect();
			// a finger rests wide: on touch the side zones are narrow, so a drag up or down stays one
			const edge = Math.min(press?.touch ? 20 : 48, side.width * (press?.touch ? 0.1 : 0.18));
			const sideKey = column ? column.dataset.oiKey! : key;
			if (sideKey !== dragKey && !(dragKey && host.frameOf(dragKey)?.contains(column ?? frame))) {
				if (x <= side.left + edge) return { mode: 'Left', key: sideKey };
				if (x >= side.right - edge) return { mode: 'Right', key: sideKey };
			}
		}
		const content = firstLineRect(frame);
		const holder = node.content === 'Item' && !frame.classList.contains('oi-heading') && node.type !== 'Arrow';
		// a grid only holds columns
		const fits = holder && (node.type !== 'Grid' || dragged.type === 'Column') && (dragged.type !== 'Column' || node.type === 'Grid');
		const empty = node.childList.length === 0;
		const ownLine = y >= content.top && y <= content.bottom;
		// moving right over a block (past its text's start) drops inside it
		if (fits && (ownLine || (empty && y <= rect.bottom)) && x > content.left + 36) return { mode: empty ? 'Into' : 'First', key };
		if (fits && empty && content.height <= 4 && y >= rect.top && y <= rect.bottom) return { mode: 'Into', key };
		if (y < content.top + content.height / 2) return { mode: 'Before', key };
		return { mode: 'After', key };
	};

	const showDrop = (value: Drop | undefined): void => {
		drop = value;
		for (const element of host.root.querySelectorAll('.oi-drop-into, .oi-drop-cell')) element.classList.remove('oi-drop-into', 'oi-drop-cell');
		// on its Board, the block itself follows the pointer
		if (!value || value.mode === 'Move') {
			dropLine.hidden = true;
			return;
		}
		// onto a cell: the cell outlined
		if (value.mode === 'Cell' && value.cell) {
			dropLine.hidden = true;
			value.cell.classList.add('oi-drop-cell');
			return;
		}
		// into text: a caret's bar where it goes
		if (value.mode === 'Inline' && value.bar) {
			dropLine.hidden = false;
			dropLine.classList.add('drop-line-side');
			dropLine.style.clipPath = '';
			dropLine.style.left = `${value.bar.left - 1}px`;
			dropLine.style.top = `${value.bar.top}px`;
			dropLine.style.width = '2px';
			dropLine.style.height = `${value.bar.height}px`;
			return;
		}
		const frame = host.frameOf(value.key);
		if (!frame) {
			dropLine.hidden = true;
			return;
		}
		const rect = frame.getBoundingClientRect();
		const content = firstLineRect(frame);
		dropLine.hidden = false;
		const standing = value.mode === 'Left' || value.mode === 'Right' || value.across === true;
		dropLine.classList.toggle('drop-line-side', standing);
		if (standing) {
			const before = value.mode === 'Left' || value.mode === 'Before';
			dropLine.style.left = `${before ? rect.left - 6 : rect.right + 3}px`;
			dropLine.style.top = `${rect.top}px`;
			dropLine.style.width = '3px';
			dropLine.style.height = `${Math.max(24, rect.height)}px`;
			const clip = visibleRect(frame);
			const cutTop = Math.max(0, clip.top - rect.top);
			const cutBottom = Math.max(0, rect.top + Math.max(24, rect.height) - clip.bottom);
			dropLine.style.clipPath = cutTop || cutBottom ? `inset(${cutTop}px 0 ${cutBottom}px 0)` : '';
			if (!value.across) frame.classList.add('oi-drop-into');
			return;
		}
		dropLine.style.height = '';
		dropLine.style.clipPath = '';
		let left = rect.left;
		let top = value.mode === 'Before' ? rect.top - 4 : rect.bottom + 3;
		if (value.mode === 'Into' || value.mode === 'First') {
			frame.classList.add('oi-drop-into');
			left = rect.left + 24;
			top = value.mode === 'First' ? content.bottom + 3 : rect.bottom - 6;
		}
		dropLine.style.left = `${left}px`;
		dropLine.style.width = `${Math.max(48, rect.right - left)}px`;
		dropLine.style.top = `${top}px`;
		// a line for a block scrolled under the tab bar would be drawn over it
		const clip = visibleRect(frame);
		dropLine.hidden = top < clip.top - 2 || top > clip.bottom;
	};

	/** The zoom a Board's area has when it shrinks to fit its column. */
	const zoomOf = (area: HTMLElement): number => Number.parseFloat(area.style.zoom || '1') || 1;

	const moveGhost = (x: number, y: number): void => {
		if (ghost) ghost.style.transform = `translate(${x + 14}px, ${y + 10}px)`;
		// on its Board, the block itself moves (the Board may be shrunk to fit: its zoom scales the move)
		const frame = dragKey ? host.frameOf(dragKey) : undefined;
		if (!frame) return;
		const moving = drop?.mode === 'Move';
		const board = dragKey ? freeBoardOf(dragKey) : undefined;
		const zoom = moving ? zoomOf(board?.area ?? frame) : 1;
		const was = frame.style.translate;
		frame.style.translate = moving ? `${(x - start.x) / zoom}px ${(y - start.y) / zoom}px` : '';
		if (ghost) ghost.hidden = moving;
		frame.classList.toggle('oi-board-moving', moving);
		// arrows to it and blocks next to it follow, once a frame; the Board holds still meanwhile (data-oi-hold),
		// so the block stays under the pointer
		if (board && (moving || was !== '')) {
			if (moving) board.area.dataset.oiHold = '';
			else delete board.area.dataset.oiHold;
			cancelAnimationFrame(layoutFrame);
			layoutFrame = requestAnimationFrame(() => board.area.dispatchEvent(new CustomEvent(boardLayoutEvent)));
		}
	};

	const autoScroll = (): void => {
		scrollFrame = 0;
		if (!dragging || !view) return;
		const rect = view.getBoundingClientRect();
		const edge = 56;
		let step = 0;
		if (last.y < rect.top + edge) step = -Math.min(18, (rect.top + edge - last.y) / 3);
		else if (last.y > rect.bottom - edge) step = Math.min(18, (last.y - rect.bottom + edge) / 3);
		if (step !== 0) {
			view.scrollBy(0, step);
			showDrop(target(last.x, last.y));
		}
		scrollFrame = requestAnimationFrame(autoScroll);
	};

	const begin = (): void => {
		dragging = true;
		box.hidden = true;
		const frame = dragKey ? host.frameOf(dragKey) : undefined;
		frame?.classList.add('oi-dragging');
		document.body.classList.add('dragging');
		// what follows the pointer: what a block handed over (a plot's line), or a copy of the block
		let shown: HTMLElement | undefined = carry?.ghost;
		if (!shown && frame) {
			shown = frame.cloneNode(true) as HTMLElement;
			shown.classList.remove('oi-dragging');
			shown.removeAttribute('data-oi-key');
			shown.style.translate = '';
			for (const element of shown.querySelectorAll('[data-oi-key]')) element.removeAttribute('data-oi-key');
		}
		if (shown) {
			ghost = document.createElement('div');
			ghost.className = 'drag-ghost';
			ghost.setAttribute('aria-hidden', 'true');
			if (frame && !carry) ghost.style.width = `${Math.min(frame.getBoundingClientRect().width, 460)}px`;
			ghost.append(shown);
			document.getElementById('layer')!.append(ghost);
		}
		gutter.classList.add('gutter-dragging');
		scrollFrame = requestAnimationFrame(autoScroll);
	};

	/**
	 * A press on a block that may become a drag: past 5px it picks the block up; `onClick` runs when it
	 * stays put (the block menu for ⋮⋮). Listens on the window, so it works from anywhere on the page.
	 */
	const beginPress = (key: string, event: PointerEvent, onClick?: (event: PointerEvent) => void): void => {
		option.session.close();
		press = { key, pointerId: event.pointerId, touch: event.pointerType === 'touch', onClick };
		dragKey = key;
		dragging = false;
		start = { x: event.clientX, y: event.clientY };
		last = start;
		window.addEventListener('pointermove', onPressMove, true);
		window.addEventListener('pointerup', finish, true);
		window.addEventListener('pointercancel', finish, true);
	};
	const onPressMove = (event: PointerEvent): void => {
		if (!press || event.pointerId !== press.pointerId) return;
		last = { x: event.clientX, y: event.clientY };
		if (!dragging && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) begin();
		if (!dragging) return;
		event.preventDefault();
		// where it drops first: on its Board, the block itself follows
		showDrop(target(event.clientX, event.clientY));
		moveGhost(event.clientX, event.clientY);
	};

	const finish = (event: PointerEvent): void => {
		if (!press || event.pointerId !== press.pointerId) return;
		const { key, onClick } = press;
		press = undefined;
		window.removeEventListener('pointermove', onPressMove, true);
		window.removeEventListener('pointerup', finish, true);
		window.removeEventListener('pointercancel', finish, true);
		if (carry) {
			finishCarry(event, carry);
			return;
		}
		const dragFrame = host.frameOf(key);
		const frameRect = dragFrame?.getBoundingClientRect();
		const moved = dragFrame !== undefined && dragFrame.style.translate !== '';
		cancelAnimationFrame(layoutFrame);
		if (dragFrame) {
			dragFrame.style.translate = '';
			dragFrame.classList.remove('oi-board-moving');
		}
		dragKey = undefined;
		cancelAnimationFrame(scrollFrame);
		host.frameOf(key)?.classList.remove('oi-dragging');
		document.body.classList.remove('dragging');
		gutter.classList.remove('gutter-dragging');
		ghost?.remove();
		ghost = undefined;
		const place = drop;
		showDrop(undefined);
		// once the drop is in (or nothing was dropped), the Board settles and its arrows go where the block is
		const board = freeBoardOf(key)?.area;
		const movedOn = board && (moved || board.dataset.oiHold !== undefined) ? board : undefined;
		if (movedOn) {
			delete movedOn.dataset.oiHold;
			requestAnimationFrame(() => movedOn.dispatchEvent(new CustomEvent(boardLayoutEvent)));
		}
		if (!dragging) {
			if (event.type !== 'pointercancel') onClick?.(event);
			return;
		}
		dragging = false;
		// the click that ends a drag is not a click on the block
		swallowClick = true;
		window.setTimeout(() => (swallowClick = false), 0);
		const model = option.model();
		if (!model || !place || event.type === 'pointercancel') return;
		try {
			if (place.mode === 'Move') {
				const board = freeBoardOf(key);
				const zoom = board ? zoomOf(board.area) : 1;
				if (model.parentOf(key)?.type === 'Arrow' && board && frameRect) {
					// text on an arrow dropped on the Board: free text where it was let go
					const areaRect = board.area.getBoundingClientRect();
					const shiftX = Number(board.area.dataset.oiShiftX ?? 0);
					const shiftY = Number(board.area.dataset.oiShiftY ?? 0);
					const x = Math.round(((frameRect.left - areaRect.left) / zoom + shiftX) * 10) / 10;
					const y = Math.round(((frameRect.top - areaRect.top) / zoom + shiftY) * 10) / 10;
					model.transact(() => {
						model.move(key, board.key === '' ? null : board.key, model.get(board.key)?.childList.at(-1)?.key ?? model.document.itemList.at(-1)?.key ?? null);
						for (const name of ['Side', 'At']) model.setProperty(key, name, undefined);
						model.setProperty(key, 'X', x);
						model.setProperty(key, 'Y', y);
					});
					return;
				}
				moveOnBoard(model, key, (event.clientX - start.x) / zoom, (event.clientY - start.y) / zoom);
				return;
			}
			if (place.mode === 'Cell') {
				const copy = event.ctrlKey || event.metaKey;
				model.transact(() => {
					if (dropOnCell(place, copy) && !copy) model.delete(key);
				});
				return;
			}
			if (place.mode === 'Left' || place.mode === 'Right') {
				const from = model.parentOf(key)?.key;
				model.transact(() => {
					placeBeside(model, key, place.key, place.mode as 'Left' | 'Right');
					tidyColumn(model, from);
					tidyPlace(model, key, (type) => fixedType(type), fixedType(rootLayout().type));
				});
				option.session.select(key);
				return;
			}
			const from = model.parentOf(key)?.key;
			model.transact(() => {
				const slot = slotOf(model, place);
				if (slot.afterKey !== key) model.move(key, slot.parentKey, slot.afterKey);
				// a column dropped outside a grid gives up its blocks; the grid it left may be one column now
				if (model.get(key)?.type === 'Column' && model.parentOf(key)?.type !== 'Grid') spreadColumn(model, key);
				tidyColumn(model, from);
				tidyGrid(model, from);
				tidyPlace(model, key, (type) => fixedType(type), fixedType(rootLayout().type));
			});
			option.session.select(key);
			host.frameOf(key)?.scrollIntoView({ block: 'nearest' });
		} catch {
			// dropping a block into itself (or into a block that can't hold blocks) changes nothing
		}
	};

	/**
	 * A drag handed over from inside a block (`RenderContext.dragOut`: a plot's line pulled out of its list):
	 * the same drop places as a block moved, the new blocks put there and taken out of the block in one undo
	 * step. It can't move on a Board by X and Y (it isn't on one yet): over one it drops between its blocks.
	 */
	const startCarry = (drag: DragOut): boolean => {
		const model = option.model();
		if (!model || press || dragKey) return false;
		let nodeList: BlockNode[];
		try {
			nodeList = model.parseFragment(drag.source);
		} catch {
			return false;
		}
		if (nodeList.length === 0) return false;
		option.session.close();
		carry = { nodeList, take: () => drag.take(), ghost: drag.ghost, inline: drag.inline, grid: drag.grid ?? cellGridOf(nodeList) };
		const event = drag.event;
		press = { key: '', pointerId: event.pointerId, touch: event.pointerType === 'touch', onClick: undefined };
		start = { x: event.clientX, y: event.clientY };
		last = start;
		window.addEventListener('pointermove', onPressMove, true);
		window.addEventListener('pointerup', finish, true);
		window.addEventListener('pointercancel', finish, true);
		begin();
		showDrop(target(start.x, start.y));
		moveGhost(start.x, start.y);
		return true;
	};
	host.setDragOut(startCarry);

	/**
	 * Hands the cell what was let go on it (`dropTextEvent`); true when the block took it and what it came from is
	 * still to be taken out (not when the block moved the cells itself, inside one table).
	 */
	const dropOnCell = (place: Drop, copy: boolean): boolean => {
		if (!place.cell || !place.grid) return false;
		const detail: DropText = { grid: place.grid, copy };
		const event = new CustomEvent<DropText>(dropTextEvent, { detail, bubbles: true, cancelable: true });
		place.cell.dispatchEvent(event);
		return event.defaultPrevented && !detail.handled;
	};

	const finishCarry = (event: PointerEvent, handed: NonNullable<typeof carry>): void => {
		carry = undefined;
		dragging = false;
		cancelAnimationFrame(scrollFrame);
		document.body.classList.remove('dragging');
		gutter.classList.remove('gutter-dragging');
		ghost?.remove();
		ghost = undefined;
		const place = drop;
		showDrop(undefined);
		swallowClick = true;
		window.setTimeout(() => (swallowClick = false), 0);
		const model = option.model();
		if (!model || !place || place.mode === 'Move' || event.type === 'pointercancel') return;
		// Ctrl held: what it came from keeps it (a copy)
		const copy = event.ctrlKey || event.metaKey;
		// onto a cell: it fills it; what it came from is taken out (cells cleared), unless Ctrl copies
		if (place.mode === 'Cell') {
			model.transact(() => {
				if (dropOnCell(place, copy) && !copy) handed.take();
			});
			return;
		}
		// into a paragraph's text: it goes in there ({Chem: …}), in one undo step with what the block takes out
		if (place.mode === 'Inline' && handed.inline !== undefined && place.offset !== undefined) {
			const inline = handed.inline;
			const offset = place.offset;
			try {
				model.transact(() => {
					const body = model.get(place.key)?.body ?? '';
					const before = body.slice(0, offset);
					const after = body.slice(offset);
					// a space between it and a word it would touch
					model.setBody(place.key, `${before}${/\S$/.test(before) ? ' ' : ''}${inline}${/^\S/.test(after) ? ' ' : ''}${after}`);
					if (!copy) handed.take();
				});
			} catch {
				return;
			}
			option.session.select(place.key);
			return;
		}
		let firstKey: string | undefined;
		try {
			model.transact(() => {
				// beside a block (Left, Right): in after it, then into a column with it
				const beside = place.mode === 'Left' || place.mode === 'Right';
				const slot = beside ? { parentKey: model.placeOf(place.key).parentKey, afterKey: place.key } : slotOf(model, place);
				const { parentKey } = slot;
				let { afterKey } = slot;
				for (const node of handed.nodeList) {
					afterKey = model.insert(parentKey, afterKey, node);
					firstKey ??= afterKey;
				}
				if (!firstKey) return;
				if (beside) placeBeside(model, firstKey, place.key, place.mode as 'Left' | 'Right');
				tidyPlace(model, firstKey, (type) => fixedType(type), fixedType(rootLayout().type));
				if (!copy) handed.take();
			});
		} catch {
			return;
		}
		if (firstKey) option.session.select(firstKey);
	};

	handle.addEventListener('pointerdown', (event) => {
		if (!hoverKey || event.button !== 0) return;
		event.preventDefault();
		const key = hoverKey;
		beginPress(key, event, (up) => option.onMenu(key, up.clientX, up.clientY + 8));
	});
	handle.addEventListener('keydown', (event) => {
		if ((event.key === 'Enter' || event.key === ' ') && hoverKey) {
			event.preventDefault();
			const rect = handle.getBoundingClientRect();
			option.onMenu(hoverKey, rect.left, rect.bottom + 4);
		}
	});

	// Alt + drag: a block from anywhere on it, taken before the block's own handlers see the press (capture), so no
	// block has to give way to Alt itself (a plot doesn't pan); a part that uses Alt + drag itself (a calendar copies
	// events with it, a plot moves a line) keeps it there (data-oi-own-alt)
	host.root.addEventListener(
		'pointerdown',
		(event) => {
			if (!event.altKey || option.readOnly() || event.button !== 0 || press || event.pointerType === 'touch') return;
			const element = event.target as Element;
			if (element.closest('[data-oi-own-alt]')) return;
			const inner = host.keyAt(element);
			const key = altKey ?? (inner ? climb(inner, altLevel) : undefined);
			if (!key) return;
			event.preventDefault();
			event.stopPropagation();
			altUsed = true;
			// Alt + click: the block is selected
			beginPress(key, event, () => {
				swallowClick = true;
				window.setTimeout(() => (swallowClick = false), 0);
				option.session.select(key);
				showBox(key, true);
			});
		},
		true,
	);
	// a selected block, or a held finger: from anywhere on the block
	host.root.addEventListener('pointerdown', (event) => {
		if (option.readOnly() || event.button !== 0 || press) return;
		const element = event.target as Element;
		if (event.pointerType === 'touch') {
			// a part of a block whose rows a held finger drags itself (a plot's list of lines) keeps that
			if (!element.closest('[data-oi-own-drag]')) holdStart(event);
			return;
		}
		const selected = option.session.selected();
		const selectedFrame = selected ? host.frameOf(selected) : undefined;
		if (!selected || !selectedFrame?.hasAttribute('data-oi-selected') || !selectedFrame.contains(element)) return;
		if (element.closest('[data-oi-interactive], input, select, textarea, button, a[href], [data-oi-link]')) return;
		// a selected block is picked up as a whole: no text selection on the way
		event.preventDefault();
		beginPress(selected, event);
	});

	// a click that starts editing the hovered block: its own outline takes over
	host.root.addEventListener('click', () => window.setTimeout(() => {
		if (hoverKey && !dragKey && !altKey && !altHeld) showBox(hoverKey, false);
	}));

	// a block picks itself (a click on a table's empty part) or lets go (a cell picked in it): see selectBlockEvent
	host.root.addEventListener(selectBlockEvent, (event) => {
		const key = host.keyAt(event.target as Element);
		if (!key || option.readOnly()) return;
		if ((event as CustomEvent<boolean>).detail) {
			if (option.session.editingKey() !== undefined) option.session.close();
			option.session.select(key);
		} else if (option.session.selected() === key) option.session.select(undefined);
	});

	// ---- right-click and long-press menus
	host.root.addEventListener('contextmenu', (event) => {
		const key = host.keyAt(event.target as Element);
		if (!key || option.readOnly()) return;
		event.preventDefault();
		option.onMenu(key, event.clientX, event.clientY);
	});
	/** A finger held still lifts the block: then moving drags it, letting go opens its menu. */
	let hold: { key: string; x: number; y: number; pointerId: number; timer: number; lifted: boolean } | undefined;
	const holdStart = (event: PointerEvent): void => {
		const key = host.keyAt(event.target as Element);
		if (!key) return;
		const begun = { key, x: event.clientX, y: event.clientY, pointerId: event.pointerId, lifted: false, timer: 0 };
		begun.timer = window.setTimeout(() => {
			if (hold !== begun) return;
			begun.lifted = true;
			showBox(key, true);
			navigator.vibrate?.(10);
		}, 450);
		hold = begun;
	};
	host.root.addEventListener('pointermove', (event) => {
		if (!hold || event.pointerId !== hold.pointerId) return;
		const distance = Math.hypot(event.clientX - hold.x, event.clientY - hold.y);
		if (!hold.lifted) {
			// moving first: the page scrolls
			if (distance >= 8) {
				window.clearTimeout(hold.timer);
				hold = undefined;
			}
			return;
		}
		if (distance < 6) return;
		const { key, x, y } = hold;
		hold = undefined;
		const down = new PointerEvent('pointerdown', { pointerId: event.pointerId, pointerType: 'touch', clientX: x, clientY: y });
		beginPress(key, down);
		onPressMove(event);
	});
	const holdEnd = (event: PointerEvent): void => {
		if (!hold || event.pointerId !== hold.pointerId) return;
		window.clearTimeout(hold.timer);
		const { key, x, y, lifted } = hold;
		hold = undefined;
		if (!lifted || event.type === 'pointercancel') return;
		swallowClick = true;
		box.hidden = true;
		option.onMenu(key, x, y);
	};
	host.root.addEventListener('pointerup', holdEnd);
	host.root.addEventListener('pointercancel', holdEnd);
	// a lifted block holds the page still while the finger drags it
	document.addEventListener(
		'touchmove',
		(event) => {
			if (hold?.lifted || (press && dragging)) event.preventDefault();
		},
		{ passive: false },
	);
	host.root.addEventListener(
		'click',
		(event) => {
			if (!swallowClick) return;
			swallowClick = false;
			event.stopPropagation();
			event.preventDefault();
		},
		true,
	);
	// the blocks move under a still mouse (an undo, a picture loading, a theme or layout switched): the box
	// and the ⋮⋮ go to the block now under it, as after a scroll, instead of staying where the old one was
	let followFrame = 0;
	const reHit = (): void => {
		if (dragKey || press || option.readOnly()) return;
		const target = pointer ? document.elementFromPoint(pointer.x, pointer.y) : null;
		// on the ⋮⋮ (or on the way to it): it stays with its block, wherever that went
		if (hoverKey && pointer && target && (gutter.contains(target) || inCorridor(pointer.x, pointer.y))) {
			if (host.frameOf(hoverKey)) show(hoverKey);
			else hide();
			return;
		}
		const key = target && host.root.contains(target) ? host.keyAt(target) : undefined;
		// Alt still held: the box Alt shows (a part's, or the block's), not the plain one
		if (altHeld && target) {
			if (target.closest('[data-oi-own-alt]')) showOwnAlt(target);
			else showAlt(key);
			return;
		}
		if (key) show(key);
		else hide();
	};
	const follow = (): void => {
		if (followFrame || (box.hidden && gutter.hidden)) return;
		followFrame = requestAnimationFrame(() => {
			followFrame = 0;
			reHit();
		});
	};
	if (typeof MutationObserver === 'function') {
		new MutationObserver(follow).observe(host.root, { childList: true, subtree: true });
		// a theme or layout switched: everything moves, sliding a moment; the box comes back once it has settled
		let settleTimer: number | undefined;
		new MutationObserver((recordList) => {
			// a theme applied again as it was (a setting saved) moves nothing
			if (!recordList.some((record) => document.documentElement.getAttribute(record.attributeName!) !== record.oldValue)) return;
			if (box.hidden && gutter.hidden) return;
			box.hidden = true;
			gutter.hidden = true;
			window.clearTimeout(settleTimer);
			settleTimer = window.setTimeout(reHit, 380);
		}).observe(document.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ['data-oi-theme', 'data-oi-mode', 'data-oi-ribbon', 'data-oi-sidebar', 'data-oi-tab', 'data-oi-tree', 'data-oi-page'] });
	}
	if (typeof ResizeObserver === 'function') new ResizeObserver(follow).observe(host.root);
	return {
		hide,
		/** After the handle setting changed. */
		refresh: () => {
			if (hoverKey) show(hoverKey);
		},
		innerDrag,
	};
}

/** Where a drop puts a block: in which parent, after which block (null: first). Not for Left, Right, or Move. */
function slotOf(model: NoteModel, place: Drop): { parentKey: string | null; afterKey: string | null } {
	if (place.mode === 'Into') return { parentKey: place.key, afterKey: model.get(place.key)!.childList.at(-1)?.key ?? null };
	if (place.mode === 'First') return { parentKey: place.key, afterKey: null };
	const where = model.placeOf(place.key);
	return { parentKey: where.parentKey, afterKey: place.mode === 'Before' ? (where.index > 0 ? where.list[where.index - 1]!.key : null) : place.key };
}

/** Moves a block on a Board by (dx, dy) px: its X and Y, and the ends of an arrow that are points. */
function moveOnBoard(model: NoteModel, key: string, dx: number, dy: number): void {
	const node = model.get(key);
	if (!node || (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)) return;
	const round = (value: number): number => Math.round(value * 10) / 10;
	const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
	model.transact(() => {
		for (const [name, delta] of [['X', dx], ['Y', dy]] as const) if (node.property.has(name) || node.type !== 'Arrow') model.setProperty(key, name, round(number(node.property.get(name)) + delta));
		for (const name of ['From', 'To']) {
			const value = node.property.get(name);
			if (Array.isArray(value) && value.length === 2) model.setProperty(key, name, [round(number(value[0]) + dx), round(number(value[1]) + dy)]);
		}
	});
}

/** A block moved where blocks flow loses its place on a Board or an arrow (X, Y, Side, At…). */
function tidyPlace(model: NoteModel, key: string, fixed: (type: string) => boolean, rootFixed: boolean): void {
	const node = model.get(key);
	const parent = model.parentOf(key);
	if (!node || (parent ? fixed(parent.type) : rootFixed)) return;
	for (const name of placeKeyList) {
		const value = node.property.get(name);
		if (value === undefined) continue;
		// a place on a Board is one number (X: 120); a list is the block's own (a plot's range, X: [-6, 6])
		if ((name === 'X' || name === 'Y') && typeof value !== 'number') continue;
		model.setProperty(key, name, undefined);
	}
}

/**
 * Puts a block beside another: next to a column, a new column in its grid; next to any other block, a
 * new Grid in its place with the two in columns.
 */
function placeBeside(model: NoteModel, key: string, besideKey: string, side: 'Left' | 'Right'): void {
	const beside = model.get(besideKey)!;
	const place = model.placeOf(besideKey);
	if (beside.type === 'Column') {
		const afterKey = side === 'Right' ? besideKey : place.index > 0 ? place.list[place.index - 1]!.key : null;
		const columnKey = model.insert(place.parentKey, afterKey, model.parseFragment('Column:')[0]!);
		model.move(key, columnKey, null);
		return;
	}
	const gridKey = model.insert(place.parentKey, besideKey, model.parseFragment('Grid:\n\tColumn:\n\tColumn:')[0]!);
	const [first, second] = model.get(gridKey)!.childList.map((node) => node.key);
	model.move(besideKey, side === 'Right' ? first! : second!, null);
	model.move(key, side === 'Right' ? second! : first!, null);
}

/** After a block left a column: an empty column goes, and a grid down to one column becomes its blocks. */
function tidyColumn(model: NoteModel, columnKey: string | undefined): void {
	const column = columnKey ? model.get(columnKey) : undefined;
	if (!column || column.type !== 'Column' || column.childList.length > 0) return;
	const grid = model.parentOf(column.key);
	model.delete(column.key);
	tidyGrid(model, grid?.key);
}

/** A grid of one column becomes that column's blocks, in its place; an empty grid goes. */
function tidyGrid(model: NoteModel, gridKey: string | undefined): void {
	const grid = gridKey ? model.get(gridKey) : undefined;
	if (!grid || grid.type !== 'Grid' || grid.childList.length > 1) return;
	if (grid.childList.length === 1) spreadColumn(model, grid.childList[0]!.key, grid.key);
	model.delete(grid.key);
}

/** A column's blocks where the column (or `placeKey`) is, and the column goes. */
function spreadColumn(model: NoteModel, columnKey: string, placeKey = columnKey): void {
	const column = model.get(columnKey);
	if (!column) return;
	const place = model.placeOf(placeKey);
	let afterKey = placeKey;
	for (const child of [...column.childList]) {
		model.move(child.key, place.parentKey, afterKey);
		afterKey = child.key;
	}
	model.delete(columnKey);
}
