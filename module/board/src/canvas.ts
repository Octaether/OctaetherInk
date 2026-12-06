// A note that is one canvas (`Layout: Board {Paper: Infinite}`): its blocks keep their own X and Y, in every direction
// from 0, and the page is a window onto them that pans and zooms. The note's area is moved and scaled as one
// (a CSS transform); what is on it never moves in the file because of where you look.
//
//   a mouse's wheel, Ctrl + wheel, a pinch   zooms where the pointer is
//   two fingers on a trackpad, Shift + wheel, Space + drag, the middle or the right button held, two fingers (one where
//   it doesn't draw)   pans
//
// A small map shows where everything is and the part in the window: a press on it looks there. Where you were looking is
// kept for each note while the app is open; the first time, everything is fitted in.

import type { PropertyValue } from '@octaether/core-format';
import { installStyle, layoutResetEvent, readStoredJson, storageOf, t } from '@octaether/core-sdk';
import type { Point } from './arrow';
import { boardHost } from './kit';
import { patternStyle } from './pattern';
import type { Box } from './shape';
import { holdToMove, typingIn, viewBar, viewBarStyle, viewIcon, wheelZoom } from './view-bar';

export const canvasStyle = `
/* (no :has() here: with it, each stroke written would have the browser look at every block's style again) */
[data-oi-canvas] { position: relative; box-sizing: border-box; height: 100% !important; min-height: 320px; max-width: none !important; margin: 0 !important; padding: 0 !important; overflow: hidden; touch-action: none; overscroll-behavior: none; }
[data-oi-canvas] > .oi-note.oi-board-area { position: absolute; left: 0; top: 0; margin: 0; width: 0; height: 0; transform-origin: 0 0; }
[data-oi-canvas] > .oi-note.oi-board-area > .oi-frame { max-width: none; }
[data-oi-canvas] > .oi-note.oi-board-area > .oi-frame[data-oi-type="Text"]:not([style*="width:"]) { max-width: 34em; }
/* the paper is a layer of its own: a theme may paint the page behind it as it likes */
[data-oi-canvas] { background-color: var(--oi-board-paper-color, var(--oi-board-paper)); }
.oi-canvas-picture { position: absolute; inset: 0; pointer-events: none; background-repeat: repeat; background-position: var(--oi-canvas-x, 0) var(--oi-canvas-y, 0); }
.oi-canvas-paper { --oi-canvas-rule: color-mix(in srgb, var(--oi-color-text) 16%, transparent); position: absolute; inset: 0; pointer-events: none; background-position: var(--oi-canvas-x, 0) var(--oi-canvas-y, 0); }
.oi-canvas-paper[data-oi-lines="Dotted"] { background-image: radial-gradient(circle, var(--oi-canvas-rule) 1.1px, transparent 1.5px); background-size: var(--oi-canvas-step) var(--oi-canvas-step); }
.oi-canvas-paper[data-oi-lines="Grid"] { background-image: linear-gradient(to bottom, var(--oi-canvas-rule) 1px, transparent 1px), linear-gradient(to right, var(--oi-canvas-rule) 1px, transparent 1px); background-size: var(--oi-canvas-step) var(--oi-canvas-step); }
.oi-canvas-paper[data-oi-lines="Lined"] { background-image: linear-gradient(to bottom, var(--oi-canvas-rule) 1px, transparent 1px); background-size: 100% var(--oi-canvas-step); }
.oi-canvas-off { display: none !important; }
.oi-canvas-map { position: absolute; right: 14px; bottom: 78px; z-index: 7; width: 176px; height: 116px; background: color-mix(in srgb, var(--oi-color-background) 92%, transparent); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 10px); box-shadow: 0 4px 14px rgb(0 0 0 / 0.1); cursor: crosshair; touch-action: none; overflow: hidden; }
.oi-canvas-map[hidden] { display: none; }
.oi-canvas-map svg { display: block; width: 100%; height: 100%; }
.oi-canvas-map .oi-map-block { fill: var(--oi-color-text); opacity: 0.34; }
.oi-canvas-map .oi-map-view { fill: color-mix(in srgb, var(--oi-color-accent) 12%, transparent); stroke: var(--oi-color-accent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
@container (max-width: 760px) { [data-oi-canvas] > .oi-view-bar { top: 10px; bottom: auto; right: 10px; } .oi-canvas-map { top: 54px; bottom: auto; right: 10px; width: 132px; height: 88px; } }
`;

