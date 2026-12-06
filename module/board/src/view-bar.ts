// The small bar at the bottom right of a canvas and of pages: Page setup, then how big it is seen (and a canvas's map,
// the pages' list). And what moves either about: the middle button held, the right one (held and dragged; only clicked,
// the menu as ever), or Space and a drag.

import { t } from '@octaether/core-sdk';
import { setupButton } from './kit';

export const viewBarStyle = `
.oi-view-bar { position: absolute; right: 14px; bottom: 34px; z-index: 7; display: flex; align-items: center; padding: 3px; background: var(--oi-color-background); color: var(--oi-color-text); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 10px); box-shadow: 0 4px 14px rgb(0 0 0 / 0.1); font: 12px/1 var(--oi-font-ui, var(--oi-font-body)); user-select: none; -webkit-user-select: none; }
.oi-view-bar button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 28px; height: 28px; padding: 0 6px; border: 0; border-radius: var(--oi-radius-control, 6px); background: none; color: inherit; font: inherit; white-space: nowrap; cursor: pointer; font-variant-numeric: tabular-nums; }
.oi-view-bar button:hover { background: var(--oi-color-surface1, rgb(127 127 127 / 0.12)); }
.oi-view-bar button:focus-visible { outline: 2px solid var(--oi-color-accent); outline-offset: -2px; }
.oi-view-bar button[aria-pressed="true"] { color: var(--oi-color-accent); }
.oi-view-bar [data-zoom="Reset"] { min-width: 46px; }
.oi-view-bar .oi-board-setup { margin-inline-end: 4px; padding-inline: 8px; }
.oi-view-bar .oi-board-setup::after { content: ""; width: 1px; height: 16px; margin-inline: 6px -10px; background: var(--oi-color-border); }
.oi-read-only ~ .oi-view-bar .oi-board-setup { display: none; }
[data-oi-panning], [data-oi-panning] * { cursor: grabbing !important; }
@media (max-width: 760px) { .oi-view-bar .oi-board-setup > span { display: none; } }
@media print { .oi-view-bar { display: none !important; } }
`;

