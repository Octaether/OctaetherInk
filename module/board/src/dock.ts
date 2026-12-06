// Where the bar of tools is: along the bottom of the page, its top, or either side. Setting (`Board.Bar`) says which, or
// the theme (`Layout: {Bar: Left}`); its grip is dragged to another side, which is Setting's from then on. It keeps clear
// of what else floats there: the Dock theme's ribbon, the status bar, the canvas's zoom and map.

import { t } from '@octaether/core-sdk';

export type DockSide = 'Bottom' | 'Top' | 'Left' | 'Right';
const isSide = (value: unknown): value is DockSide => value === 'Bottom' || value === 'Top' || value === 'Left' || value === 'Right';
/** The side the bar is at: yours, or the theme's. */
export const dockOf = (own: unknown): DockSide => {
	const theme = document.documentElement.dataset.oiBar;
	return isSide(own) ? own : isSide(theme) ? theme : 'Bottom';
};

const gripIcon = '<svg width="10" height="18" viewBox="0 0 10 18" fill="currentColor" aria-hidden="true"><circle cx="3" cy="5" r="1.1"/><circle cx="7" cy="5" r="1.1"/><circle cx="3" cy="9" r="1.1"/><circle cx="7" cy="9" r="1.1"/><circle cx="3" cy="13" r="1.1"/><circle cx="7" cy="13" r="1.1"/></svg>';
export const gripHtml = (): string => `<span class="oi-tool-grip" title="${t('Drag the bar to another side of the page')}">${gripIcon}</span>`;

const upright = ':is([data-dock="Left"], [data-dock="Right"])';
export const dockStyle = `
.oi-tool-bar[data-dock="Top"] { flex-direction: column-reverse; }
.oi-tool-bar[data-dock="Left"] { flex-direction: row-reverse; }
.oi-tool-bar[data-dock="Right"] { flex-direction: row; }
/* at a side both rows stand: their buttons one under another (a vertical line of writing, so a row too long for the page wraps into a second one beside it and is as wide as both) */
.oi-tool-bar${upright} :is(.oi-tool-row, .oi-tool-option, .oi-draw-bar, .oi-draw-tool, .oi-draw-element) { writing-mode: vertical-lr; max-height: var(--oi-tool-long); }
.oi-tool-bar[data-dock="Right"] :is(.oi-tool-row, .oi-tool-option, .oi-draw-bar, .oi-draw-tool, .oi-draw-element) { writing-mode: vertical-rl; }
.oi-tool-bar${upright} :is(button, input, label, .oi-tool-hint, .oi-tool-grip) { writing-mode: horizontal-tb; }
.oi-tool-bar${upright} .oi-tool-option { align-content: center; }
.oi-tool-bar${upright} .oi-tool-hint { max-width: 11em; line-height: 1.4; }
.oi-tool-bar${upright} .oi-tool-gap { width: 20px; height: 1px; margin: 4px 0; }
.oi-tool-bar${upright} .oi-draw-bar :is(.oi-draw-tool, .oi-draw-element) { flex-wrap: wrap; justify-content: center; margin: 0; padding: 0; border: 0; }
.oi-tool-bar${upright} .oi-draw-bar hr { width: 20px; height: 1px; margin: 4px 0; }
.oi-tool-grip { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 32px; color: var(--oi-color-text-muted); opacity: 0.7; cursor: grab; touch-action: none; }
.oi-tool-grip:hover { opacity: 1; }
.oi-tool-bar${upright} .oi-tool-grip { width: 32px; height: 16px; }
.oi-tool-bar${upright} .oi-tool-grip > svg { rotate: 90deg; }
.oi-tool-bar[data-oi-held] { transition: none; opacity: 0.92; z-index: 49; }
.oi-tool-bar[data-oi-held] .oi-tool-grip { cursor: grabbing; }
.oi-tool-dock { position: fixed; z-index: 44; box-sizing: border-box; border-radius: 10px; background: color-mix(in srgb, var(--oi-color-accent) 5%, transparent); border: 1.5px dashed color-mix(in srgb, var(--oi-color-accent) 45%, transparent); pointer-events: none; transition: background 0.12s, border-color 0.12s; }
.oi-tool-dock[data-oi-now] { background: color-mix(in srgb, var(--oi-color-accent) 20%, transparent); border-color: var(--oi-color-accent); }
`;

const obstacleSelector = '.ribbon, .status-bar, .oi-view-bar, .oi-canvas-map:not([hidden]), [data-oi-canvas] > .note-head';

/** The part of the window the page is in. */
const portOf = (page: HTMLElement): DOMRect => {
	const rect = (page.closest('.view-content') ?? page).getBoundingClientRect();
	const left = Math.max(0, rect.left);
	const top = Math.max(0, rect.top);
	return new DOMRect(left, top, Math.min(innerWidth, rect.right) - left, Math.min(innerHeight, rect.bottom) - top);
};

