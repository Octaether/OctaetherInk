// A note in pages, moved and zoomed as paper on a desk. Ctrl + wheel, a pinch, or the bar's buttons zoom where the pointer
// is. As in a notes app, the window's width and the text's are stops the zoom holds at while it goes on (a little further
// and it goes past): nothing moves by itself afterwards, and at a stop the paper keeps to the middle, sideways too. Off
// them, narrower than the window, the paper stands in the middle; wider, it never leaves a gap at one side. It goes to
// either side by hand (a trackpad's sideways scroll, Shift + wheel, Space or the middle or right button and a drag, a finger,
// which it follows a little behind and which it goes on from only a short way, as paper on a desk), so its edge can be
// worked on in the middle of the window, and stays there; let go near its place, it is back in it. Up and down the
// page scrolls, as ever. The window is what the list of pages leaves of it, and paper that was as wide as it stays so when
// the window, a sidebar, or the list changes.
//
// The pages are laid out that much bigger (page.ts): what is on them stays sharp. The page around them gets room at both
// sides, so the browser scrolls it. How big, and how far aside, is kept for each note while the app is open.

import { installStyle, t } from '@octaether/core-sdk';
import type { Point } from './arrow';
import { canvasMoveEvent, canvasViewEvent } from './canvas';
import { pageListEvent, pageListMost, pageListRoom, pageListShown, togglePageList } from './page-list';
import { pageAt } from './paper';
import { holdToMove, typingIn, viewBar, viewBarStyle, viewIcon, wheelZoom } from './view-bar';

const pageViewStyle = `
.page[data-oi-pages] { width: 100%; margin-inline: calc(50cqw + var(--oi-page-side, 0px)) 0 !important; }
.page[data-oi-pages] > .oi-note::after { content: ""; position: absolute; top: 0; left: calc(100% + var(--oi-page-room, 0px) + 50cqw - 1px); width: 1px; height: 1px; }
/* a theme's sheet behind the note: the pages are the sheets, in its color when their paper has none of its own */
:root[data-oi-page="Sheet"] .page[data-oi-pages] { background: none !important; border-color: transparent !important; box-shadow: none !important; }
:root[data-oi-page="Sheet"] .page[data-oi-pages]::after { display: none !important; }
:root[data-oi-page="Sheet"] .page[data-oi-pages-clear] :is(.oi-board-pages:not([data-oi-roll]) > .oi-board-page, .oi-board-pages[data-oi-roll] > .oi-board-page > .oi-board-page):not([data-oi-document]) { background-color: var(--oi-board-paper-color, color-mix(in srgb, var(--oi-color-page, var(--oi-color-background)) max(var(--oi-glass-page, 100%), 82%), transparent)); }
[data-oi-pages-port] { touch-action: pan-y; }
@media print { .page[data-oi-pages] { width: auto; margin-inline: 0 !important; } .page[data-oi-pages] > .oi-note::after { content: none; } }
`;

const least = 0.25;
const most = 5;

/** What a layout knows of the pages. */
export interface PageLook {
	note: object;
	/** The text's width, the paper's as drawn, the widest page's (one sideways), and how many px one of the paper's own is. */
	column: number;
	paper: number;
	width: number;
	scale: number;
	readOnly: boolean;
	layout(): void;
}

interface State {
	look: PageLook;
	show(look: PageLook): void;
	stop(): void;
}

const stateMap = new WeakMap<HTMLElement, State>();
/** A note's paper: how big (1: as wide as the text), how far it is from the middle (px), and a width it keeps to as the window changes. */
interface PaperPlace {
	zoom: number;
	x: number;
	fit: 'Text' | 'Window' | undefined;
}
const viewMap = new WeakMap<object, PaperPlace>();

export const pageZoom = (note: object): number => viewMap.get(note)?.zoom ?? 1;

/** Called at each layout of a note in pages, with how they are drawn. */
export function showPageView(area: HTMLElement, look: PageLook): void {
	const known = stateMap.get(area);
	if (known) {
		known.show(look);
		return;
	}
	const page = area.closest<HTMLElement>('.page');
	const port = page?.closest<HTMLElement>('.view-content');
	if (!page || !port) return;
	installStyle('board-page-view', viewBarStyle + pageViewStyle);
	const state = openPageView(area, page, port, look);
	stateMap.set(area, state);
	state.show(look);
}