const icon = (path: string): string => `<svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
export const viewIcon = {
	fit: icon('<path d="M3 6.5V3h3.5M11.5 3H15v3.5M15 11.5V15h-3.5M6.5 15H3v-3.5"/>'),
	map: icon('<rect x="2.5" y="3.5" width="13" height="11" rx="1.5"/><rect x="8.5" y="8" width="5" height="4.5" rx="0.5" fill="currentColor"/>'),
	list: icon('<rect x="2.5" y="2.5" width="13" height="13" rx="1.5"/><path d="M11 2.5v13M13 6h.5M13 9h.5M13 12h.5"/>'),
};

/** The bar, `own` its last buttons; each button is named by `data-zoom`. */
export function viewBar(own: readonly { name: string; title: string; icon: string }[]): { element: HTMLElement; button(name: string): HTMLElement; percent(scale: number): void; setup: HTMLElement } {
	const element = document.createElement('div');
	element.className = 'oi-view-bar';
	element.dataset.oiToolUi = '';
	element.dataset.oiInteractive = '';
	element.setAttribute('role', 'group');
	element.setAttribute('aria-label', t('Zoom'));
	const button = (name: string, title: string, inner: string): string => `<button type="button" data-zoom="${name}" title="${title}" aria-label="${title}">${inner}</button>`;
	element.innerHTML = button('Out', t('Zoom out'), '−') + button('Reset', t('Back to 100%'), '100%') + button('In', t('Zoom in'), '+') + own.map((item) => button(item.name, item.title, item.icon)).join('');
	const setup = setupButton(null);
	element.prepend(setup);
	const find = (name: string): HTMLElement => element.querySelector<HTMLElement>(`[data-zoom="${name}"]`)!;
	return { element, setup, button: find, percent: (scale) => void (find('Reset').textContent = `${Math.round(scale * 100)}%`) };
}

export const typingIn = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** How far a wheel's turn zooms: a notch is a fifth; a pinch on a trackpad (small steps with Ctrl) goes as the fingers do. */
export function wheelZoom(event: WheelEvent): number {
	const turn = event.deltaY * (event.deltaMode === 1 ? 32 : 1);
	return Math.exp(-turn / (Math.abs(turn) >= 50 ? 550 : 160));
}

/** Holds `port` by the mouse: `start` begins a drag and gives what moves by as much as the pointer did. Returns the way to stop. */
export function holdToMove(port: HTMLElement, start: () => (dx: number, dy: number) => void, end?: () => void): () => void {
	let space = false;
	let held: { id: number; button: number; x: number; y: number; move?: (dx: number, dy: number) => void } | undefined;
	/** The right button dragged: no menu where it is let go. */
	let dragged = false;
	const begin = (): void => {
		held!.move = start();
		port.dataset.oiPanning = '';
	};
	// before the tools hear of it (they listen on the window too, and are there later than the page)
	const onDown = (event: PointerEvent): void => {
		const target = event.target as Element | null;
		dragged = false;
		if (!target || held || event.pointerType === 'touch' || !port.contains(target) || target.closest('[data-oi-tool-ui]')) return;
		const now = event.button === 1 || (event.button === 0 && space);
		if (!now && event.button !== 2) return;
		held = { id: event.pointerId, button: event.button, x: event.clientX, y: event.clientY };
		if (!now) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		begin();
	};
	const onMove = (event: PointerEvent): void => {
		if (held?.id !== event.pointerId) return;
		const dx = event.clientX - held.x;
		const dy = event.clientY - held.y;
		if (!held.move) {
			if (Math.hypot(dx, dy) <= 8) return;
			dragged = true;
			begin();
		}
		held.move!(dx, dy);
	};
	const onUp = (event: PointerEvent): void => {
		if (held?.id !== event.pointerId) return;
		const moved = held.move !== undefined;
		held = undefined;
		delete port.dataset.oiPanning;
		if (moved) end?.();
	};
	const onMenu = (event: MouseEvent): void => {
		if (!dragged) return;
		dragged = false;
		event.preventDefault();
		event.stopImmediatePropagation();
	};
	const setSpace = (next: boolean): void => {
		space = next;
		if (next) document.documentElement.dataset.oiSpace = '';
		else delete document.documentElement.dataset.oiSpace;
	};
	const onKeyDown = (event: KeyboardEvent): void => {
		if (event.code !== 'Space' || event.ctrlKey || event.metaKey || event.altKey || port.offsetParent === null || typingIn(event.target) || event.target instanceof HTMLButtonElement) return;
		// (another block's own keys, a video playing)
		if (event.target !== document.body && !port.contains(event.target as Node)) return;
		setSpace(true);
		event.preventDefault();
	};
	const onKeyUp = (event: KeyboardEvent): void => {
		if (event.code === 'Space' && space) setSpace(false);
	};
	const onBlur = (): void => setSpace(false);
	window.addEventListener('pointerdown', onDown, true);
	window.addEventListener('pointermove', onMove, true);
	window.addEventListener('pointerup', onUp, true);
	window.addEventListener('pointercancel', onUp, true);
	window.addEventListener('contextmenu', onMenu, true);
	window.addEventListener('keydown', onKeyDown);
	window.addEventListener('keyup', onKeyUp);
	window.addEventListener('blur', onBlur);
	return () => {
		onBlur();
		delete port.dataset.oiPanning;
		window.removeEventListener('pointerdown', onDown, true);
		window.removeEventListener('pointermove', onMove, true);
		window.removeEventListener('pointerup', onUp, true);
		window.removeEventListener('pointercancel', onUp, true);
		window.removeEventListener('contextmenu', onMenu, true);
		window.removeEventListener('keydown', onKeyDown);
		window.removeEventListener('keyup', onKeyUp);
		window.removeEventListener('blur', onBlur);
	};
}