/** Puts the bar at its side of the page, clear of what floats there. */
export function placeDock(bar: HTMLElement, page: HTMLElement, side: DockSide): void {
	const port = portOf(page);
	const standing = side === 'Left' || side === 'Right';
	bar.dataset.dock = side;
	bar.style.maxWidth = standing ? '' : `${Math.round(Math.min(innerWidth - 16, Math.max(360, port.width - 16)))}px`;
	bar.style.setProperty('--oi-tool-long', `${Math.round(Math.max(240, port.height - 24))}px`);
	let width = bar.offsetWidth;
	const height = bar.offsetHeight;
	const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(Math.max(low, high), value));
	let standingTop: number | undefined;
	let obstacleList = [...document.querySelectorAll<HTMLElement>(obstacleSelector)].map((element) => element.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0 && rect.height < innerHeight * 0.7 && (!standing || rect.width < innerWidth * 0.7));
	if (standing) {
		// what is in a corner at that side (the note's name, the canvas's zoom and map) is gone below or above, when there is room there
		const center = port.top + port.height / 2;
		const reach = width + 24;
		const near = obstacleList.filter((rect) => (side === 'Left' ? rect.left < port.left + reach : rect.right > port.right - reach) && (rect.bottom < center || rect.top > center));
		const top = Math.max(port.top + 8, ...near.filter((rect) => rect.bottom < center).map((rect) => rect.bottom + 8));
		const bottom = Math.min(port.bottom - 8, ...near.filter((rect) => rect.top > center).map((rect) => rect.top - 8));
		if (bottom - top >= 400) {
			bar.style.setProperty('--oi-tool-long', `${Math.round(bottom - top)}px`);
			width = bar.offsetWidth;
			standingTop = clamp((top + bottom) / 2 - bar.offsetHeight / 2, top, bottom - bar.offsetHeight);
			obstacleList = obstacleList.filter((rect) => !near.includes(rect));
		}
	}
	let middle = standing ? (standingTop ?? clamp(port.top + port.height / 2 - height / 2, port.top + 8, innerHeight - height - 8)) : clamp(port.left + port.width / 2 - width / 2, 8, innerWidth - width - 8);
	if (!standing) {
		// what is in a corner (the canvas's map, its name) is gone beside, when there is room there
		const near = obstacleList.filter((rect) => (side === 'Bottom' ? rect.bottom > port.bottom - height - 20 : rect.top < port.top + height + 20));
		const center = port.left + port.width / 2;
		const corner = near.filter((rect) => rect.left > center || rect.right < center);
		const left = Math.max(port.left + 8, ...corner.filter((rect) => rect.right < center).map((rect) => rect.right + 8));
		const right = Math.min(port.right - 8, ...corner.filter((rect) => rect.left > center).map((rect) => rect.left - 8));
		if (right - left >= Math.min(width, 560)) {
			if (width > right - left) {
				bar.style.maxWidth = `${Math.round(right - left)}px`;
				width = bar.offsetWidth;
			}
			middle = clamp(center - width / 2, left, right - width);
			obstacleList = obstacleList.filter((rect) => !corner.includes(rect));
		}
	}
	let edge = 14;
	// pushed in from the edge past anything in the way
	const tall = bar.offsetHeight;
	const rectAt = (): DOMRect => (side === 'Bottom' ? new DOMRect(middle, port.bottom - edge - tall, width, tall) : side === 'Top' ? new DOMRect(middle, port.top + edge, width, tall) : side === 'Left' ? new DOMRect(port.left + edge, middle, width, height) : new DOMRect(port.right - edge - width, middle, width, height));
	for (let count = 0; count < 4; count++) {
		const own = rectAt();
		const other = obstacleList.find((rect) => rect.left < own.right + 6 && rect.right > own.left - 6 && rect.top < own.bottom + 6 && rect.bottom > own.top - 6);
		if (!other) break;
		const next = side === 'Bottom' ? port.bottom - other.top + 10 : side === 'Top' ? other.bottom - port.top + 10 : side === 'Left' ? other.right - port.left + 10 : port.right - other.left + 10;
		if (next <= edge || next > 260) break;
		edge = next;
	}
	// held by the edge it is at, so it grows away from it
	Object.assign(bar.style, { left: 'auto', top: 'auto', right: 'auto', bottom: 'auto', transform: 'none' });
	if (side === 'Bottom') Object.assign(bar.style, { left: `${Math.round(middle)}px`, bottom: `${Math.round(innerHeight - port.bottom + edge)}px` });
	else if (side === 'Top') Object.assign(bar.style, { left: `${Math.round(middle)}px`, top: `${Math.round(port.top + edge)}px` });
	else if (side === 'Left') Object.assign(bar.style, { top: `${Math.round(middle)}px`, left: `${Math.round(port.left + edge)}px` });
	else Object.assign(bar.style, { top: `${Math.round(middle)}px`, right: `${Math.round(innerWidth - port.right + edge)}px` });
}