/** Where a canvas is looked at: the Board's 0, 0 on the window (px from its top left), and how big. */
export interface CanvasView {
	x: number;
	y: number;
	zoom: number;
}

export const minZoom = 0.1;
export const maxZoom = 4;

/** The view that fits a box in a window, no bigger than life; the middle of the window when there is nothing. */
export function fitView(box: Box | undefined, width: number, height: number, room = 80): CanvasView {
	if (!box) return { x: Math.round(width / 2), y: Math.round(height / 3), zoom: 1 };
	const zoom = Math.max(minZoom, Math.min(1, (width - 2 * room) / Math.max(1, box.maxX - box.minX), (height - 2 * room) / Math.max(1, box.maxY - box.minY)));
	return { x: Math.round(width / 2 - ((box.minX + box.maxX) / 2) * zoom), y: Math.round(height / 2 - ((box.minY + box.maxY) / 2) * zoom), zoom };
}

/** A view zoomed by a factor, the point under the pointer (px in the window) staying where it is. */
export function zoomAt(view: CanvasView, at: Point, zoom: number): CanvasView {
	const next = Math.max(minZoom, Math.min(maxZoom, zoom));
	return { x: at.x - ((at.x - view.x) / view.zoom) * next, y: at.y - ((at.y - view.y) / view.zoom) * next, zoom: next };
}

export interface Canvas {
	readonly area: HTMLElement;
	readonly port: HTMLElement;
	view(): CanvasView;
	look(view: CanvasView): void;
	/** Everything on it fitted in the window. */
	fit(): void;
	/** The middle of the window, in the Board's px. */
	center(): Point;
}

interface State extends Canvas {
	/** The view with a point of the Board in the middle of the window. */
	lookAt(kept: { center: Point; zoom: number }): void;
	note: object;
	box: Box | undefined;
	blockList: readonly { key: string; box: Box }[];
	setting: (id: string) => PropertyValue | undefined;
	lines(paper: CanvasPaper): void;
	drawMap(): void;
	stop(): void;
}

const stateMap = new WeakMap<HTMLElement, State>();
/** Where each note was looked at: the Board's point in the middle of the window, so a window of another size shows the same. */
const viewMap = new WeakMap<object, { center: Point; zoom: number }>();

/** Sent on a canvas's area when it starts to pan or pinch: what a finger began to draw is dropped. */
export const canvasMoveEvent = 'oi-canvas-move';
/** Sent on a canvas's area after the view changed: what floats over it follows. */
export const canvasViewEvent = 'oi-canvas-view';

export function canvasOf(area: HTMLElement | undefined | null): Canvas | undefined {
	return area ? stateMap.get(area) : undefined;
}

const mapKey = 'OctaetherInk.Board.Map';
/** A canvas's paper: its lines, how many px apart (at 100%), their color. */
export interface CanvasPaper {
	lines: string | undefined;
	gap?: number;
	color?: string;
	/** The paper's own color. */
	paper?: string;
	/** A picture of your own (`Background`) under all of it, again and again at its own size from the canvas's top left. */
	picture?: { source: string; url(): Promise<string | undefined> };
}

