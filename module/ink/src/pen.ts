// The pens on the Board's bar (Pen, Pencil, Highlighter, Eraser), and what picks strokes one by one for its Select
// tool. The pen writes where it lands: on a Board, on a block, or between blocks, where a writing area appears. It is
// drawn while it moves on a canvas over the page that keeps up with the tip (every point the device reports between
// frames, a few ms predicted ahead), then saved as a line of text and drawn by its block. A real pen writes and a
// finger scrolls (Setting → Ink → Finger), so a palm on the screen never writes.

import { type AiReader, type PageView, aiReaderExtension, escapeHtml, installStyle, readStoredJson, storageOf, t } from '@octaether/core-sdk';
import type { BoardKitCode, BoardPart, BoardToolHost, Matrix, PartMap, Point } from '@octaether/module-board';
import { type BoardSpot, cssColorOf, emptySpot, makeArea, pressSelector, spotOf, svg } from '@octaether/module-board/tool';
import { grainFill, paintStroke, strokeSvg } from './draw';
import { type InkPoint, type InkTool, type Stroke, lassoHolds, readInk, simplify, touchStroke } from './stroke';
import { type BoundSpot, type InkFrame, boardOf, boundInkNear, boundSpotAt, deleteStroke, eraseAt, inkFrameList, inkFrameOf, joinBound, recolorStroke, sourceOfStroke, transformStroke, writeBound, writeOnBoard } from './surface';

const penStyle = `
/* (as big as the window shows, in px: on an iPad 100vh is taller than what shows while Safari's bars are out, and the stroke
   would be stretched away from the tip) */
.oi-pen-canvas { position: fixed; left: 0; top: 0; pointer-events: none; z-index: 40; }
/* the eraser's ring: drawn on the page (a cursor picture is blurred on a sharp screen) */
.oi-pen-ring { position: fixed; left: 0; top: 0; z-index: 46; box-sizing: border-box; border-radius: 50%; corner-shape: round; border: 1.25px solid #333; background: rgb(255 255 255 / 0.35); box-shadow: 0 0 0 1.25px rgb(255 255 255 / 0.85); pointer-events: none; }
.oi-pen-ring[hidden] { display: none; }
.oi-pen-ghost { position: fixed; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; z-index: 41; }
/* while a pen is picked, the page is paper: no text cursor, no hover outlines; a finger that draws doesn't scroll */
html[data-oi-pen][data-oi-pen-finger="Draw"] [data-oi-pen-page] { touch-action: none; }
html[data-oi-pen] [data-oi-pen-page], html[data-oi-pen] [data-oi-pen-page] *:not([data-oi-tool-ui], [data-oi-tool-ui] *) { cursor: var(--oi-pen-cursor, crosshair) !important; }
html[data-oi-pen] .oi-note .oi-frame { user-select: none; -webkit-user-select: none; }
`;

/** Thin to thick, for each tool. */
const widthList: Readonly<Record<InkTool | 'Eraser', readonly number[]>> = { Pen: [1.2, 2, 3.5], Pencil: [1, 1.8, 3], Highlighter: [8, 14, 22], Eraser: [6, 14, 30] };
const kindOf = (name: InkTool): 'Pen' | 'Highlighter' => (name === 'Highlighter' ? 'Highlighter' : 'Pen');

interface PenState {
	/** `color` '': the first of the theme's. */
	style: Record<InkTool, { color: string; width: number }>;
	eraserSize: number;
	eraser: 'Stroke' | 'Partial';
	highlighterOnly: boolean;
}

const stateKey = 'OctaetherInk.Ink.Pen';
const defaultState = (): PenState => ({
	style: { Pen: { color: '', width: 2 }, Pencil: { color: '', width: 1.8 }, Highlighter: { color: '', width: 14 } },
	eraserSize: 14,
	eraser: 'Partial',
	highlighterOnly: false,
});

