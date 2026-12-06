// A Board block in use: while its tools are on it, nothing on it moves by itself. Its places on screen are kept from the
// moment it is opened (`data-oi-open`: what its top left shows), with some room around to draw on; it grows at its right
// and bottom only. Put away, it is as big as what is on it again. Its bottom edge is dragged to make it taller (`Height`).

import type { RenderContext } from '@octaether/core-sdk';
import type { Point } from './arrow';
import { areaZoom, boardLayoutEvent } from './paper';
import type { Box } from './shape';

/** The room around what is on a Board in use, in em. */
const roomEm = 1.5;

/**
 * What an open Board shows, from what is on it (`box`, changed): first what it showed before, and some room; from then on
 * its top left stays, unless something is further up or left than that.
 */
export function openBox(area: HTMLElement, box: Box, available: number, spare: number, emPx: number): void {
	const room = roomEm * emPx;
	const kept = area.dataset.oiOpen?.split(' ').map(Number);
	const [left, top] = kept?.length === 2 ? [kept[0]!, kept[1]!] : [box.minX - spare, box.minY - room];
	const right = box.maxX;
	box.minX = box.minX < left ? box.minX - room : left;
	box.minY = box.minY < top ? box.minY - room : top;
	box.maxX = Math.max(box.minX + available, right > box.minX + available || available === 0 ? right + room : 0);
	box.maxY += 2 * room;
	area.dataset.oiOpen = `${box.minX} ${box.minY}`;
}

/** Opens a Board's area for its tools (or puts it away), what is on it staying where it is on screen. */
export function setOpen(area: HTMLElement, open: boolean): void {
	if ((area.dataset.oiOpen !== undefined) === open || !area.isConnected) {
		if (!open) {
			delete area.dataset.oiOpen;
			area.style.marginTop = '';
		}
		return;
	}
	const at = (): number => area.getBoundingClientRect().top - (Number(area.dataset.oiShiftY) || 0) * areaZoom(area);
	const before = at();
	if (open) area.dataset.oiOpen = '';
	else {
		delete area.dataset.oiOpen;
		area.style.marginTop = '';
	}
	area.parentElement?.querySelector(':scope > .oi-content > .oi-board-head > .oi-board-resize')?.toggleAttribute('data-oi-use', open);
	area.dispatchEvent(new CustomEvent(boardLayoutEvent));
	const by = at() - before;
	const scroller = area.closest<HTMLElement>('.view-content');
	if (scroller && Math.abs(by) > 0.5) scroller.scrollTop += by;
	// a note too short to scroll that far: the room above goes over what is above it instead
	const left = open ? at() - before : 0;
	if (left > 0.5) area.style.marginTop = `${(Number.parseFloat(getComputedStyle(area).marginTop) || 0) - left}px`;
}

/** A Board's bottom edge pressed (board.ts's strip): dragged, the Board is that tall, one step. */
export function dragTaller(handle: HTMLElement, event: PointerEvent, context: RenderContext): void {
		const area = handle.closest('.oi-frame')?.querySelector<HTMLElement>(':scope > .oi-board-area');
		if (!area) return;
		const from: Point = { x: event.clientX, y: event.clientY };
		const before = area.offsetHeight;
		let height = before;
		handle.setPointerCapture?.(event.pointerId);
		handle.dataset.oiHeld = '';
		const move = (moved: PointerEvent): void => {
			// the Board lays itself out that tall (it would put its own height back at the next change of anything in it)
			height = Math.max(48, Math.round(before + (moved.clientY - from.y) / areaZoom(area)));
			area.dataset.oiTall = String(height);
			area.dispatchEvent(new CustomEvent(boardLayoutEvent));
		};
		const up = (ended: PointerEvent): void => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', up);
			handle.removeEventListener('pointercancel', up);
			delete handle.dataset.oiHeld;
			const changed = ended.type !== 'pointercancel' && Math.abs(height - before) >= 2;
			if (changed) context.setProperty('Height', height);
			delete area.dataset.oiTall;
			if (!changed) area.dispatchEvent(new CustomEvent(boardLayoutEvent));
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', up);
		handle.addEventListener('pointercancel', up);
}