/** The page as a window onto the note's area. Called at each layout, with what is on the canvas. */
export function showCanvas(area: HTMLElement, note: object, box: Box | undefined, blockList: State['blockList'], lines: CanvasPaper, setting: State['setting']): void {
	const port = area.parentElement;
	if (!port) return;
	installStyle('board-canvas', viewBarStyle + canvasStyle + patternStyle);
	const known = stateMap.get(area);
	if (known) {
		known.box = box;
		known.blockList = blockList;
		known.setting = setting;
		known.lines(lines);
		known.drawMap();
		if (known.note !== note) {
			known.note = note;
			const kept = viewMap.get(note);
			if (kept) known.lookAt(kept);
			else known.fit();
		}
		return;
	}
	const state = openCanvas(area, port, note, box, setting);
	stateMap.set(area, state);
	state.blockList = blockList;
	state.lines(lines);
	const kept = viewMap.get(note);
	if (kept) state.lookAt(kept);
	else state.fit();
	// the note isn't a canvas any more: the page is a page again
	const reset = (): void => {
		area.removeEventListener(layoutResetEvent, reset);
		state.stop();
		stateMap.delete(area);
	};
	area.addEventListener(layoutResetEvent, reset);
}

function openCanvas(area: HTMLElement, port: HTMLElement, note: object, box: Box | undefined, setting: State['setting']): State {
	let view: CanvasView = { x: 0, y: 0, zoom: 1 };
	/** How many px apart its dots or lines are at 100%. */
	let gap = 24;
	port.dataset.oiCanvas = '';
	port.scrollLeft = 0;
	port.scrollTop = 0;
	const own = viewBar([
		{ name: 'Fit', title: t('Fit everything in the window (Shift+1)'), icon: viewIcon.fit },
		{ name: 'Map', title: t('Show a small map of the canvas'), icon: viewIcon.map },
	]);
	const bar = own.element;
	const paper = document.createElement('div');
	paper.className = 'oi-canvas-paper';
	paper.setAttribute('aria-hidden', 'true');
	const picture = document.createElement('div');
	picture.className = 'oi-canvas-picture';
	picture.setAttribute('aria-hidden', 'true');
	/** The picture under it, as it is read, and its own size in px. */
	let pictureNow: { source: string; width: number; height: number } | undefined;
	const sizePicture = (): void => void (picture.style.backgroundSize = pictureNow ? `${pictureNow.width * view.zoom}px ${pictureNow.height * view.zoom}px` : '');
	const map = document.createElement('div');
	map.className = 'oi-canvas-map';
	map.dataset.oiToolUi = '';
	map.dataset.oiInteractive = '';
	map.title = t('Where everything is: press to look there');
	map.innerHTML = '<svg preserveAspectRatio="xMidYMid meet"><path class="oi-map-block"/><rect class="oi-map-view" rx="2"/></svg>';
	const mapSvg = map.querySelector('svg')!;
	port.prepend(picture, paper);
	port.append(map, bar);
	const storage = () => {
		const host = boardHost();
		return host && storageOf(host);
	};
	const kept = storage();
	let mapOn = kept ? readStoredJson<boolean>(kept, mapKey, port.clientWidth > 760) : port.clientWidth > 760;
	const mapButton = own.button('Map');

	const look = (next: CanvasView): void => {
		view = next;
		viewMap.set(state.note, { center: { x: (middle().x - next.x) / next.zoom, y: (middle().y - next.y) / next.zoom }, zoom: next.zoom });
		area.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.zoom})`;
		area.dataset.oiView = String(next.zoom);
		port.style.setProperty('--oi-canvas-x', `${next.x}px`);
		port.style.setProperty('--oi-canvas-y', `${next.y}px`);
		// dots never closer than a few px: far out there is one for every few
		const step = gap * next.zoom;
		port.style.setProperty('--oi-canvas-step', `${step * 2 ** Math.max(0, Math.ceil(Math.log2(14 / step)))}px`);
		sizePicture();
		drawMap();
		own.percent(next.zoom);
		area.dispatchEvent(new CustomEvent(canvasViewEvent));
	};
	/** The map: every block as a box, and the window; both fit in it. */
	let mapBox = { x: 0, y: 0, width: 1, height: 1 };
	let mapHeld = false;
	const drawMap = (): void => {
		mapButton.setAttribute('aria-pressed', String(mapOn));
		const { box } = state;
		map.hidden = !mapOn || !box;
		if (map.hidden || !box) return;
		const window = { x: -view.x / view.zoom, y: -view.y / view.zoom, width: size().width / view.zoom, height: size().height / view.zoom };
		// while it is dragged it keeps its scale: what is under the pointer stays there
		if (!mapHeld) {
			const left = Math.min(box.minX, window.x);
			const top = Math.min(box.minY, window.y);
			const width = Math.max(box.maxX, window.x + window.width) - left;
			const height = Math.max(box.maxY, window.y + window.height) - top;
			mapBox = { x: left - width * 0.06, y: top - height * 0.06, width: width * 1.12, height: height * 1.12 };
			mapSvg.setAttribute('viewBox', `${mapBox.x} ${mapBox.y} ${mapBox.width} ${mapBox.height}`);
		}
		// nothing too small to see
		const least = mapBox.width / 80;
		mapSvg.querySelector('path')!.setAttribute('d', state.blockList.map(({ box: own }) => `M${Math.round(own.minX)} ${Math.round(own.minY)}h${Math.round(Math.max(least, own.maxX - own.minX))}v${Math.round(Math.max(least, own.maxY - own.minY))}H${Math.round(own.minX)}z`).join(''));
		const rect = mapSvg.querySelector('rect')!;
		for (const [name, value] of Object.entries(window)) rect.setAttribute(name, String(value));
	};
	map.addEventListener('pointerdown', (event) => {
		if (event.button !== 0) return;
		event.preventDefault();
		event.stopPropagation();
		map.setPointerCapture?.(event.pointerId);
		mapHeld = true;
		const matrix = mapSvg.getScreenCTM()?.inverse();
		const to = (at: PointerEvent): void => {
			if (!matrix) return;
			const point = new DOMPoint(at.clientX, at.clientY).matrixTransform(matrix);
			state.lookAt({ center: { x: point.x, y: point.y }, zoom: view.zoom });
		};
		const end = (): void => {
			map.removeEventListener('pointermove', to);
			map.removeEventListener('pointerup', end);
			map.removeEventListener('pointercancel', end);
			mapHeld = false;
			drawMap();
		};
		map.addEventListener('pointermove', to);
		map.addEventListener('pointerup', end);
		map.addEventListener('pointercancel', end);
		to(event);
	});
	const size = (): { width: number; height: number } => ({ width: port.clientWidth || 800, height: port.clientHeight || 600 });
	const middle = (): Point => ({ x: size().width / 2, y: size().height / 2 });
	const inPort = (event: { clientX: number; clientY: number }): Point => {
		const rect = port.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	};
	const state: State = {
		area,
		port,
		note,
		box,
		blockList: [],
		setting,
		lines: ({ lines: value, gap: ownGap, color, paper: own, picture: wanted }) => {
			if (wanted?.source !== pictureNow?.source) {
				pictureNow = undefined;
				picture.style.backgroundImage = '';
				sizePicture();
				if (wanted)
					void wanted.url().then(async (url) => {
						if (!url) return;
						const image = new Image();
						image.src = url;
						await image.decode().catch(() => undefined);
						if (!image.naturalWidth) return;
						pictureNow = { source: wanted.source, width: image.naturalWidth, height: image.naturalHeight };
						picture.style.backgroundImage = `url("${url.replace(/"/g, '%22')}")`;
						sizePicture();
					});
			}
			if (own) port.style.setProperty('--oi-board-paper-color', own);
			else port.style.removeProperty('--oi-board-paper-color');
			if (value) paper.dataset.oiLines = value;
			else delete paper.dataset.oiLines;
			const wide = value === 'Octahedron' || value === 'Hexagon' || value === 'Cube';
			const changed = gap !== (ownGap ?? (value === 'Lined' ? 31 : wide ? 48 : 24));
			gap = ownGap ?? (value === 'Lined' ? 31 : wide ? 48 : 24);
			if (color) paper.style.setProperty('--oi-canvas-rule', color);
			else paper.style.removeProperty('--oi-canvas-rule');
			if (changed) look(view);
		},
		drawMap,
		view: () => view,
		look,
		lookAt: ({ center, zoom }) => look({ x: middle().x - center.x * zoom, y: middle().y - center.y * zoom, zoom }),
		fit: () => look(fitView(state.box, size().width, size().height)),
		center: () => ({ x: (middle().x - view.x) / view.zoom, y: (middle().y - view.y) / view.zoom }),
		stop: () => undefined,
	};
	bar.addEventListener('click', (event) => {
		const name = (event.target as Element).closest<HTMLElement>('[data-zoom]')?.dataset.zoom;
		if (name === 'Map') {
			mapOn = !mapOn;
			storage()?.write(mapKey, JSON.stringify(mapOn));
			drawMap();
		} else if (name === 'Fit') state.fit();
		else if (name) look(zoomAt(view, middle(), name === 'In' ? view.zoom * 1.25 : name === 'Out' ? view.zoom / 1.25 : 1));
	});

	// what the browser scrolls into view by itself (the caret, a block found): the view moves there instead
	const onScroll = (): void => {
		if (port.scrollLeft === 0 && port.scrollTop === 0) return;
		const next = { ...view, x: view.x - port.scrollLeft, y: view.y - port.scrollTop };
		port.scrollLeft = 0;
		port.scrollTop = 0;
		look(next);
	};
	/** A mouse's wheel turns in notches; two fingers on a trackpad give small steps, sideways ones too, and go on as they do. */
	let trackpadUntil = 0;
	const zoomsByWheel = (event: WheelEvent): boolean => {
		if (event.ctrlKey || event.metaKey) return true;
		const wanted = state.setting('Board.Wheel');
		if (event.shiftKey || wanted === 'Pan') return false;
		if (wanted === 'Zoom') return true;
		const notch = event.deltaX === 0 && (event.deltaMode !== 0 || (Math.abs(event.deltaY) >= 50 && Math.abs((event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 120) % 120 === 0));
		if (notch && event.timeStamp > trackpadUntil) return true;
		trackpadUntil = event.timeStamp + 250;
		return false;
	};
	const onWheel = (event: WheelEvent): void => {
		if (event.defaultPrevented) return;
		const target = event.target as Element | null;
		// a list or a text that scrolls by itself, while it is being used
		if (!event.ctrlKey && !event.metaKey && target?.closest('[data-oi-editing], [data-oi-entered]')) return;
		event.preventDefault();
		const unit = event.deltaMode === 1 ? 32 : 1;
		if (zoomsByWheel(event)) look(zoomAt(view, inPort(event), view.zoom * wheelZoom(event)));
		else if (event.shiftKey && event.deltaX === 0) look({ ...view, x: view.x - event.deltaY * unit });
		else look({ ...view, x: view.x - event.deltaX * unit, y: view.y - event.deltaY * unit });
	};

	// ---- dragging the page itself: the mouse (view-bar.ts), one finger, two
	const drops = (): void => void area.dispatchEvent(new CustomEvent(canvasMoveEvent));
	const stopHold = holdToMove(port, () => {
		const from = view;
		drops();
		return (dx, dy) => look({ ...from, x: from.x + dx, y: from.y + dy });
	});
	/** `waiting`: a finger down that may yet be a tap. */
	let pan: { pointerId: number; x: number; y: number; from: CanvasView; waiting: boolean } | undefined;
	const finger = new Map<number, Point>();
	let pinch: { distance: number; center: Point; from: CanvasView } | undefined;
	const pair = (): { distance: number; center: Point } => {
		const [a, b] = [...finger.values()] as [Point, Point];
		return { distance: Math.hypot(b.x - a.x, b.y - a.y) || 1, center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
	};
	// before the tools hear of it (they listen on the window too, and are there later than the page)
	const onDown = (event: PointerEvent): void => {
		const target = event.target as Element | null;
		if (!target || event.pointerType !== 'touch' || !port.contains(target) || target.closest('[data-oi-tool-ui]')) return;
		finger.set(event.pointerId, inPort(event));
		if (finger.size !== 2) return;
		pan = undefined;
		pinch = { ...pair(), from: view };
		event.preventDefault();
		event.stopImmediatePropagation();
		drops();
	};
	/** A finger nothing else took (no tool draws with it): it moves the page. */
	const onFreeDown = (event: PointerEvent): void => {
		if (event.pointerType !== 'touch' || event.defaultPrevented || pan || pinch || finger.size !== 1) return;
		const target = event.target as Element;
		if (target.closest('[data-oi-editing], [data-oi-entered], [data-oi-interactive], input, textarea, select, button')) return;
		pan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, from: view, waiting: true };
	};
	const onMove = (event: PointerEvent): void => {
		if (finger.has(event.pointerId)) finger.set(event.pointerId, inPort(event));
		if (pinch && finger.size >= 2) {
			const { distance, center } = pair();
			const zoomed = zoomAt(pinch.from, pinch.center, (pinch.from.zoom * distance) / pinch.distance);
			look({ ...zoomed, x: zoomed.x + center.x - pinch.center.x, y: zoomed.y + center.y - pinch.center.y });
			return;
		}
		if (pan?.waiting && event.pointerId === pan.pointerId && Math.hypot(event.clientX - pan.x, event.clientY - pan.y) > 8) {
			pan = { ...pan, x: event.clientX, y: event.clientY, waiting: false };
			drops();
		}
		if (pan && !pan.waiting && event.pointerId === pan.pointerId) look({ ...pan.from, x: pan.from.x + event.clientX - pan.x, y: pan.from.y + event.clientY - pan.y });
	};
	const onUp = (event: PointerEvent): void => {
		finger.delete(event.pointerId);
		if (pinch && finger.size < 2) pinch = undefined;
		if (event.pointerId === pan?.pointerId) pan = undefined;
	};
	const onKeyDown = (event: KeyboardEvent): void => {
		if (port.offsetParent === null || typingIn(event.target)) return;
		if (event.shiftKey && event.code === 'Digit1' && !event.ctrlKey && !event.metaKey && !event.altKey) {
			state.fit();
			event.preventDefault();
		}
	};
	// the window changes its size (a split, a sidebar): what was in the middle stays there
	let width = size().width;
	let height = size().height;
	// the note is hidden while its source shows: the page is a page then
	const shown = (): void => {
		if (area.hidden) delete port.dataset.oiCanvas;
		else port.dataset.oiCanvas = '';
		for (const element of [bar, map, paper]) element.classList.toggle('oi-canvas-off', Boolean(area.hidden));
	};
	const hiddenObserver = typeof MutationObserver === 'function' ? new MutationObserver(shown) : undefined;
	hiddenObserver?.observe(area, { attributes: true, attributeFilter: ['hidden'] });
	const observer =
		typeof ResizeObserver === 'function'
			? new ResizeObserver(() => {
					const next = size();
					if (port.clientWidth === 0 || (next.width === width && next.height === height)) return;
					look({ ...view, x: view.x + (next.width - width) / 2, y: view.y + (next.height - height) / 2 });
					({ width, height } = next);
				})
			: undefined;
	observer?.observe(port);
	port.addEventListener('scroll', onScroll);
	port.addEventListener('wheel', onWheel, { passive: false });
	port.addEventListener('pointerdown', onFreeDown);
	window.addEventListener('pointerdown', onDown, true);
	window.addEventListener('pointermove', onMove, true);
	window.addEventListener('pointerup', onUp, true);
	window.addEventListener('pointercancel', onUp, true);
	window.addEventListener('keydown', onKeyDown);
	state.stop = () => {
		bar.remove();
		map.remove();
		paper.remove();
		picture.remove();
		observer?.disconnect();
		hiddenObserver?.disconnect();
		stopHold();
		delete port.dataset.oiCanvas;
		for (const name of ['--oi-canvas-x', '--oi-canvas-y', '--oi-canvas-step']) port.style.removeProperty(name);
		area.style.transform = '';
		port.removeEventListener('scroll', onScroll);
		port.removeEventListener('wheel', onWheel);
		port.removeEventListener('pointerdown', onFreeDown);
		window.removeEventListener('pointerdown', onDown, true);
		window.removeEventListener('pointermove', onMove, true);
		window.removeEventListener('pointerup', onUp, true);
		window.removeEventListener('pointercancel', onUp, true);
		window.removeEventListener('keydown', onKeyDown);
	};
	return state;
}