/** The pen's own cursor: a dot as wide as the line, in its color; the eraser's a ring as big as what it takes. */
function cursorOf(size: number, color: string | undefined): string {
	const d = Math.max(color ? 5 : 8, Math.min(120, size));
	const box = Math.ceil(d + 6);
	const c = box / 2;
	const picture = color
		? `<circle cx="${c}" cy="${c}" r="${d / 2}" fill="${color}" stroke="#fff" stroke-width="1.2"/><circle cx="${c}" cy="${c}" r="${d / 2 + 0.9}" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="0.7"/>`
		: `<circle cx="${c}" cy="${c}" r="${d / 2}" fill="#fff" fill-opacity="0.35" stroke="#fff" stroke-width="2.6"/><circle cx="${c}" cy="${c}" r="${d / 2}" fill="none" stroke="#333" stroke-width="1.1"/>`;
	return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}">${picture}</svg>`)}") ${Math.round(c)} ${Math.round(c)}, crosshair`;
}

const isInkTool = (tool: string): tool is InkTool => tool === 'Pen' || tool === 'Pencil' || tool === 'Highlighter';

type Gesture =
	| {
			kind: 'Write';
			page: PageView;
			stroke: Stroke;
			spot: BoardSpot | undefined;
			bound: BoundSpot | undefined;
			predicted: InkPoint[];
			/** The last point kept (steadied). */
			last: InkPoint;
			/** Where the tip is now, as the device said: the line is drawn up to it, and ends there. */
			tip: InkPoint;
			/** How fast the tip goes (px a ms), and when it was there: for a guess ahead where the browser gives none. */
			speed?: Point;
			time: number;
			/** Its points come from its touch (an Apple Pencil in Safari), not its pointer. */
			byTouch?: boolean;
	  }
	| { kind: 'Erase'; page: PageView; coalesceKey: string; last: Point };

/** The pens for the Board's bar. */
export function penKit(tool: BoardToolHost): BoardKitCode {
	const { host } = tool;
	installStyle('ink-pen', penStyle);
	const storage = storageOf(host);
	const state: PenState = { ...defaultState(), ...readStoredJson<Partial<PenState>>(storage, stateKey, {}) };
	const save = (): void => void storage.write(stateKey, JSON.stringify(state));
	const root = document.documentElement;
	/** The theme's colors for a pen, and the one it writes in. */
	const paletteFor = (name: InkTool): string[] => tool.color.list(kindOf(name));
	const colorOf = (name: InkTool): string => {
		const { color } = state.style[name];
		return color.startsWith('#') || paletteFor(name).includes(color) ? color : (paletteFor(name)[0] ?? 'Text');
	};
	let picked: string | undefined;
	/** A real pen was used on this device (kept): a finger scrolls from then on, where Finger is Auto. */
	const penKey = 'OctaetherInk.Ink.PenSeen';
	let penSeen = readStoredJson<boolean>(storage, penKey, false) === true;
	/** When the last stroke on a block was written: the next one right after it is more likely the same drawing's. */
	let lastBound = 0;
	let gesture: Gesture | undefined;
	let gestureCount = 0;

	// ------------------------------------------------------------ the canvas the stroke being written is drawn on

	let canvas = document.createElement('canvas');
	canvas.className = 'oi-pen-canvas';
	let context2d: CanvasRenderingContext2D | null = null;
	/** A real pen: a canvas that shows ahead of the page's own frames (with a mouse that only flickers). */
	const quickCanvas = (): void => {
		const next = document.createElement('canvas');
		next.className = 'oi-pen-canvas';
		canvas.replaceWith(next);
		canvas = next;
		sizeCanvas();
	};
	const sizeCanvas = (): void => {
		const ratio = window.devicePixelRatio || 1;
		canvas.width = Math.round(innerWidth * ratio);
		canvas.height = Math.round(innerHeight * ratio);
		canvas.style.width = `${innerWidth}px`;
		canvas.style.height = `${innerHeight}px`;
		context2d = canvas.getContext('2d', { desynchronized: penSeen } as CanvasRenderingContext2DSettings) ?? canvas.getContext('2d');
		context2d?.setTransform(ratio, 0, 0, ratio, 0, 0);
	};
	/** A color as the canvas needs it (a CSS variable read where the page is). */
	const probe = document.createElement('span');
	probe.style.display = 'none';
	const resolved = (name: string, where: Element): string => {
		probe.style.color = cssColorOf(name);
		where.append(probe);
		const value = getComputedStyle(probe).color || '#000';
		probe.remove();
		return value;
	};
	const clearCanvas = (): void => {
		context2d?.clearRect(0, 0, innerWidth, innerHeight);
	};
	let paintColor: string | CanvasPattern = '#000';
	/** How see-through a highlighter is on this paper. */
	let under = 0.4;
	let frameRequest = 0;
	const paintSoon = (): void => {
		if (frameRequest) return;
		frameRequest = requestAnimationFrame(() => {
			frameRequest = 0;
			if (!context2d) return;
			clearCanvas();
			if (gesture?.kind !== 'Write') return;
			// the line as kept, on to the tip itself (steadying never leaves it behind), and a little ahead
			const { stroke, predicted, tip, last } = gesture;
			const toTip = Math.hypot(tip.x - last.x, tip.y - last.y) >= 0.4 ? [tip] : [];
			paintStroke(context2d, toTip.length + predicted.length > 0 ? { ...stroke, pointList: [...stroke.pointList, ...toTip, ...predicted] } : stroke, paintColor, under);
		});
	};

	// ------------------------------------------------------------ a finger, or a pen

	const fingerSetting = (): string => String(host.setting('Ink.Finger') ?? 'Auto');
	const fingerDraws = (): boolean => fingerSetting() === 'Draw' || (fingerSetting() === 'Auto' && !penSeen);
	const markFinger = (): void => {
		root.dataset.oiPenFinger = fingerDraws() ? 'Draw' : 'Scroll';
	};

	const pointOf = (event: PointerEvent, name: InkTool): InkPoint => {
		const point: InkPoint = { x: event.clientX, y: event.clientY };
		if (event.pointerType === 'pen') {
			if (event.pressure > 0) point.pressure = Math.round(event.pressure * 100) / 100;
			if (name === 'Pencil') {
				const altitude = (event as PointerEvent & { altitudeAngle?: number }).altitudeAngle;
				const tilt = altitude !== undefined ? 90 - (altitude * 180) / Math.PI : (Math.atan(Math.hypot(Math.tan((event.tiltX * Math.PI) / 180), Math.tan((event.tiltY * Math.PI) / 180))) * 180) / Math.PI;
				if (tilt > 1) point.tilt = Math.round(tilt);
			}
		}
		return point;
	};

	// ------------------------------------------------------------ writing

	const startWrite = (event: PointerEvent, page: PageView, name: InkTool): void => {
		const at = { x: event.clientX, y: event.clientY };
		const target = event.target as Element;
		// the pen decides by where it lands: a Board, a block (or the margin beside one), or the space between blocks
		let spot = boardOf(target, page, at);
		const bound = spot ? undefined : boundSpotAt(page, target, at.x, at.y);
		if (!spot && !bound) {
			// just under a writing area: it grows to take the stroke
			const empty = emptySpot(page, at.y);
			if (empty.roll) spot = spotOf(empty.roll, empty.afterKey, at);
		}
		const style = state.style[name];
		const color = colorOf(name);
		const plain = resolved(color, spot?.area ?? page.noteElement);
		// (its grain from where its block's starts, as big as there: the same grain when it is saved)
		const origin = spot ? spot.toScreen({ x: 0, y: 0 }) : (bound?.anchor ?? { x: 0, y: 0 });
		const scale = spot?.zoom ?? (Number(page.noteElement.dataset.oiView) || 1);
		paintColor = name === 'Pencil' && context2d ? grainFill(context2d, plain, origin, scale) : plain;
		// (a highlighter lies on the page as it will: multiplied into it, or lighter over dark paper)
		const dark = root.dataset.oiMode === 'Dark' && !spot?.area.hasAttribute('data-oi-document');
		canvas.style.mixBlendMode = name === 'Highlighter' ? (dark ? 'screen' : 'multiply') : '';
		under = dark ? 0.45 : 0.4;
		const first = pointOf(event, name);
		gesture = { kind: 'Write', page, stroke: { tool: name, color, width: style.width * (spot?.zoom ?? 1), extra: new Map(), pointList: [first] }, spot, bound, predicted: [], last: first, tip: first, time: event.timeStamp };
		paintSoon();
	};

	/** One point as the device reported it: the tip moves there, and the line, steadied, goes part of the way. */
	const addRaw = (held: Extract<Gesture, { kind: 'Write' }>, raw: InkPoint, timeStamp: number): void => {
		const smoothing = Math.max(0, Math.min(0.95, Number(host.setting('Ink.Smoothing') ?? 0.35)));
		// (how fast, from the device's own points)
		const time = timeStamp - held.time;
		if (time > 0) {
			const now = { x: (raw.x - held.tip.x) / time, y: (raw.y - held.tip.y) / time };
			held.speed = held.speed ? { x: held.speed.x * 0.5 + now.x * 0.5, y: held.speed.y * 0.5 + now.y * 0.5 } : now;
		}
		// (a pen let go of the glass reports no pressure: the last it had stays)
		held.tip = raw.pressure === undefined && held.tip.pressure !== undefined ? { ...raw, pressure: held.tip.pressure } : raw;
		held.time = timeStamp;
		const { last } = held;
		// steadied: each point goes part of the way from the last one, more of the way the faster the pen moves; at a real
		// turn all the way, so a corner stays where it was written and the line doesn't sweep across it afterwards
		const before = held.stroke.pointList.at(-2);
		const away = Math.hypot(raw.x - last.x, raw.y - last.y);
		const turned = before !== undefined && away > 1.5 && ((last.x - before.x) * (raw.x - last.x) + (last.y - before.y) * (raw.y - last.y)) / ((Math.hypot(last.x - before.x, last.y - before.y) || 1) * away) < 0.5;
		const follow = turned ? 1 : Math.min(1, 1 - smoothing + away / 40);
		const point: InkPoint = { ...raw, x: last.x + (raw.x - last.x) * follow, y: last.y + (raw.y - last.y) * follow };
		if (Math.hypot(point.x - last.x, point.y - last.y) < 0.4) return;
		held.stroke.pointList.push(point);
		held.last = point;
	};
	const moveWrite = (event: PointerEvent, held: Extract<Gesture, { kind: 'Write' }>): void => {
		// (an Apple Pencil in Safari: its touches have its points, finer than its pointer's; those are taken instead)
		if (!held.byTouch) for (const item of (event.getCoalescedEvents?.() ?? []).length > 0 ? event.getCoalescedEvents() : [event]) addRaw(held, pointOf(item, held.stroke.tool), item.timeStamp);
		held.predicted = event.pointerType === 'pen' && host.setting('Ink.Prediction') !== false ? predictedOf(held, event) : [];
		paintSoon();
	};
	/** The pen's touch moved (Safari): its points, with its force as the pressure and its slant as the tilt. */
	const moveTouch = (event: TouchEvent, held: Extract<Gesture, { kind: 'Write' }>): void => {
		const name = held.stroke.tool;
		for (const touch of event.changedTouches as unknown as Iterable<Touch & { touchType?: string; altitudeAngle?: number }>) {
			if (touch.touchType !== 'stylus') continue;
			held.byTouch = true;
			const point: InkPoint = { x: touch.clientX, y: touch.clientY };
			if (touch.force > 0) point.pressure = Math.round(Math.min(1, touch.force) * 100) / 100;
			if (name === 'Pencil' && touch.altitudeAngle !== undefined) {
				const tilt = 90 - (touch.altitudeAngle * 180) / Math.PI;
				if (tilt > 1) point.tilt = Math.round(tilt);
			}
			addRaw(held, point, event.timeStamp);
		}
		if (!held.byTouch) return;
		held.predicted = host.setting('Ink.Prediction') !== false ? predictedOf(held) : [];
		paintSoon();
	};
	/**
	 * A little ahead of the tip, only while it goes on as it went: never past a turn, nor farther than its last steps. Where
	 * the browser guesses none (Safari), from how fast the tip goes, about a frame on.
	 */
	const predictedOf = (held: Extract<Gesture, { kind: 'Write' }>, event?: PointerEvent): InkPoint[] => {
		const [before, last] = held.stroke.pointList.slice(-2);
		const back = held.stroke.pointList.at(-4);
		const given = event?.getPredictedEvents?.()[0];
		const ahead = given ? { x: given.clientX, y: given.clientY } : held.speed ? { x: held.tip.x + held.speed.x * 14, y: held.tip.y + held.speed.y * 14 } : undefined;
		if (!before || !last || !back || !ahead) return [];
		const step = { x: last.x - before.x, y: last.y - before.y };
		const earlier = { x: before.x - back.x, y: before.y - back.y };
		const next = { x: ahead.x - held.tip.x, y: ahead.y - held.tip.y };
		const along = (a: Point, b: Point): number => (a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y) || 1);
		if (along(step, next) < 0.94 || along(earlier, step) < 0.9) return [];
		const share = Math.min(1, Math.min(10, Math.hypot(step.x, step.y)) / (Math.hypot(next.x, next.y) || 1));
		return [{ ...held.tip, x: held.tip.x + next.x * share, y: held.tip.y + next.y * share }];
	};

	const endWrite = async (event: PointerEvent, done: Extract<Gesture, { kind: 'Write' }>): Promise<void> => {
		const { page, stroke, bound, tip } = done;
		// it ends where the tip was, as it was drawn, with the pressure it had (the lift itself reports none)
		const lift = { ...tip, x: event.clientX, y: event.clientY };
		for (const point of [tip, lift]) {
			const last = stroke.pointList.at(-1)!;
			if (Math.hypot(point.x - last.x, point.y - last.y) >= 0.4) stroke.pointList.push(point);
		}
		const coalesceKey = `Ink.Area.${++gestureCount}`;
		// its block draws it on the next frame: the canvas keeps it until then, so nothing flickers
		const clearSoon = (): void => void requestAnimationFrame(() => requestAnimationFrame(() => gesture?.kind !== 'Write' && clearCanvas()));
		// (only what can't be seen is dropped: kept, it looks as it did while it was written)
		const steady: Stroke = { ...stroke, pointList: simplify(stroke.pointList, 0.12) };
		// off every Board: with the ink beside it that it belongs to, whatever block it started on
		if (!done.spot) {
			const soon = performance.now() - lastBound < 1400;
			const near = boundInkNear(page, steady, (bound?.kind === 'Text' ? 10 : 24) + (soon ? 14 : 0));
			if (near.length > 0 || bound) lastBound = performance.now();
			if (near.length > 0) {
				joinBound(page.note, near, steady, coalesceKey);
				clearSoon();
				return;
			}
		}
		if (bound) {
			// on a block: drawn from its anchor, in screen px at the block's own size
			const near = (key: string): boolean => {
				const rect = page.noteElement.querySelector(`.oi-frame[data-oi-key="${key}"]`)?.getBoundingClientRect();
				const start = stroke.pointList[0]!;
				return rect !== undefined && start.x >= rect.left - 28 && start.x <= rect.right + 28 && start.y >= rect.top - 28 && start.y <= rect.bottom + 28;
			};
			writeBound(page.note, bound, steady, near, coalesceKey);
			clearSoon();
			return;
		}
		let { spot } = done;
		if (!spot) {
			// a writing area where the pen landed, as tall as needed to hold the stroke
			const top = stroke.pointList.reduce((value, point) => Math.min(value, point.y), Infinity);
			const bottom = stroke.pointList.reduce((value, point) => Math.max(value, point.y), -Infinity);
			spot = await makeArea(page, stroke.pointList[0]!, top, bottom, coalesceKey);
		}
		if (spot) {
			const board = spot;
			writeOnBoard(page.note, board, { ...stroke, width: stroke.width / board.zoom, pointList: simplify(stroke.pointList.map((point) => ({ ...point, ...board.toBoard(point) })), 0.12) }, coalesceKey);
		}
		clearSoon();
	};

	// ------------------------------------------------------------ erasing

	const eraseOn = (held: Extract<Gesture, { kind: 'Erase' }>, point: Point): void => {
		const radius = state.eraserSize / 2;
		// every few px along the way, so a fast swipe leaves nothing between
		const from = held.last;
		const steps = Math.max(1, Math.ceil(Math.hypot(point.x - from.x, point.y - from.y) / Math.max(2, radius / 2)));
		for (let index = 1; index <= steps; index++) {
			const at = { x: from.x + ((point.x - from.x) * index) / steps, y: from.y + ((point.y - from.y) * index) / steps };
			const frameList = inkFrameList(held.page).filter((frame) => {
				const rect = frame.element.getBoundingClientRect();
				return at.x >= rect.left - radius && at.x <= rect.right + radius && at.y >= rect.top - radius && at.y <= rect.bottom + radius;
			});
			if (frameList.length > 0) eraseAt(held.page.note, frameList, at, radius, { mode: state.eraser, highlighterOnly: state.highlighterOnly, coalesceKey: held.coalesceKey });
		}
		held.last = point;
	};

	// ------------------------------------------------------------ the bar's second row

	const button = (data: string, title: string, inner: string, pressed?: boolean): string => {
		const label = escapeHtml(title);
		return `<button type="button" ${data}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`} title="${label}" aria-label="${label}">${inner}</button>`;
	};
	const gap = '<span class="oi-tool-gap"></span>';
	const dot = (size: number, faint = false): string => `<span class="oi-tool-width" style="width:${size}px;height:${size}px${faint ? ';opacity:.5' : ''}"></span>`;

	const optionHtml = (name: string): string => {
		if (isInkTool(name)) {
			const style = state.style[name];
			return (
				tool.color.html('color', paletteFor(name), colorOf(name), kindOf(name)) +
				gap +
				widthList[name].map((width, index) => button(`data-width="${width}"`, [t('Thin'), t('Medium'), t('Thick')][index]!, dot(name === 'Highlighter' ? 6 + index * 3 : 3 + index * 2.5), style.width === width)).join('')
			);
		}
		return (
			button('data-eraser="Partial"', t('Only what it passes over'), escapeHtml(t('Partial')), state.eraser === 'Partial') +
			button('data-eraser="Stroke"', t('Whole strokes'), escapeHtml(t('Stroke')), state.eraser === 'Stroke') +
			button('data-highlighter-only', t('Erase highlighter only'), highlighterIcon, state.highlighterOnly) +
			gap +
			widthList.Eraser.map((size, index) => button(`data-eraser-size="${size}"`, [t('Small'), t('Medium'), t('Large')][index]!, dot(4 + index * 4, true), state.eraserSize === size)).join('')
		);
	};

	const option = (name: string, pressed: HTMLElement, given?: string): void => {
		const data = pressed.dataset;
		const use = (color: string): void => {
			if (!isInkTool(name)) return;
			state.style[name].color = color;
			save();
			markCursor(name);
			tool.draw();
		};
		if (given !== undefined) {
			use(given);
			return;
		}
		if (tool.color.ask(pressed, use)) return;
		if (data.color && isInkTool(name)) state.style[name].color = data.color;
		else if (data.width && isInkTool(name)) state.style[name].width = Number(data.width);
		else if (data.eraser) state.eraser = data.eraser as PenState['eraser'];
		else if (data.highlighterOnly !== undefined) state.highlighterOnly = !state.highlighterOnly;
		else if (data.eraserSize) state.eraserSize = Number(data.eraserSize);
		save();
		markCursor(name);
	};
	const markCursor = (name: string | undefined): void => {
		const page = tool.page();
		const note = page?.noteElement;
		if (!name || !note) return;
		for (const element of document.querySelectorAll('[data-oi-pen-page]')) element.removeAttribute('data-oi-pen-page');
		(page.pageElement.closest('.view-content') ?? page.pageElement).setAttribute('data-oi-pen-page', '');
		const style = isInkTool(name) ? state.style[name] : undefined;
		const zoom = Number(note.dataset.oiView) || 1;
		root.style.setProperty('--oi-pen-cursor', style ? cursorOf(style.width * zoom, resolved(colorOf(name as InkTool), note)) : 'none');
		ring.style.width = ring.style.height = `${Math.max(6, state.eraserSize)}px`;
		ring.style.margin = `${-Math.max(6, state.eraserSize) / 2}px 0 0 -${Math.max(6, state.eraserSize) / 2}px`;
	};

	// ------------------------------------------------------------ strokes picked one by one

	const ghost = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	ghost.classList.add('oi-pen-ghost');
	ghost.setAttribute('aria-hidden', 'true');
	const elementOf = (page: PageView, key: string): HTMLElement | null => page.noteElement.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${key}"]`);
	const lineListOf = (page: PageView, key: string): { line: number; stroke: Stroke }[] => {
		const node = page.note.get(key);
		return node ? readInk(node, node.body).strokeList.flatMap((stroke, line) => (stroke ? [{ line, stroke }] : [])) : [];
	};

	const recolorHtml = (kind: 'Pen' | 'Highlighter'): string => tool.color.html('recolor', tool.color.list(kind), undefined, kind);

	const part: BoardPart = {
		type: 'Ink',
		at(page, point) {
			// the topmost stroke within a few px of the point; a highlighter's lets a press through to the words under it
			for (const frame of inkFrameList(page).reverse()) {
				const rect = frame.element.getBoundingClientRect();
				if (point.x < rect.left - 8 || point.x > rect.right + 8 || point.y < rect.top - 8 || point.y > rect.bottom + 8) continue;
				const local = frame.toLocal(point);
				const node = page.note.get(frame.key);
				const read = node && readInk(node, node.body);
				for (let line = (read?.strokeList.length ?? 0) - 1; line >= 0; line--) {
					const stroke = read!.strokeList[line];
					const box = read!.boxList[line];
					const reach = 5 / frame.factor;
					if (!stroke || !box || stroke.tool === 'Highlighter' || local.x < box.minX - reach || local.x > box.maxX + reach || local.y < box.minY - reach || local.y > box.maxY + reach) continue;
					if (touchStroke(stroke, local.x, local.y, reach)) return { key: frame.key, part: line };
				}
			}
			return undefined;
		},
		inside(page, polygon) {
			const map: PartMap = new Map();
			for (const frame of inkFrameList(page)) {
				const local = polygon.map((point) => frame.toLocal(point));
				const lineSet = new Set(lineListOf(page, frame.key).filter(({ stroke }) => lassoHolds(stroke, local)).map(({ line }) => line));
				if (lineSet.size > 0) map.set(frame.key, lineSet);
			}
			return map;
		},
		count: (page, key) => lineListOf(page, key).length,
		elementList: (page, partMap) => [...partMap].flatMap(([key, lineSet]) => [...lineSet].map((line) => elementOf(page, key)?.querySelector(`[data-oi-line="${line}"]`)).filter((element): element is Element => element !== null && element !== undefined)),
		transform(page, partMap) {
			// what moves follows the pointer as a copy; the strokes themselves wait, hidden
			const frameMap = new Map<string, InkFrame>();
			let html = '';
			for (const [key, lineSet] of partMap) {
				const element = elementOf(page, key);
				const frame = element ? inkFrameOf(element) : undefined;
				if (!frame) continue;
				frameMap.set(key, frame);
				for (const { line, stroke } of lineListOf(page, key)) if (lineSet.has(line)) html += strokeSvg({ ...stroke, width: stroke.width * frame.factor, pointList: stroke.pointList.map((point) => ({ ...point, ...frame.toScreen(point) })) }, line, { color: cssColorOf });
			}
			const hiddenList = part.elementList(page, partMap) as SVGElement[];
			const begin = (): void => {
				if (ghost.isConnected) return;
				ghost.innerHTML = `<g>${html}</g>`;
				document.body.append(ghost);
				for (const element of hiddenList) element.style.visibility = 'hidden';
			};
			return {
				show({ a, b, c, d, e, f }: Matrix) {
					begin();
					ghost.querySelector('g')?.setAttribute('transform', `matrix(${a} ${b} ${c} ${d} ${e} ${f})`);
				},
				end(matrix) {
					if (matrix) transformStroke(page.note, partMap, matrix, frameMap);
					// the blocks draw the strokes in their new places on the next frame; until then the copy stays
					const finish = (): void => {
						ghost.remove();
						for (const element of hiddenList) element.style.visibility = '';
					};
					if (matrix) requestAnimationFrame(finish);
					else finish();
				},
			};
		},
		remove: (page, partMap) => deleteStroke(page.note, partMap),
		source: (page, partMap) => sourceOfStroke(page.note, partMap),
		optionHtml: (page, partMap) =>
			recolorHtml([...partMap].every(([key, lineSet]) => lineListOf(page, key).every(({ line, stroke }) => !lineSet.has(line) || stroke.tool === 'Highlighter')) ? 'Highlighter' : 'Pen') +
			gap +
			// handwriting into text, math, or chemistry, read by the AI you connected
			button('data-convert', `${t('Read the handwriting as text, math, or chemistry with the AI you connected')} (${host.extension<AiReader>(aiReaderExtension)?.model?.() ?? t('Setting → AI')})`, escapeHtml(t('Convert'))),
		option(page, partMap, pressed) {
			if (tool.color.ask(pressed, (color) => color && recolorStroke(page.note, partMap, color))) return;
			if (pressed.dataset.recolor) recolorStroke(page.note, partMap, pressed.dataset.recolor);
			else if (pressed.dataset.convert !== undefined) {
				const held: PartMap = new Map(partMap);
				const rectList = part.elementList(page, held).map((element) => element.getBoundingClientRect());
				const left = Math.min(...rectList.map((rect) => rect.left));
				const top = Math.min(...rectList.map((rect) => rect.top));
				const near = new DOMRect(left, top, Math.max(...rectList.map((rect) => rect.right)) - left, Math.max(...rectList.map((rect) => rect.bottom)) - top);
				void import('./convert').then((module) => module.convertStroke(host, page, held, near, tool.clearSelection));
			}
		},
	};

	// the eraser's ring follows the pointer over the page (not over the bar, a menu, or a mouse let go elsewhere)
	const ring = document.createElement('div');
	ring.className = 'oi-pen-ring';
	ring.dataset.oiToolUi = '';
	ring.hidden = true;
	window.addEventListener(
		'pointermove',
		(event) => {
			const over = picked === 'Eraser' && event.pointerType !== 'touch' && (event.target as Element | null)?.closest('[data-oi-pen-page]') && !(event.target as Element).closest(`[data-oi-tool-ui]:not(.oi-pen-ring), ${pressSelector}`);
			ring.hidden = !over;
			if (over) ring.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
		},
		{ capture: true, passive: true },
	);
	document.addEventListener('pointerleave', () => (ring.hidden = true));

	// the pen's colors (1 to 6) and widths (7, 8, 9) as commands, the second row's keys while a pen is in use (Setting → Hotkey)
	const penNow = (): InkTool => (isInkTool(tool.tool()) ? (tool.tool() as InkTool) : 'Pen');
	const useStyle = (change: (name: InkTool) => void): void => {
		const name = penNow();
		if (tool.tool() !== name) tool.choose(name);
		change(name);
		save();
		markCursor(name);
		tool.draw();
	};
	(['Thin', 'Medium', 'Thick'] as const).forEach((title, index) => host.registerCommand({ id: `Ink.Width.${title}`, title: `Pen: ${title.toLowerCase()}`, key: [String(index + 7)], when: 'Board.Ink', run: () => useStyle((name) => (state.style[name].width = widthList[name][index]!)) }));
	(['One', 'Two', 'Three', 'Four', 'Five', 'Six'] as const).forEach((word, index) => host.registerCommand({ id: `Ink.Color.${word}`, title: `Pen: color ${index + 1}`, key: [String(index + 1)], when: 'Board.Ink', run: () => useStyle((name) => (state.style[name].color = paletteFor(name)[index] ?? state.style[name].color)) }));

	// a real pen on a touch screen: its touch never scrolls the page (a finger's still does, unless it draws)
	window.addEventListener(
		'touchstart',
		(event) => {
			const page = picked ? tool.page() : undefined;
			const touch = event.touches[0] as (Touch & { touchType?: string }) | undefined;
			const target = event.target as Element | null;
			// (a button, a link, a field pressed with the pen is pressed: a touch kept from the page would never click it)
			if (!page || !touch || event.touches.length > 1 || target?.closest(`[data-oi-tool-ui], ${pressSelector}, input, select, textarea, label, .note-head, .find-bar`) || !(page.pageElement.closest('.view-content') ?? page.pageElement).contains(target)) return;
			if (touch.touchType === 'stylus' || fingerDraws()) event.preventDefault();
		},
		{ capture: true, passive: false },
	);
	window.addEventListener('touchmove', (event) => void (gesture?.kind === 'Write' && moveTouch(event, gesture)), { capture: true, passive: true });
	window.addEventListener('resize', () => picked && sizeCanvas());

	return {
		optionHtml,
		option,
		part,
		down(event, page, name) {
			if (event.pointerType === 'pen' && !penSeen) {
				penSeen = true;
				storage.write(penKey, 'true');
				quickCanvas();
				markFinger();
			}
			if (event.pointerType === 'touch' && !fingerDraws()) return false;
			if (isInkTool(name)) startWrite(event, page, name);
			else {
				gesture = { kind: 'Erase', page, coalesceKey: `Ink.Erase.${++gestureCount}`, last: { x: event.clientX, y: event.clientY } };
				eraseOn(gesture, gesture.last);
			}
			return true;
		},
		move(event) {
			if (gesture?.kind === 'Write') moveWrite(event, gesture);
			else if (gesture) eraseOn(gesture, { x: event.clientX, y: event.clientY });
		},
		up(event, canceled) {
			const done = gesture;
			gesture = undefined;
			if (done?.kind === 'Write' && event && !canceled) void endWrite(event, done);
			else clearCanvas();
		},
		tool(name) {
			picked = name;
			ring.hidden = true;
			if (name === 'Eraser') document.body.append(ring);
			else ring.remove();
			if (name) {
				document.body.append(canvas);
				sizeCanvas();
				root.dataset.oiPen = '';
				markCursor(name);
				markFinger();
			} else {
				gesture = undefined;
				canvas.remove();
				delete root.dataset.oiPen;
				delete root.dataset.oiPenFinger;
				root.style.removeProperty('--oi-pen-cursor');
			}
		},
	};
}

const highlighterIcon = svg('<path d="M10 3l5 5-6 6H5v-4z"/><path d="M5 14l-2 2"/>');