/** How far a point is from a rect (0: in it). */
const farFrom = (rect: DOMRect, x: number, y: number): number => Math.hypot(Math.max(rect.left - x, 0, x - rect.right), Math.max(rect.top - y, 0, y - rect.bottom));

/**
 * The grip dragged: the four places the bar can go to show, as big as it would be there. It stands or lies as it would in
 * the one it is nearest to, right away, and goes there when it is let go (also when the window loses the pointer). `done`
 * gets that side.
 */
export function dragDock(event: PointerEvent, bar: HTMLElement, page: HTMLElement, from: DockSide, done: (side: DockSide) => void): void {
	const sideList: readonly DockSide[] = ['Bottom', 'Top', 'Left', 'Right'];
	const rectOf = new Map<DockSide, DOMRect>();
	const stripOf = new Map<DockSide, HTMLElement>();
	const last = { x: event.clientX, y: event.clientY };
	let side = from;
	let moved = false;
	/** The bar as it is at the nearest side, its grip under the pointer. */
	const follow = (): void => {
		Object.assign(bar.style, { left: '0px', top: '0px', right: 'auto', bottom: 'auto' });
		const own = bar.getBoundingClientRect();
		const grip = bar.querySelector('.oi-tool-grip')!.getBoundingClientRect();
		Object.assign(bar.style, { left: `${last.x - grip.width / 2 - (grip.left - own.left)}px`, top: `${last.y - grip.height / 2 - (grip.top - own.top)}px` });
	};
	const begin = (): void => {
		moved = true;
		// the tools' row alone: how many options there are changes
		const row = bar.querySelector<HTMLElement>('.oi-tool-row') ?? bar;
		for (const item of sideList) {
			placeDock(bar, page, item);
			const rect = row.getBoundingClientRect();
			rectOf.set(item, rect);
			const strip = document.createElement('div');
			strip.className = 'oi-tool-dock';
			strip.dataset.side = item;
			Object.assign(strip.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
			stripOf.set(item, strip);
			document.body.append(strip);
		}
		bar.dataset.oiHeld = '';
		turn(from);
	};
	const turn = (next: DockSide): void => {
		side = next;
		placeDock(bar, page, side);
		for (const [item, strip] of stripOf) strip.toggleAttribute('data-oi-now', item === side);
	};
	const move = (now: PointerEvent): void => {
		if (now.pointerId !== event.pointerId) return;
		// the button was let go where the window couldn't hear it
		if (now.buttons === 0) {
			end(side);
			return;
		}
		now.preventDefault();
		last.x = now.clientX;
		last.y = now.clientY;
		if (!moved && Math.hypot(last.x - event.clientX, last.y - event.clientY) < 5) return;
		if (!moved) begin();
		const near = sideList.reduce((best, item) => (farFrom(rectOf.get(item)!, last.x, last.y) < farFrom(rectOf.get(best)!, last.x, last.y) ? item : best), side);
		// (a little nearer isn't enough: it would flip back and forth half way)
		if (near !== side && farFrom(rectOf.get(near)!, last.x, last.y) < farFrom(rectOf.get(side)!, last.x, last.y) - 24) turn(near);
		follow();
	};
	const up = (now: PointerEvent): void => {
		if (now.pointerId === event.pointerId) end(now.type === 'pointercancel' ? from : side);
	};
	const leave = (): void => end(side);
	const key = (now: KeyboardEvent): void => {
		if (now.key !== 'Escape') return;
		now.preventDefault();
		now.stopPropagation();
		end(from);
	};
	// on the window, and over when it loses the pointer or the focus: nothing is left behind
	const end = (to: DockSide): void => {
		window.removeEventListener('pointermove', move, true);
		window.removeEventListener('pointerup', up, true);
		window.removeEventListener('pointercancel', up, true);
		window.removeEventListener('blur', leave);
		window.removeEventListener('keydown', key, true);
		document.removeEventListener('visibilitychange', leave);
		for (const strip of stripOf.values()) strip.remove();
		delete bar.dataset.oiHeld;
		done(moved ? to : from);
	};
	window.addEventListener('pointermove', move, true);
	window.addEventListener('pointerup', up, true);
	window.addEventListener('pointercancel', up, true);
	window.addEventListener('blur', leave);
	window.addEventListener('keydown', key, true);
	document.addEventListener('visibilitychange', leave);
}