export function closePageView(area: HTMLElement): void {
	stateMap.get(area)?.stop();
	stateMap.delete(area);
}

function openPageView(area: HTMLElement, page: HTMLElement, port: HTMLElement, first: PageLook): State {
	let look = first;
	const view = (): PaperPlace => {
		const known = viewMap.get(look.note) ?? { zoom: 1, x: 0, fit: 'Text' as const };
		viewMap.set(look.note, known);
		return known;
	};
	const bar = viewBar([
		{ name: 'Fit', title: t('As wide as the text, or as the window (Shift+1)'), icon: viewIcon.fit },
		{ name: 'List', title: t('Show the list of pages'), icon: viewIcon.list },
	]);
	document.body.append(bar.element);
	// a mouse's window has no bar along its bottom for what Space and a drag do
	const mouse = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? true;
	const seen = (): boolean => !area.hidden && area.offsetWidth > 0;

	/** The window's width, without what the list of pages covers at its right. */
	const free = (): number => port.clientWidth - pageListRoom(area);
	/** The scroll that has the paper in the middle of it. */
	const middle = (): number => look.width / 2 + pageListMost + pageListRoom(area) / 2;
	const setX = (): void => {
		const left = middle() + view().x;
		if (seen() && Math.abs(port.scrollLeft - left) > 0.5) port.scrollTo({ left, behavior: 'instant' });
	};
	/** The zoom that makes the paper as wide as the text (where there is room for it), or as the window. */
	const fitZoom = (fit: 'Text' | 'Window'): number => (fit === 'Window' ? free() / look.column : Math.min(1, Math.max(0.2, (free() - 24) / look.column)));
	const place = (): void => {
		const on = seen();
		page.toggleAttribute('data-oi-pages', on);
		// (a mouse's window shows no sideways bar; a touch screen's stays able to scroll sideways, or Safari puts it back at
		// its left edge as soon as it scrolls down: a finger's sideways drag is the page's own all the same, touch-action below)
		port.style.overflowX = on && mouse ? 'hidden' : '';
		// (the browser scrolls up and down only; sideways is the page's own, so the two never pull at once)
		port.toggleAttribute('data-oi-pages-port', on);
		bar.element.hidden = !on;
		bar.element.style.display = on ? '' : 'none';
		if (!on) return;
		const rect = port.getBoundingClientRect();
		const narrow = rect.width < 760;
		Object.assign(bar.element.style, { position: 'fixed', right: `${innerWidth - rect.left - port.clientWidth + 14}px`, bottom: narrow ? 'auto' : `${innerHeight - rect.bottom + 34}px`, top: narrow ? `${rect.top + 10}px` : 'auto' });
		// paper that keeps to a width has it in the window as it is now
		const { fit } = view();
		const zoom = fit && fitZoom(fit);
		if (zoom && Math.abs(zoom - view().zoom) > 0.002) {
			view().zoom = zoom;
			look.layout();
			return;
		}
		setX();
	};

	const zoomTo = (next: number, at: Point): void => {
		const zoom = Math.max(least, Math.min(most, next));
		if (Math.abs(zoom - view().zoom) < 0.0005) return;
		const before = pageAt(area, at.y);
		view().zoom = zoom;
		view().fit = undefined;
		look.layout();
		const after = [...area.querySelectorAll<HTMLElement>(':scope > .oi-board-pages > .oi-board-page')][(before?.page ?? 1) - 1]?.getBoundingClientRect();
		if (before && after) {
			// the point of the paper under the pointer stays there
			port.scrollLeft += after.left + ((at.x - before.rect.left) / before.rect.width) * after.width - at.x;
			port.scrollTop += after.top + ((at.y - before.rect.top) / before.rect.height) * after.height - at.y;
			// (narrower than the window it stands in the middle all the while)
			view().x = look.paper <= free() ? 0 : port.scrollLeft - middle();
			setX();
		}
		area.dispatchEvent(new CustomEvent(canvasViewEvent));
	};
	const center = (): Point => {
		const rect = port.getBoundingClientRect();
		return { x: rect.left + free() / 2, y: rect.top + port.clientHeight / 2 };
	};
	/** At once to the width of the text or of the window, kept when the window changes. */
	const fitTo = (fit: 'Text' | 'Window', at = center()): void => {
		zoomTo(fitZoom(fit), at);
		Object.assign(view(), { x: 0, fit });
		setX();
	};
	/** The zoom asked for, held at a stop (the window's width, the text's) while it is near one; and the stop, if so. */
	const stopped = (zoom: number): { zoom: number; fit?: 'Text' | 'Window' } => {
		for (const fit of ['Window', 'Text'] as const) if (Math.abs(zoom / fitZoom(fit) - 1) < 0.07) return { zoom: fitZoom(fit), fit };
		return { zoom };
	};
	/** A zoom asked for: at a stop it is that width (and keeps to it), else as asked; never a gap at one side. */
	const zoomStopped = (zoom: number, at: Point): void => {
		const held = stopped(zoom);
		zoomTo(held.zoom, at);
		if (held.fit) Object.assign(view(), { x: 0, fit: held.fit });
		else view().x = edge(view().x, Infinity);
		setX();
	};
	/** Where the paper goes from `x`, when its place is no further than `reach`: the middle, or an edge of it at the window's. */
	const edge = (x: number, reach: number): number => {
		const over = (look.paper - free()) / 2;
		if (Math.abs(x) < Math.min(40, reach)) return 0;
		if (over <= 0) return reach === Infinity ? 0 : x;
		return Math.abs(x) > over && Math.abs(x) - over < reach ? Math.sign(x) * over : x;
	};

	// a wheel turned with Ctrl goes on from where it was, not from what it snapped to; one layout a frame
	// a stop crossed, or come near, holds the zoom (and what is asked goes on from it) until it goes a tenth past
	let turning: { zoom: number; at: Point; frame: number; stop: number; held?: number } | undefined;
	const turn = (by: number, at: Point): void => {
		if (turning) clearTimeout(turning.stop);
		// (one that starts at a stop is held there too)
		turning ??= { zoom: view().zoom, at, frame: 0, stop: 0, ...(view().fit ? { held: view().zoom } : {}) };
		const before = turning.zoom;
		turning.zoom = Math.max(least, Math.min(most, turning.zoom * by));
		turning.at = at;
		if (turning.held !== undefined && Math.abs(turning.zoom / turning.held - 1) >= 0.1) turning.held = undefined;
		if (turning.held === undefined)
			for (const fit of ['Window', 'Text'] as const) {
				const stop = fitZoom(fit);
				if (Math.abs(turning.zoom / stop - 1) < 0.04 || (before - stop) * (turning.zoom - stop) < 0) {
					turning.held = stop;
					turning.zoom = stop;
					break;
				}
			}
		turning.stop = window.setTimeout(() => (turning = undefined), 220);
		turning.frame ||= requestAnimationFrame(() => {
			if (!turning) return;
			turning.frame = 0;
			zoomStopped(turning.held ?? turning.zoom, turning.at);
		});
	};
	const onWheel = (event: WheelEvent): void => {
		if (event.defaultPrevented || !seen()) return;
		if (event.ctrlKey || event.metaKey) {
			event.preventDefault();
			turn(wheelZoom(event), { x: event.clientX, y: event.clientY });
			return;
		}
		const unit = event.deltaMode === 1 ? 32 : 1;
		const dx = (event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX) * unit;
		// (scrolling down, a trackpad drifts a little; a wide table under the pointer scrolls by itself)
		if (dx === 0 || bound() || (!event.shiftKey && Math.abs(event.deltaX) < Math.abs(event.deltaY) * 0.6)) return;
		for (let element = event.target as Element | null; element && element !== port; element = element.parentElement) if (element.scrollWidth > element.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(element).overflowX)) return;
		event.preventDefault();
		port.scrollBy({ left: dx, top: event.shiftKey ? 0 : event.deltaY * unit, behavior: 'instant' });
	};

	/** At a stop (the window's width, the text's): the paper keeps to the middle, never aside. */
	const bound = (): boolean => view().fit !== undefined;
	/** Let go near its place, it is in it. */
	let resting = 0;
	let held = false;
	const rest = (): void => {
		clearTimeout(resting);
		resting = window.setTimeout(() => {
			if (held || turning || !seen()) return;
			view().x = edge(view().x, 28);
			setX();
		}, 180);
	};
	let left = port.scrollLeft;
	const onScroll = (): void => {
		if (!seen() || port.scrollLeft === left || !page.hasAttribute('data-oi-pages')) return;
		left = port.scrollLeft;
		// (at a stop nothing moves it aside: no setting it back while the page scrolls, which would fight Safari's own scroll)
		if (bound()) return;
		view().x = left - middle();
		rest();
	};
	const drops = (): void => void area.dispatchEvent(new CustomEvent(canvasMoveEvent));
	const stopHold = holdToMove(
		port,
		() => {
			drops();
			held = true;
			const from = { left: port.scrollLeft, top: port.scrollTop };
			return (dx, dy) => port.scrollTo({ left: bound() ? port.scrollLeft : from.left - dx, top: from.top - dy, behavior: 'instant' });
		},
		() => {
			held = false;
			rest();
		},
	);

	// two fingers: how far apart they are is how big the paper is, and it goes along with them
	let pinch: { distance: number; zoom: number; at: Point } | undefined;
	const pair = (event: TouchEvent): { distance: number; at: Point } => {
		const [a, b] = [event.touches[0]!, event.touches[1]!];
		return { distance: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY) || 1, at: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 } };
	};
	// one finger sideways (up and down the browser scrolls, as ever): the paper follows a little behind it, and goes on from
	// it only a short way; at a stop, not at all. What a tool took (a pen, a finger that draws) is the tool's
	let slide: { x: number; y: number; left: number; axis?: 'Side' | 'Down'; at: number; time: number; speed: number } | undefined;
	let glide = 0;
	const follow = 0.82;
	const onSlide = (event: TouchEvent): boolean => {
		const touch = event.touches[0];
		if (event.type === 'touchstart') {
			cancelAnimationFrame(glide);
			slide = event.touches.length === 1 && touch && !event.defaultPrevented && seen() ? { x: touch.clientX, y: touch.clientY, left: port.scrollLeft, at: touch.clientX, time: event.timeStamp, speed: 0 } : undefined;
			return false;
		}
		if (!slide) return false;
		if (event.type === 'touchmove') {
			if (!touch || event.touches.length !== 1) return false;
			const dx = touch.clientX - slide.x;
			const dy = touch.clientY - slide.y;
			if (!slide.axis) {
				if (Math.hypot(dx, dy) < 8) return true;
				slide.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'Side' : 'Down';
				if (slide.axis === 'Side') {
					held = true;
					drops();
				}
			}
			if (slide.axis === 'Down') return false;
			if (event.cancelable) event.preventDefault();
			if (!bound()) port.scrollTo({ left: slide.left - dx * follow, behavior: 'instant' });
			const time = event.timeStamp - slide.time;
			if (time > 0) slide.speed = slide.speed * 0.4 + ((touch.clientX - slide.at) / time) * 0.6;
			slide.at = touch.clientX;
			slide.time = event.timeStamp;
			return true;
		}
		// let go: a short way on, slowing fast, then to its place if it is near it
		const { axis, speed } = slide;
		slide = undefined;
		if (axis !== 'Side') return false;
		held = false;
		let velocity = bound() || event.type === 'touchcancel' ? 0 : speed * follow;
		const step = (): void => {
			velocity *= 0.82;
			if (Math.abs(velocity) < 0.03) return rest();
			port.scrollTo({ left: port.scrollLeft - velocity * 16, behavior: 'instant' });
			glide = requestAnimationFrame(step);
		};
		step();
		return true;
	};
	const onTouch = (event: TouchEvent): void => {
		if (event.touches.length !== 2 && !pinch && onSlide(event)) return;
		if (event.touches.length === 2) slide = undefined;
		if (event.type === 'touchmove') {
			if (!pinch || event.touches.length !== 2) return;
			event.preventDefault();
			const now = pair(event);
			port.scrollBy({ left: pinch.at.x - now.at.x, top: pinch.at.y - now.at.y, behavior: 'instant' });
			pinch.at = now.at;
			turn((pinch.zoom * now.distance) / pinch.distance / (turning?.zoom ?? view().zoom), now.at);
		} else if (event.touches.length === 2 && seen()) {
			event.preventDefault();
			drops();
			held = true;
			pinch = { ...pair(event), zoom: view().zoom };
		} else if (pinch) {
			const { at } = pinch;
			pinch = undefined;
			held = false;
			if (turning) {
				clearTimeout(turning.stop);
				cancelAnimationFrame(turning.frame);
				zoomStopped(turning.held ?? turning.zoom, at);
			}
			turning = undefined;
		}
	};
	const onKeyDown = (event: KeyboardEvent): void => {
		if (!event.shiftKey || event.code !== 'Digit1' || event.ctrlKey || event.metaKey || event.altKey || !seen() || typingIn(event.target)) return;
		event.preventDefault();
		fitTo(view().fit === 'Text' ? 'Window' : 'Text');
	};
	const listed = (): void => {
		bar.button('List').setAttribute('aria-pressed', String(pageListShown(area)));
		place();
	};
	area.addEventListener(pageListEvent, listed);
	bar.element.addEventListener('click', (event) => {
		const name = (event.target as Element).closest<HTMLElement>('[data-zoom]')?.dataset.zoom;
		if (name === 'Fit') fitTo(view().fit === 'Text' ? 'Window' : 'Text');
		else if (name === 'List') togglePageList(area, port);
		else if (name === 'Reset') zoomTo(view().zoom / look.scale, center());
		else if (name) zoomStopped(view().zoom * (name === 'In' ? 1.2 : 1 / 1.2), center());
	});

	// paper is printed as wide as the text
	let printed: PaperPlace | undefined;
	const onPrint = (event: Event): void => {
		if (event.type === 'beforeprint') printed = { ...view() };
		if (!printed) return;
		Object.assign(view(), event.type === 'beforeprint' ? { zoom: 1, x: 0, fit: undefined } : printed);
		look.layout();
	};
	// hidden (the note's source, another tab) and back, the window or a sidebar changed
	const hidden = typeof MutationObserver === 'function' ? new MutationObserver(place) : undefined;
	hidden?.observe(area, { attributes: true, attributeFilter: ['hidden'] });
	const size = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : undefined;
	size?.observe(port);
	size?.observe(area);
	port.addEventListener('wheel', onWheel, { passive: false });
	port.addEventListener('scroll', onScroll);
	for (const name of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) port.addEventListener(name, onTouch, { passive: false });
	window.addEventListener('keydown', onKeyDown);
	window.addEventListener('resize', place);
	window.addEventListener('beforeprint', onPrint);
	window.addEventListener('afterprint', onPrint);
	return {
		get look() {
			return look;
		},
		show(next) {
			look = next;
			const start = Number.parseFloat(getComputedStyle(area.parentElement!).paddingLeft) || 0;
			const room = (next.width - next.column) / 2 + pageListMost;
			page.style.setProperty('--oi-page-room', `${room}px`);
			page.style.setProperty('--oi-page-side', `${room - start}px`);
			page.toggleAttribute('data-oi-pages-clear', /^(?:|transparent)$/.test(getComputedStyle(page).getPropertyValue('--oi-board-paper').trim()));
			bar.percent(next.scale);
			bar.setup.hidden = next.readOnly;
			bar.setup.style.display = next.readOnly ? 'none' : '';
			place();
		},
		stop() {
			clearTimeout(resting);
			stopHold();
			area.removeEventListener(pageListEvent, listed);
			hidden?.disconnect();
			size?.disconnect();
			bar.element.remove();
			page.removeAttribute('data-oi-pages');
			page.removeAttribute('data-oi-pages-clear');
			for (const name of ['--oi-page-room', '--oi-page-side']) page.style.removeProperty(name);
			port.style.overflowX = '';
			port.removeAttribute('data-oi-pages-port');
			port.scrollLeft = 0;
			port.removeEventListener('wheel', onWheel);
			port.removeEventListener('scroll', onScroll);
			for (const name of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) port.removeEventListener(name, onTouch);
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('resize', place);
			window.removeEventListener('beforeprint', onPrint);
			window.removeEventListener('afterprint', onPrint);
		},
	};
}
