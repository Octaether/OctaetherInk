// Board: a block that holds blocks and places each one where its X and Y say (px from the Board's top
// left; negative is fine, the Board grows to hold everything), or next to a named point:
//
//   Board:
//   	Chem {X: 0, Y: 0}: O@o^-:3
//   	Chem {X: 120, Y: -10}: C@c (-100 H) (<215 H) (<:250 H) -0@cb Br@br
//   	Arrow {From: o.lp, To: c}                          ← between named points of other blocks
//   	Text {Near: c, Side: Below, Gap: 6}: backside attack
//   	Arrow {X: 0, Y: 200, Length: 90}:                  ← or from a point, `Angle` degrees (0 = right)
//   		Text {Side: Below}: slow                         ← blocks inside an arrow sit along it
//
// Named points come from the blocks themselves (RenderHandle.anchor: Chem names atoms, lone pairs,
// and bonds); `^id.north` (east, south, west, center, or degrees) is a point on any block's box, and
// `a!0.5!b` a point between two names. A Board is as wide as its column, what is on it in the middle; wider than that,
// it scrolls sideways. `Height` makes it taller than what is on it (its bottom edge, dragged). Boards hold Boards.
//
// `Board {Arrange: Masonry}` is a Pinterest-style wall instead: its blocks are cards in columns about
// `ColumnWidth` wide (15em) with `Gap` between them (12px), each card going to the shortest column, in
// order, or to its own (`Lane: 2`, written when a card is dragged somewhere the order alone wouldn't put it). A whole note can be one: `Layout: Board {Arrange: Masonry}`.

import type { PropertyValue } from '@octaether/core-format';
import { type AssetResolver, type BlockTypeDefinition, type ChildFrame, type LayoutContext, type PageBackground, type RenderContext, type ResolvedBlock, installStyle, isWebSource, lazyCode, lazyRenderer, paintOn, smoothRectPath, t } from '@octaether/core-sdk';
import { type ArrowCurve, type ArrowEnd, type LabelSide, type Point, arrowCurve, arrowLabelPlace, arrowMarkup, autoCurve, nearestOnArrow, placeArrow, readAt, readHead, readKind, readSide, readTip, sampleCurve } from './arrow';
import { areaZoom, backgroundOf, boardLayoutEvent, spotOf } from './paper';
import { type Box, type Spot, edgeToward, placedOutline, readSpot } from './shape';
import { boardHost, boardKitList, openBoardTool, setupButton } from './kit';


// loaded with the first one that is drawn: a Board in pages, a note that is a canvas, a shape or an elbow arrow
const pageCode = lazyCode(() => import('./page'));
const canvasCode = lazyCode(() => import('./canvas'));
const diagramCode = lazyCode(() => import('./diagram'));
const boundCode = lazyCode(() => import('./bound'));
const patternCode = lazyCode(() => import('./pattern'));
const masonryCode = lazyCode(() => import('./masonry'));

/** A Board's paper: none, ruled, squared, dotted, triangles, or the mark's octahedra. */
export const paperLineList: readonly string[] = ['Lined', 'Grid', 'Dotted', 'Triangle', 'TriangleDot', 'Hexagon', 'Cube', 'Octahedron'];
/** The papers drawn by a tile (pattern.ts, loaded with the first). */
const tiledList: readonly string[] = ['Triangle', 'TriangleDot', 'Hexagon', 'Cube', 'Octahedron'];

export const boardStyle = `
.oi-board-area { position: relative; margin: 0.4em auto 0; gap: 0; display: block; }
.oi-board-area > .oi-frame { position: absolute; width: max-content; max-width: 28em; }
/* a block placed by X and Y, or as a card, has no margin: a heading's space above it or a list item's pull
   toward the one before (the Text module's) would move it off the place it was measured for */
.oi-board-area > .oi-frame, .oi-masonry > .oi-frame { margin: 0 !important; }
.oi-board-area > .oi-frame[data-oi-editing] { min-width: 18em; z-index: 5; }
.oi-board-area > .oi-frame .oi-chem { padding: 0; overflow: visible; }
.oi-board-area > .oi-frame[data-oi-type="Arrow"] { pointer-events: none; max-width: none; }
.oi-frame[data-oi-type="Arrow"] > .oi-child { display: block; margin: 0; position: static; }
.oi-frame[data-oi-type="Arrow"] > .oi-child > .oi-frame { position: absolute; width: max-content; max-width: 16em; box-sizing: border-box; padding-inline: 0.35em; pointer-events: auto; font-size: 0.85em; line-height: 1.3; text-align: center; }
.oi-frame[data-oi-type="Arrow"] > .oi-child > .oi-frame[data-oi-side="Center"] { background: var(--oi-color-page, var(--oi-color-background)); border-radius: 3px; }
.oi-arrow-svg { position: absolute; left: 0; top: 0; overflow: visible; color: var(--oi-chem-arrow, inherit); }
.oi-arrow-svg .oi-arrow-shape > * { pointer-events: visibleStroke; }
.oi-arrow-alone { display: block; overflow: visible; color: var(--oi-chem-arrow, inherit); }
.oi-board-head { min-height: 0; }
/* its Height is its area's, not its frame's */
.oi-frame[data-oi-type="Board"] { height: auto !important; }
/* a writing area (Paper: Roll): the column's width, paper lines when asked for */
.oi-board-area[data-oi-paper="Roll"] { margin-top: 0; border-radius: var(--oi-radius-block, 6px); background-color: var(--oi-board-paper-color, var(--oi-board-paper)); }
.oi-board-area[data-oi-paper] > .oi-frame { max-width: none; }
.oi-board-area[data-oi-lines] { --oi-board-line-gap: 2em; }
.oi-board-area[data-oi-lines="Lined"] { background-image: repeating-linear-gradient(to bottom, transparent 0 calc(var(--oi-board-line-gap) - 1px), var(--oi-board-rule) calc(var(--oi-board-line-gap) - 1px) var(--oi-board-line-gap)); }
.oi-board-area[data-oi-lines="Grid"] { background-image: linear-gradient(to bottom, var(--oi-board-rule) 1px, transparent 1px), linear-gradient(to right, var(--oi-board-rule) 1px, transparent 1px); background-size: var(--oi-board-grid-step, calc(var(--oi-board-line-gap) / 1.6)) var(--oi-board-grid-step, calc(var(--oi-board-line-gap) / 1.6)); }
.oi-board-area[data-oi-lines="Dotted"] { background-image: radial-gradient(circle, var(--oi-board-rule) 1.2px, transparent 1.5px); background-size: var(--oi-board-grid-step, calc(var(--oi-board-line-gap) / 1.6)) var(--oi-board-grid-step, calc(var(--oi-board-line-gap) / 1.6)); }
/* bound to a block (On: ^id): over the page, with no size of its own; only what is on it takes a press */
.oi-note.oi-bound { position: relative; }
/* a block whose module is off shows its text where it is short; a long one is its name, its text when pointed at (a tap on a touch screen): what is around it stays in sight */
.oi-board-area > .oi-frame[data-oi-module-off] { outline-offset: 0; max-width: 360px; }
.oi-board-area > .oi-frame[data-oi-module-off] .oi-placeholder { padding: 4px 8px; }
.oi-board-area > .oi-frame[data-oi-module-off] .oi-placeholder-label > span { display: none; }
.oi-board-area > .oi-frame[data-oi-module-off] .oi-placeholder[data-oi-long]:not(:hover, :focus-within, :focus) pre { display: none; }
.oi-board-area > .oi-frame[data-oi-module-off] .oi-placeholder[data-oi-long]:is(:hover, :focus) { position: relative; z-index: 6; background: var(--oi-color-background); box-shadow: 0 6px 20px rgb(0 0 0 / 0.16); }
.oi-note > .oi-frame[data-oi-type="Board"][data-oi-property-on] { position: absolute; left: 0; top: 0; width: 0; height: 0 !important; margin: 0 !important; padding: 0; z-index: 3; pointer-events: none; }
.oi-note > .oi-frame[data-oi-type="Board"][data-oi-property-on] > .oi-content { display: none; }
.oi-note > .oi-frame[data-oi-type="Board"][data-oi-property-on] > .oi-board-area { margin: 0; width: 0; height: 0; }
.oi-note > .oi-frame[data-oi-type="Board"][data-oi-property-on] > .oi-board-area > .oi-frame:not([data-oi-type="Arrow"]) { pointer-events: auto; }
/* a note in pages, or a canvas: the paper's button at its top right */
@media print { .oi-board-button { display: none !important; } }
/* wider than its column: it scrolls sideways in its own frame */
.oi-board-scroll { overflow-x: auto; overflow-y: hidden; }
.oi-frame[data-oi-board-blank] { outline: 1px dashed color-mix(in srgb, var(--oi-color-text-muted) 55%, transparent); outline-offset: -1px; border-radius: var(--oi-radius-block, 8px); }
.oi-board-empty { position: absolute; left: 50%; top: 4.2em; transform: translateX(-50%); width: max-content; max-width: 90%; color: var(--oi-color-text-muted); margin: 0; text-align: center; pointer-events: none; }
/* in use (its tools are on it): what there is to draw on shows, and its bottom edge can be dragged */
.oi-board-area[data-oi-open] { outline: 1px dashed var(--oi-color-border); outline-offset: -1px; border-radius: var(--oi-radius-block, 6px); }
.oi-board-resize { position: absolute; left: 0; right: 0; bottom: -7px; z-index: 7; height: 14px; cursor: ns-resize; touch-action: none; }
.oi-board-resize::after { content: ''; position: absolute; left: 50%; top: 5px; width: 44px; height: 4px; margin-left: -22px; border-radius: 2px; background: var(--oi-color-border); opacity: 0; transition: opacity 0.12s; }
.oi-frame:hover > .oi-content > .oi-board-head > .oi-board-resize::after, .oi-board-resize[data-oi-use]::after { opacity: 1; }
.oi-board-resize:hover::after, .oi-board-resize[data-oi-held]::after { background: var(--oi-color-accent); }
.oi-read-only .oi-board-resize, .oi-board-area .oi-frame .oi-board-resize { display: none; }
@media (hover: none) { .oi-board-resize::after { opacity: 1; } }
.oi-board-button { position: absolute; top: 2px; inset-inline-end: 2px; z-index: 6; display: flex; gap: 4px; opacity: 0; transition: opacity 0.12s; }
.oi-board-button > button { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; font: 500 12px/1 var(--oi-font-body); color: var(--oi-color-text-muted); background: var(--oi-color-background); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); cursor: pointer; }
.oi-frame:hover > .oi-content > .oi-board-head > .oi-board-button, .oi-board-empty + .oi-board-button, .oi-board-button:focus-within { opacity: 1; }
.oi-board-button > button:hover { color: var(--oi-color-accent); border-color: var(--oi-color-accent); }
.oi-read-only .oi-board-button, .oi-frame[data-oi-editing] > .oi-content .oi-board-button { display: none; }
@media (hover: none) { .oi-board-button { opacity: 1; } }
.oi-masonry { position: relative; display: block; margin-top: 0.4em; }
.oi-masonry > .oi-frame { position: absolute; box-sizing: border-box; padding: 0.6em 0.8em; background: var(--oi-color-card, var(--oi-color-surface1)); border: 1px solid var(--oi-board-card-border, var(--oi-color-border)); border-radius: var(--oi-radius-card, 10px); overflow: hidden; }
.oi-masonry-slot { position: absolute; box-sizing: border-box; border: 2px dashed var(--oi-color-accent); border-radius: var(--oi-radius-card, 10px); background: color-mix(in srgb, var(--oi-color-accent) 8%, transparent); }
.oi-masonry[data-oi-slot] > .oi-frame, .oi-masonry[data-oi-slot] > .oi-masonry-slot { transition: left 0.16s, top 0.16s; }
.oi-masonry > .oi-frame > .oi-content > :first-child { margin-top: 0; }
.oi-masonry > .oi-frame > .oi-content > :last-child { margin-bottom: 0; }
.oi-masonry > .oi-frame img { max-width: 100%; border-radius: max(0px, var(--oi-radius-card, 10px) - 4px); }
`;

/** A length → px: a number is px; em, px, mm, cm, and pt are read; anything else is 0. */
export function toPx(value: PropertyValue | undefined, emPx: number): number | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value !== 'string') return undefined;
	const match = /^\s*(-?\d+(?:\.\d+)?)\s*(px|em|mm|cm|pt)?\s*$/.exec(value);
	if (!match) return undefined;
	const factor = { px: 1, em: emPx, mm: 96 / 25.4, cm: 96 / 2.54, pt: 96 / 72 }[(match[2] ?? 'px') as 'px'];
	return Number(match[1]) * factor;
}

/** An arrow end: a named point, or `[x, y]` in px. */
function readEnd(value: PropertyValue | undefined): { name: string } | { point: Point } | undefined {
	if (typeof value === 'string' && value.trim() !== '') return { name: value.trim() };
	if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'number' && typeof value[1] === 'number') return { point: { x: value[0], y: value[1] } };
	return undefined;
}

/** An arrow of a diagram: between blocks, or points it was drawn between (chemistry's name atoms and bonds, or go from X and Y). */
export function isDiagramArrow(property: ReadonlyMap<string, PropertyValue>): boolean {
	const endList = [property.get('From'), property.get('To')];
	return endList.some((end) => end !== undefined) && endList.every((end) => end === undefined || Array.isArray(end) || (typeof end === 'string' && end.startsWith('^')));
}

const sideDirection: Readonly<Record<string, Point>> = { north: { x: 0, y: -1 }, south: { x: 0, y: 1 }, east: { x: 1, y: 0 }, west: { x: -1, y: 0 } };

/** An arrow as it was last drawn on its Board, in the Board's px: what text dropped near it joins, what a tool picks. */
export interface DrawnArrow {
	key: string;
	curve: ArrowCurve;
	/** An elbow arrow's corners. */
	pointList?: readonly Point[];
	/** On a Board in pages: the page it is on (from 1), whose points it is in. */
	page?: number;
}
const drawnMap = new WeakMap<HTMLElement, { list: readonly DrawnArrow[]; size: number }>();

/** The arrows drawn on a Board's area (its own, not those of Boards inside it). */
export function drawnArrowList(area: HTMLElement): readonly DrawnArrow[] {
	return drawnMap.get(area)?.list ?? [];
}

/**
 * Where text let go near an arrow goes along it: its middle, whatever part of the arrow it came near. Moved along the arrow
 * it is on already (`own`), or with `free` (Ctrl held): where it is let go. On the line of a diagram's arrow when it is right
 * over it, else above or below.
 */
export function settleLabel(property: ReadonlyMap<string, PropertyValue>, near: NearArrow, own: boolean, free: boolean): { at: number; side: LabelSide } {
	const on = near.distance < near.size * 0.7 && isDiagramArrow(property);
	return { at: own || free ? settleAt(near.at, free) : 0.5, side: on ? 'Center' : near.side };
}

/** A place along an arrow, from where something is let go: the middle pulls from close by, unless `free` (Ctrl held). */
export function settleAt(at: number, free = false): number {
	if (!free && Math.abs(at - 0.5) < 0.12) return 0.5;
	return Math.round(at * 50) / 50;
}

/** An arrow near a point: where along it, on which side, how far (in the Board's px, as `size`, an em there). */
export interface NearArrow {
	key: string;
	at: number;
	side: 'Above' | 'Below';
	distance: number;
	size: number;
}

/** The arrow of a Board nearest to a point on screen, within `reachEm` em: where along it, and on which side. */
export function arrowAt(area: HTMLElement, point: Point, reachEm: number): NearArrow | undefined {
	const drawn = drawnMap.get(area);
	if (!drawn) return undefined;
	const spot = spotOf(area, null, point);
	const own = spot.toBoard(point);
	let best: NearArrow | undefined;
	for (const arrow of drawn.list) {
		if (arrow.page !== spot.page) continue;
		const near = arrow.pointList ? diagramCode.now()?.nearestOnElbow(arrow.pointList, own, drawn.size) : nearestOnArrow(arrow.curve, own, drawn.size);
		if (near && near.distance <= reachEm * drawn.size && (!best || near.distance < best.distance)) best = { key: arrow.key, ...near, size: drawn.size };
	}
	return best;
}

function grow(box: Box, x: number, y: number): void {
	box.minX = Math.min(box.minX, x);
	box.minY = Math.min(box.minY, y);
	box.maxX = Math.max(box.maxX, x);
	box.maxY = Math.max(box.maxY, y);
}

/** The px blocks are placed in: a Board's own, or the points of one of its pages. */
export interface BoardSpace {
	/** 1em in them. */
	emPx: number;
	/** How many px of a block's CSS `translate` (it is being dragged) one of them is. */
	step: number;
	put(element: HTMLElement, x: number, y: number): void;
	turn(element: HTMLElement, turn: { rotate: number; scale: number }): void;
	/** From and to px on screen, read once the blocks are at their places. */
	measure(): { toArea(point: Point): Point; toScreen(point: Point): Point };
}

/** What each block was last given, so a layout that changes nothing for it writes nothing (hundreds of blocks, one stroke). */
const styleMap = new WeakMap<HTMLElement, string>();
function putStyle(element: HTMLElement, key: string, write: () => void): void {
	if (styleMap.get(element) === key && element.style.left !== '') return;
	styleMap.set(element, key);
	write();
}
/** An elbow arrow's way, found again only when one of its ends moved. */
const wayMap = new WeakMap<HTMLElement, { key: string; pointList: Point[] }>();
/** An arrow as last drawn. */
const markupMap = new WeakMap<HTMLElement, string>();

/**
 * Puts blocks at their X and Y (or next to a name) and draws the arrows between them, with the text along them.
 * Gives what they cover, where each was put, and the arrows as drawn.
 */
export function placeItem(childList: readonly ChildFrame[], space: BoardSpace, context: LayoutContext): { box: Box; boxList: { key: string; box: Box }[]; placeMap: Map<HTMLElement, Point>; arrowList: DrawnArrow[] } {
	const { emPx } = space;
	const blockList = childList.filter((child) => child.type !== 'Arrow');
	const arrowList = childList.filter((child) => child.type === 'Arrow');
	// where each block was put (offsetLeft rounds to whole px, so the Board keeps its own numbers)
	const placeMap = new Map<HTMLElement, Point>();
	const place = (element: HTMLElement, x: number, y: number): void => {
		placeMap.set(element, { x, y });
		space.put(element, x, y);
	};
	// turned and scaled blocks (`Rotate` in degrees, `Scale`), around their centre: CSS's own rotate and scale, so a
	// drag's translate (the app's) goes on top of them
	const turnMap = new Map<HTMLElement, { rotate: number; scale: number }>();
	for (const child of blockList) {
		// (one being turned or scaled now: as it is under the pointer)
		const [rotate, scale] = child.element.dataset.oiTurn?.split(' ').map(Number) as [number, number] ?? [Number(child.property.get('Rotate') ?? 0), Number(child.property.get('Scale') ?? 1)];
		const turn = { rotate: Number.isFinite(rotate) ? rotate : 0, scale: Number.isFinite(scale) && scale > 0 ? scale : 1 };
		space.turn(child.element, turn);
		if (turn.rotate || turn.scale !== 1) turnMap.set(child.element, turn);
	}
	// first every block at its X/Y (blocks placed next to a name wait for the names to be known)
	const nearList: ChildFrame[] = [];
	for (const child of blockList) {
		if (typeof child.property.get('Near') === 'string' && !child.property.has('X')) {
			nearList.push(child);
			place(child.element, 0, 0);
		} else place(child.element, toPx(child.property.get('X'), emPx) ?? 0, toPx(child.property.get('Y'), emPx) ?? 0);
	}
	const { toArea, toScreen } = space.measure();
	const idMap = new Map(childList.flatMap((child) => (child.id ? [[child.id, child] as const] : [])));
	const boxMap = new Map<HTMLElement, Box>();
	const shapeMap = new Map(blockList.filter((child) => child.type === 'Shape').map((child) => [child.element, child.property]));
	const boxOf = (element: HTMLElement): Box => {
		let box = boxMap.get(element);
		if (!box) {
			box = plainBoxOf(element);
			const shape = shapeMap.get(element);
			const turn = turnMap.get(element);
			// arrows meet a shape at its own edge
			if (shape) box.outline = placedOutline(shape, element.offsetWidth, element.offsetHeight, { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }, turn?.scale ?? 1, turn?.rotate ?? 0);
			boxMap.set(element, box);
		}
		return box;
	};
	const plainBoxOf = (element: HTMLElement): Box => {
		const put = placeMap.get(element) ?? { x: 0, y: 0 };
		// (a block being dragged: where it is now)
		const [dragX, dragY] = element.style.translate ? element.style.translate.split(' ').map((value) => (Number.parseFloat(value) || 0) / space.step) : [0, 0];
		const at = { x: put.x + (dragX ?? 0), y: put.y + (dragY ?? 0) };
		const width = element.offsetWidth;
		const height = element.offsetHeight;
		const turn = turnMap.get(element);
		if (!turn) return { minX: at.x, minY: at.y, maxX: at.x + width, maxY: at.y + height };
		// what a turned, scaled block covers: its box turned around the centre
		const angle = (turn.rotate * Math.PI) / 180;
		const halfX = (Math.abs((width * turn.scale) / 2) * Math.abs(Math.cos(angle))) + Math.abs((height * turn.scale) / 2) * Math.abs(Math.sin(angle));
		const halfY = (Math.abs((width * turn.scale) / 2) * Math.abs(Math.sin(angle))) + Math.abs((height * turn.scale) / 2) * Math.abs(Math.cos(angle));
		const centerX = at.x + width / 2;
		const centerY = at.y + height / 2;
		return { minX: centerX - halfX, minY: centerY - halfY, maxX: centerX + halfX, maxY: centerY + halfY };
	};
	/** A named point in the Board's own px, moved to the edge facing `toward`. */
	const resolve = (name: string, toward?: Point, depth = 0): Point | undefined => {
		if (depth > 4) return undefined;
		const between = /^\(?\s*(.+?)\s*\)?\s*!\s*(-?\d+(?:\.\d+)?)\s*!\s*\(?\s*(.+?)\s*\)?$/.exec(name);
		if (between) {
			const from = resolve(between[1]!, undefined, depth + 1);
			const to = resolve(between[3]!, undefined, depth + 1);
			const share = Number(between[2]);
			return from && to ? { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share } : undefined;
		}
		if (name.startsWith('^')) {
			const [id, side] = name.slice(1).split('.');
			const child = idMap.get(id!);
			if (!child) return undefined;
			const box = boxOf(child.element);
			const center = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
			// no side: the edge facing the other end (a diamond's or an ellipse's own), as a connector meets a shape
			if (side === undefined) return toward ? edgeToward(box, toward) : center;
			if (side === 'center') return center;
			const degree = Number(side);
			const direction = sideDirection[side] ?? (Number.isFinite(degree) ? { x: Math.cos((degree * Math.PI) / 180), y: -Math.sin((degree * Math.PI) / 180) } : undefined);
			// where the ray from the centre leaves it
			return direction && edgeToward(box, { x: center.x + direction.x, y: center.y + direction.y });
		}
		for (const child of blockList) {
			const point = child.anchor(name, toward ? toScreen(toward) : undefined);
			if (point) return toArea(point);
		}
		return undefined;
	};
	// blocks next to a name: their near edge at the name, on the chosen side
	for (const child of nearList) {
		const side = String(child.property.get('Side') ?? 'Below');
		const gap = toPx(child.property.get('Gap'), emPx) ?? 6;
		const center = resolve(String(child.property.get('Near')));
		if (!center) {
			child.element.dataset.oiProblem = `unknown name "${String(child.property.get('Near'))}"`;
			continue;
		}
		delete child.element.dataset.oiProblem;
		const direction = sideDirection[{ Above: 'north', Below: 'south', Left: 'west', Right: 'east' }[side] ?? ''] ?? { x: 0, y: 0 };
		const edge = side === 'Center' ? center : (resolve(String(child.property.get('Near')), { x: center.x + direction.x * 1000, y: center.y + direction.y * 1000 }) ?? center);
		const width = child.element.offsetWidth;
		const height = child.element.offsetHeight;
		const x = side === 'Left' ? edge.x - gap - width : side === 'Right' ? edge.x + gap : edge.x - width / 2;
		const y = side === 'Above' ? edge.y - gap - height : side === 'Below' ? edge.y + gap : edge.y - height / 2;
		place(child.element, x, y);
		boxMap.delete(child.element);
	}
	const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
	for (const child of blockList) {
		const childBox = boxOf(child.element);
		grow(box, childBox.minX, childBox.minY);
		grow(box, childBox.maxX, childBox.maxY);
	}
	// arrows: between named points (bowing away from the blocks around) or from a point
	const crowdList = blockList.map((child) => {
		const childBox = boxOf(child.element);
		return { x: (childBox.minX + childBox.maxX) / 2, y: (childBox.minY + childBox.maxY) / 2 };
	});
	const drawnList: { child: ChildFrame; curve: ArrowCurve; pointList: Point[] | undefined; box: Box }[] = [];
	/** An elbow arrow's end: the box it names (and its side), or where it is. */
	const routeEndOf = (end: ReturnType<typeof readEnd>, point: Point): { box?: Box; side?: Spot; point?: Point } => {
		const match = end && 'name' in end ? /^\^([^.]+)(?:\.(.+))?$/.exec(end.name) : null;
		const child = match ? idMap.get(match[1]!) : undefined;
		const side = readSpot(match?.[2]);
		return child && (side !== undefined || !match![2]) ? { box: boxOf(child.element), ...(side !== undefined ? { side } : {}) } : { point };
	};
	for (const child of arrowList) {
		const property = child.property;
		const fromEnd = readEnd(property.get('From'));
		const toEnd = readEnd(property.get('To'));
		const kind = readKind(property.get('Kind'));
		const startPoint = property.has('X') || property.has('Y') ? { x: toPx(property.get('X'), emPx) ?? 0, y: toPx(property.get('Y'), emPx) ?? 0 } : undefined;
		// a named end is its centre, with its edge for placeArrow; a lone pair's edge is the pair facing the way it goes
		const endOf = (end: ReturnType<typeof readEnd>): ArrowEnd | undefined => {
			if (!end) return undefined;
			if ('point' in end) return { point: end.point };
			// a lone pair's centre is its atom's, so the arrow knows which way is away from the atom
			const lonePair = /\.lp\d?$/.test(end.name);
			const center = resolve(lonePair ? end.name.replace(/\.lp\d?$/, '') : end.name);
			return center ? { point: center, edge: (toward) => resolve(end.name, toward), lonePair } : undefined;
		};
		const from = endOf(fromEnd) ?? (startPoint ? { point: startPoint } : undefined);
		let to = endOf(toEnd);
		if (from && !to && !toEnd) {
			const length = toPx(property.get('Length'), emPx) ?? 3.2 * emPx;
			const angle = (Number(property.get('Angle') ?? 0) * Math.PI) / 180;
			to = { point: { x: from.point.x + Math.cos(angle) * length, y: from.point.y - Math.sin(angle) * length } };
		}
		if (!from || !to) {
			child.element.dataset.oiProblem = 'an arrow needs From and To (names or [x, y]), or X and Y';
			child.element.style.display = 'none';
			continue;
		}
		delete child.element.dataset.oiProblem;
		child.element.style.display = '';
		const given = property.get('Curve');
		const straight = kind === 'Equilibrium' || kind === 'Retro';
		const bothNamed = from.edge !== undefined && to.edge !== undefined;
		const curveDegree = straight ? 0 : typeof given === 'number' ? given : bothNamed ? autoCurve(from.point, to.point, crowdList, emPx) : 0;
		// `Route: Elbow`: in right angles, around the boxes it joins (straight until that code is here)
		const diagram = property.get('Route') === 'Elbow' ? diagramCode.now() : undefined;
		let pointList: Point[] | undefined;
		if (diagram) {
			const start = routeEndOf(fromEnd, from.point);
			const end = routeEndOf(toEnd, to.point);
			const key = [start, end].map(({ box: at, side, point }) => (at ? [at.minX, at.minY, at.maxX, at.maxY, side, at.outline?.[1]?.x, at.outline?.[1]?.y] : [point!.x, point!.y]).join()).join('|');
			const known = wayMap.get(child.element);
			pointList = known?.key === key ? known.pointList : diagram.routeElbow(start, end, emPx);
			wayMap.set(child.element, { key, pointList });
		}
		const curve = placeArrow(from, to, property.get('Route') === 'Elbow' ? 0 : curveDegree, emPx);
		const arrowBox: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
		for (const point of pointList ?? sampleCurve(curve)) grow(arrowBox, point.x, point.y);
		const pad = 0.4 * emPx;
		arrowBox.minX -= pad;
		arrowBox.minY -= pad;
		arrowBox.maxX += pad;
		arrowBox.maxY += pad;
		drawnList.push({ child, curve, pointList, box: arrowBox });
	}
	for (const { child, curve, pointList, box: arrowBox } of drawnList) {
		const local = (point: Point): Point => ({ x: point.x - arrowBox.minX, y: point.y - arrowBox.minY });
		const localCurve: ArrowCurve = { from: local(curve.from), control1: local(curve.control1), control2: local(curve.control2), to: local(curve.to) };
		const width = arrowBox.maxX - arrowBox.minX;
		const height = arrowBox.maxY - arrowBox.minY;
		place(child.element, arrowBox.minX, arrowBox.minY);
		if (child.element.style.width !== `${width}px`) child.element.style.width = `${width}px`;
		if (child.element.style.height !== `${height}px`) child.element.style.height = `${height}px`;
		const color = child.property.get('Color');
		const colorOf = (name: string): string | undefined => paintOn(name) ?? context.resolveColor(name);
		const dash = child.property.get('Dash');
		const style: Parameters<typeof arrowMarkup>[1] = {
			kind: readKind(child.property.get('Kind')),
			head: readHead(child.property.get('Head')),
			tip: readTip(child.property.get('Tip')),
			size: emPx,
			bold: isDiagramArrow(child.property),
			...(dash === 'Dashed' || dash === 'Dotted' ? { dash } : {}),
			...(typeof color === 'string' && colorOf(color) ? { color: colorOf(color)! } : {}),
		};
		const localList = pointList?.map(local);
		const diagram = localList ? diagramCode.now() : undefined;
		const markup = diagram && localList ? diagram.elbowMarkup(localList, style, typeof child.property.get('Radius') === 'number' ? Number(child.property.get('Radius')) : undefined) : arrowMarkup(localCurve, style);
		const content = child.element.querySelector<HTMLElement>(':scope > .oi-content');
		const drawn = `${width}|${height}|${markup}`;
		if (content && (markupMap.get(content) !== drawn || !content.firstElementChild?.classList.contains('oi-arrow-svg'))) {
			markupMap.set(content, drawn);
			content.innerHTML = `<svg class="oi-arrow-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${markup}</svg>`;
		}
		grow(box, arrowBox.minX, arrowBox.minY);
		grow(box, arrowBox.maxX, arrowBox.maxY);
		// blocks inside the arrow: along it (At), above or below; ones on the same side and spot stack outward
		const outMap = new Map<string, number>();
		for (const label of child.element.querySelectorAll<HTMLElement>(':scope > .oi-child > .oi-frame')) {
			const side = readSide(label.dataset.oiSide);
			const at = readAt(Number(label.dataset.oiAt ?? 0.5));
			const spot = `${side}|${at.toFixed(2)}`;
			const out = outMap.get(spot) ?? 0;
			const own = { width: label.offsetWidth, height: label.offsetHeight };
			const { point, translate, depth } = diagram && localList ? diagram.elbowLabelPlace(localList, side, emPx, at, out, own) : arrowLabelPlace(localCurve, side, emPx, at, out, own);
			outMap.set(spot, out + depth + 2);
			label.style.left = `${point.x}px`;
			label.style.top = `${point.y}px`;
			label.style.transform = translate;
			const rect = label.getBoundingClientRect();
			const near = toArea({ x: rect.left, y: rect.top });
			const far = toArea({ x: rect.right, y: rect.bottom });
			grow(box, near.x, near.y);
			grow(box, far.x, far.y);
		}
	}
	return { box, boxList: blockList.map((child) => ({ key: child.key, box: boxOf(child.element) })), placeMap, arrowList: drawnList.map(({ child, curve, pointList }) => ({ key: child.key, curve, ...(pointList ? { pointList } : {}) })) };
}

/** Keeps the arrows of an area as drawn, for what is dropped near one and the tools. */
export function keepArrow(area: HTMLElement, list: readonly DrawnArrow[], size: number): void {
	drawnMap.set(area, { list, size });
}

/** How tall its bottom edge is being dragged to now (open.ts). */
const heldHeight = (area: HTMLElement): number | undefined => (area.dataset.oiTall === undefined ? undefined : Number(area.dataset.oiTall));

/** Lays a Board out: what is on it, then its size and how it fits its column. */
function layoutBoard(area: HTMLElement, container: ResolvedBlock, childList: readonly ChildFrame[], context: LayoutContext, root: boolean): void {
	area.classList.add('oi-board-area');
	// held while a block is dragged on it: it keeps its zoom (a Board shrunk to fit a phone stays that size), and
	// screen points are turned into its own px through that zoom
	const holding = area.dataset.oiHold !== undefined && area.dataset.oiShiftX !== undefined;
	if (!holding) area.style.zoom = '';
	const zoom = areaZoom(area);
	const emPx = Number.parseFloat(getComputedStyle(area).fontSize) || 16;
	const { box, boxList, placeMap, arrowList } = placeItem(
		childList,
		{
			emPx,
			step: 1,
			// (a canvas's blocks stay at their X and Y; a Board's are moved to its top left once that is known)
			put: (element, x, y) =>
				putStyle(element, `${x},${y}`, () => {
					element.style.left = `${x}px`;
					element.style.top = `${y}px`;
				}),
			turn: (element, turn) => {
				element.style.rotate = turn.rotate ? `${turn.rotate}deg` : '';
				element.style.scale = turn.scale !== 1 ? String(turn.scale) : '';
			},
			measure: () => {
				const rect = area.getBoundingClientRect();
				return { toArea: (point) => ({ x: (point.x - rect.left) / zoom, y: (point.y - rect.top) / zoom }), toScreen: (point) => ({ x: point.x * zoom + rect.left, y: point.y * zoom + rect.top }) };
			},
		},
		context,
	);
	keepArrow(area, arrowList, emPx);
	// a note that is a canvas: everything stays at its own X and Y, and the page is a window that moves (canvas.ts)
	if (root && container.property.get('Paper') === 'Infinite') {
		area.style.width = '';
		area.style.height = '';
		area.dataset.oiShiftX = '0';
		area.dataset.oiShiftY = '0';
		const lines = container.property.get('Lines');
		const picture = backgroundOf(container.property);
		const asset = pageSource().asset;
		canvasCode.now()?.showCanvas(area, context.note, box.minX === Infinity ? undefined : box, boxList, { lines: typeof lines === 'string' ? lines : undefined, ...paperOf(container.property, context), ...(picture ? { picture: { source: picture, url: () => (isWebSource(picture) ? Promise.resolve(picture) : (asset?.url(picture) ?? Promise.resolve(undefined))) } } : {}) }, context.setting);
		return;
	}
	// over the page (`On: ^id`): everything at its own X and Y from its block's top left (bound.ts)
	const frame = area.parentElement;
	if (container.property.has('On') && frame?.parentElement?.classList.contains('oi-note')) {
		area.dataset.oiShiftX = '0';
		area.dataset.oiShiftY = '0';
		void boundCode.load().then((code) => frame.isConnected && code.placeFloat(frame, context.note));
		return;
	}
	// a writing area (`Paper: Roll`): as wide as its column, at least `Height` tall and a little more than what is on
	// it, its top left fixed (so a stroke written stays where it was written)
	// a canvas (`Paper: Infinite`): the same, growing every way, with room past what is on it to write on
	const infinite = container.property.get('Paper') === 'Infinite';
	const roll = infinite || container.property.get('Paper') === 'Roll';
	if (roll) {
		const available = area.parentElement?.clientWidth || 600;
		const minHeight = heldHeight(area) ?? toPx(container.property.get('Height'), emPx) ?? (root ? 40 : 15) * emPx;
		const room = (infinite ? 8 : 2) * emPx;
		const contentBottom = box.maxY === -Infinity ? 0 : box.maxY + room;
		// something moved above its top: the area grows up to hold it (its blocks keep their numbers)
		const contentTop = box.minY === Infinity ? 0 : Math.min(0, box.minY - emPx);
		box.minX = infinite && box.minX !== Infinity ? Math.min(0, box.minX - emPx) : 0;
		box.minY = contentTop;
		box.maxX = infinite && box.maxX !== -Infinity ? Math.max(available, box.maxX + room) : available;
		box.maxY = Math.max(minHeight, contentBottom);
	}
	// any other Board: as wide as its column, what is on it in the middle, all of it there to draw on
	const parent = area.parentElement;
	const inside = parent?.parentElement?.closest('.oi-board-area') !== null;
	const available = inside ? 0 : (parent?.clientWidth ?? 0);
	if (!roll && !holding) {
		const least = heldHeight(area) ?? toPx(container.property.get('Height'), emPx) ?? 0;
		if (box.minX === Infinity) Object.assign(box, { minX: 0, minY: 0, maxX: inside ? 12 * emPx : available, maxY: Math.max(least, 10 * emPx) });
		else {
			const spare = Math.max(0, available - (box.maxX - box.minX)) / 2;
			// (in use: its tools have loaded open.ts)
			const open = area.dataset.oiOpen !== undefined ? openCode.now() : undefined;
			if (open) open.openBox(area, box, available, spare, emPx);
			else {
				box.minX -= spare;
				box.maxX += spare;
			}
			box.maxY = Math.max(box.maxY, box.minY + least);
		}
	}
	// a block being dragged on the Board (`data-oi-hold`): the Board keeps its top left, size, and zoom while
	// its arrows follow, so nothing else moves under the pointer; it settles when the block is let go
	if (holding) {
		box.minX = Number(area.dataset.oiShiftX);
		box.minY = Number(area.dataset.oiShiftY);
	}
	// everything moves so the top left of what's drawn is the Board's top left
	for (const child of childList) {
		if (child.element.style.display === 'none') continue;
		const at = placeMap.get(child.element) ?? { x: 0, y: 0 };
		styleMap.delete(child.element);
		child.element.style.left = `${at.x - box.minX}px`;
		child.element.style.top = `${at.y - box.minY}px`;
	}
	if (holding) return;
	const width = Math.ceil(box.maxX - box.minX);
	const height = Math.ceil(box.maxY - box.minY);
	area.style.width = `${width}px`;
	area.style.height = `${height}px`;
	area.dataset.oiShiftX = String(box.minX);
	area.dataset.oiShiftY = String(box.minY);
	if (root || roll) return;
	// wider than its column: it scrolls sideways, as big as ever (one mechanism's bonds are as long as the next one's);
	// shrunk to fit only where the setting asks for it
	const shrunk = context.setting('Board.Fit') === 'Shrink' && available > 0 && width > available ? Math.max(0.2, available / width) : 1;
	if (shrunk < 1) area.style.zoom = String(shrunk);
	parent?.classList.toggle('oi-board-scroll', available > 0 && width * shrunk > available + 1);
}

const watchMap = new WeakMap<HTMLElement, { observer: ResizeObserver; run: () => void; pending: boolean; seen: Set<Element> }>();

/**
 * Asks a free Board to lay itself out again now (dispatched on its area). The app sends it while a block is
 * dragged on the Board, so arrows and blocks placed next to a name follow the block as it moves: names are
 * read from where things are on screen, the drag's translate included. While the area has `data-oi-hold`,
 * the Board keeps its top left, size, and zoom.
 */
export { boardLayoutEvent };
const layoutRunMap = new WeakMap<HTMLElement, () => void>();

function listenForLayout(area: HTMLElement, run: () => void): void {
	if (!layoutRunMap.has(area)) {
		area.addEventListener(boardLayoutEvent, () => {
			if (area.isConnected && area.dataset.oiArrange === 'Board') layoutRunMap.get(area)?.();
		});
	}
	layoutRunMap.set(area, run);
}

/** Lays the Board out again when its column or a block in it changes size (a picture loads, fonts arrive). */
function watch(area: HTMLElement, childList: readonly ChildFrame[], run: () => void): void {
	if (typeof ResizeObserver !== 'function') return;
	let watcher = watchMap.get(area);
	if (!watcher) {
		const state = {
			run,
			pending: false,
			seen: new Set<Element>(),
			observer: new ResizeObserver(() => {
				if (state.pending) return;
				state.pending = true;
				requestAnimationFrame(() => {
					state.pending = false;
					// the area is no longer a Board's (a page switched to another layout): stop watching
					if (area.dataset.oiArrange !== 'Board') {
						state.observer.disconnect();
						watchMap.delete(area);
						return;
					}
					if (area.isConnected) state.run();
				});
			}),
		};
		watcher = state;
		watchMap.set(area, state);
	}
	watcher.run = run;
	// only what came or went (each block watched anew asks for one more layout)
	const wanted = new Set<Element>(childList.filter((child) => child.type !== 'Arrow').map((child) => child.element));
	if (area.parentElement) wanted.add(area.parentElement);
	for (const element of watcher.seen) {
		if (wanted.has(element)) continue;
		watcher.observer.unobserve(element);
		watcher.seen.delete(element);
	}
	for (const element of wanted) {
		if (watcher.seen.has(element)) continue;
		watcher.observer.observe(element);
		watcher.seen.add(element);
	}
}

/** Whether a Board is a Masonry wall (`Arrange: Masonry`) rather than free placement. */
export function isMasonry(property: ReadonlyMap<string, PropertyValue>): boolean {
	return property.get('Arrange') === 'Masonry';
}

/** A Board's own paper: how many px apart its lines are (`LineGap`), and their color (`LineColor`, a little lighter). */
export function paperOf(property: ReadonlyMap<string, PropertyValue>, context: Pick<LayoutContext, 'resolveColor'>): { gap?: number; color?: string; paper?: string } {
	const gap = property.get('LineGap');
	const name = property.get('LineColor');
	const color = typeof name === 'string' ? context.resolveColor(name) : undefined;
	const paperName = property.get('PaperColor');
	const paper = typeof paperName === 'string' ? context.resolveColor(paperName) : undefined;
	return { ...(typeof gap === 'number' && gap >= 6 && gap <= 200 ? { gap } : {}), ...(color ? { color: `color-mix(in srgb, ${color} 45%, transparent)` } : {}), ...(paper ? { paper } : {}) };
}

/** What draws a document's pages behind a Board in pages (the Ink module's), and finds its pictures, as the app gives them. */
let pageSource: () => { background?: PageBackground | undefined; asset?: AssetResolver | undefined } = () => ({});
export function usePageSource(get: typeof pageSource): void {
	pageSource = get;
}

export function arrangeBoard(area: HTMLElement, container: ResolvedBlock, childList: readonly ChildFrame[], context: LayoutContext): void {
	const root = area.classList.contains('oi-note');
	const masonry = isMasonry(container.property);
	if (!masonry && container.property.get('Paper') === 'Page') {
		area.dataset.oiArrange = 'Board';
		area.classList.add('oi-board-area');
		area.classList.remove('oi-masonry');
		delete area.dataset.oiLines;
		const run = (): void => {
			const page = pageCode.now();
			if (!page) {
				// (by then the note may be laid out some other way)
				void pageCode.load().then(() => area.isConnected && layoutRunMap.get(area) === run && area.dataset.oiArrange === 'Board' && run());
				return;
			}
			installStyle('board-page', page.pageStyle);
			const { background, asset } = pageSource();
			page.layoutPages(area, container, childList, page.withPicture(background, asset), context, () => layoutRunMap.get(area) === run && area.dataset.oiArrange === 'Board' && run());
		};
		listenForLayout(area, run);
		run();
		watch(area, childList, run);
		return;
	}
	// back from pages: they go, and the blocks' scale
	if (area.dataset.oiPaper === 'Page') pageCode.now()?.clearPages(area);
	area.dataset.oiArrange = 'Board';
	// a Board switched between Free and Masonry starts clean
	area.classList.toggle('oi-board-area', !masonry);
	area.classList.toggle('oi-masonry', masonry);
	// (not while a block is dragged on it: it holds still, whatever is drawn again meanwhile)
	if (area.dataset.oiHold === undefined) {
		area.style.width = '';
		area.style.zoom = '';
	}
	const paper = container.property.get('Paper');
	const lines = container.property.get('Lines');
	if (!masonry && (paper === 'Roll' || paper === 'Infinite')) area.dataset.oiPaper = paper;
	else delete area.dataset.oiPaper;
	if (!masonry && typeof lines === 'string' && paperLineList.includes(lines)) {
		area.dataset.oiLines = lines;
		// triangles, hexagons, cubes, octahedra: drawn by a mask, loaded with the first
		if (tiledList.includes(lines)) void patternCode.load().then((code) => installStyle('board-pattern', code.patternStyle));
	}
	else delete area.dataset.oiLines;
	// how far apart its lines are, and their color
	const own = masonry ? {} : paperOf(container.property, context);
	const setVar = (name: string, value: string | undefined): void => {
		if (value) area.style.setProperty(name, value);
		else area.style.removeProperty(name);
	};
	setVar('--oi-board-line-gap', own.gap ? `${own.gap}px` : undefined);
	setVar('--oi-board-grid-step', own.gap ? `${own.gap}px` : undefined);
	setVar('--oi-board-rule', own.color);
	setVar('--oi-board-paper-color', own.paper);
	for (const child of masonry ? [] : childList) {
		if (child.element.dataset.oiColumn === undefined) continue;
		// a card's width was the column's: back to its own
		delete child.element.dataset.oiColumn;
		child.element.style.width = '';
	}
	const run = (): void => {
		if (!masonry) return layoutBoard(area, container, childList, context, root);
		const wall = masonryCode.now();
		if (wall) wall.layoutMasonry(area, container, childList, toPx);
		else void masonryCode.load().then(() => area.isConnected && layoutRunMap.get(area) === run && area.dataset.oiArrange === 'Board' && run());
	};
	// the code an elbow arrow or a canvas needs arrives: laid out again with it
	const want = masonry ? undefined : root && paper === 'Infinite' ? canvasCode : childList.some((child) => child.property.get('Route') === 'Elbow') ? diagramCode : undefined;
	if (want && !want.now()) void want.load().then(() => area.isConnected && layoutRunMap.get(area) === run && area.dataset.oiArrange === 'Board' && run());
	run();
	watch(area, childList, run);
	listenForLayout(area, run);
}

function drawBoardHead(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): void {
	// a writing area (Paper: Roll) and pages are meant to be empty until the pen writes on them
	const paper = block.property.get('Paper');
	if (block.property.has('On')) {
		frame.replaceChildren();
		return;
	}
	const empty = block.node.childList.length === 0 && paper !== 'Roll' && paper !== 'Page' && paper !== 'Infinite';
	const sized = paper !== 'Page' && paper !== 'Infinite';
	const masonry = isMasonry(block.property);
	const emptyText = masonry ? t('Empty wall: put blocks inside it, and each one becomes a card.') : t('An empty board: press Edit board, then draw, or double-click to type.');
	frame.parentElement?.toggleAttribute('data-oi-board-blank', empty && !context.readOnly());
	frame.innerHTML = `<div class="oi-board-head">${empty ? `<p class="oi-board-empty" data-oi-s="0">${emptyText}</p>` : ''}</div>`;
	// a Masonry wall's cards are edited as a document's blocks are
	if (context.readOnly() || masonry) return;
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'oi-board-edit';
	button.dataset.oiInteractive = '';
	button.textContent = t('Edit board');
	button.title = t('Move, draw, and write on this board');
	button.addEventListener('click', () => openBoardTool('Select', false, block.key));
	const head = frame.querySelector<HTMLElement>('.oi-board-head')!;
	const row = document.createElement('div');
	row.className = 'oi-board-button';
	// a Board of one module's things only (a mechanism): its window, for that alone
	for (const { window: own } of boardKitList()) {
		const host = boardHost();
		if (!own || !host || !own.when(block.node.childList)) continue;
		const open = document.createElement('button');
		open.type = 'button';
		open.dataset.oiInteractive = '';
		open.textContent = t(own.title);
		open.title = t(own.explain);
		open.addEventListener('click', () => own.open(host, block.key));
		row.append(open);
	}
	// pages and a writing area: their paper, from here (the bar has none)
	if (paper === 'Page' || paper === 'Roll') row.prepend(setupButton(block.key));
	row.append(button);
	head.append(row);
	if (sized) head.append(growBoard(block.key, context));
}

/** Holding a Board in use, and making one taller: loaded with the tools, or the first press on a bottom edge. */
export const openCode = lazyCode(() => import('./open'));

/** The strip along a Board's bottom edge: dragged, the Board is that tall (one step); twice clicked, as tall as what is on it. */
function growBoard(key: string, context: RenderContext): HTMLElement {
	const handle = document.createElement('div');
	handle.className = 'oi-board-resize';
	handle.dataset.oiInteractive = '';
	handle.dataset.oiToolUi = '';
	handle.setAttribute('aria-hidden', 'true');
	handle.addEventListener('pointerdown', (event) => {
		if (event.button !== 0 || context.readOnly()) return;
		event.preventDefault();
		event.stopPropagation();
		handle.setPointerCapture?.(event.pointerId);
		void openCode.load().then((code) => code.dragTaller(handle, event, context));
	});
	handle.addEventListener('dblclick', (event) => {
		event.stopPropagation();
		if (context.note.get(key)?.property.has('Height')) context.setProperty('Height', undefined);
	});
	return handle;
}

/** What a Board draws in its tokens, for the theme editor: cards of a wall, a sheet of paper, two shapes of a flowchart. */
function boardTokenSample(): string {
	// a part painted with its token, and a wider clear line over an edge so it is easy to point at
	const edge = (token: string, variable: string, path: string): string => `<g data-token="${token}" fill="none" stroke-linejoin="round"><path d="${path}" stroke="var(${variable})" stroke-width="1.3"/><path d="${path}" stroke="transparent" stroke-width="7"/></g>`;
	const bar = (x: number, y: number, width: number): string => `<rect x="${x}" y="${y}" width="${width}" height="5" rx="2.5"/>`;
	const card = (y: number, height: number, lineList: readonly number[]): string =>
		`<path d="${smoothRectPath(8, y, 78, height, 8)}" fill="var(--oi-color-card)"/>${edge('Board.CardBorder', '--oi-board-card-border', smoothRectPath(8.5, y + 0.5, 77, height - 1, 8))}<g class="plain" fill="var(--oi-color-text-muted)" opacity="0.5">${lineList.map((width, index) => bar(18, y + 12 + index * 12, width)).join('')}</g>`;
	const paper = `<path data-token="Board.Paper" d="M102 8h80v114h-80z" fill="var(--oi-board-paper)" pointer-events="all"/><path class="plain" d="M102.5 8.5h79v113h-79z" fill="none" stroke="var(--oi-color-border)"/>${edge('Board.Rule', '--oi-board-rule', [26, 42, 58, 74, 90, 106].map((y) => `M110 ${y}.5h64`).join(''))}`;
	const shape = (path: string): string => `<path data-token="Board.ShapeFill" d="${path}" fill="var(--oi-board-shape-fill)" pointer-events="all"/>${edge('Board.ShapeLine', '--oi-board-shape-line', path)}`;
	return `<svg viewBox="0 0 280 130" role="img">${card(8, 66, [56, 40, 48])}${card(82, 40, [50, 34])}${paper}${shape(smoothRectPath(200, 10, 68, 32, 8))}${shape('M234 66l34 26-34 26-34-26z')}<path class="plain" d="M234 43v18M230.500 57l3.500 4.500 3.500-4.500" fill="none" stroke="var(--oi-color-text)" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export const boardType: BlockTypeDefinition = {
	name: 'Board',
	// a theme can draw cards: a Masonry page's, and a table's shown as a board or a gallery
	token: {
		'Board.CardBorder': { Light: 'var(--oi-color-border)', Dark: 'var(--oi-color-border)', title: 'Card edge' },
		'Board.Rule': { Light: '#d9dee8', Dark: '#34383f', title: 'Paper lines' },
		'Board.Paper': { Light: 'transparent', Dark: 'transparent', title: 'Paper' },
		'Board.ShapeFill': { Light: 'transparent', Dark: 'transparent', title: 'Inside of shapes' },
		'Board.ShapeLine': { Light: 'var(--oi-color-text)', Dark: 'var(--oi-color-text)', title: 'Edge of shapes' },
	},
	tokenSample: boardTokenSample,
	content: 'Item',
	guide: () => import('./guide').then((module) => module.boardGuide),
	style: boardStyle,
	render: {
		mount(frame, block, context) {
			drawBoardHead(frame, block, context);
			return {
				update(next, nextContext) {
					drawBoardHead(frame, next, nextContext);
					return 'Done';
				},
			};
		},
	},
	layout: { coordinate: 'Fixed', childPropertyList: ['X', 'Y', 'Width', 'Rotate', 'Scale', 'Layer', 'Near', 'Side', 'Gap', 'Page', 'Lane'], free: (property) => !isMasonry(property), arrange: arrangeBoard, emptyArea: (property) => !isMasonry(property), sameRoot: (before, after) => ['Arrange', 'Paper'].every((name) => before.get(name) === after.get(name)) },
	templateList: [
		{
			title: 'Board',
			icon: '▧',
			source: 'Board:\n\tText {X: 0, Y: 0}: Anything placed where you want it\n\tText {X: 220, Y: 60}: Press **Edit board**, then drag things around\n\tArrow {X: 140, Y: 34, Length: 70, Angle: -20}',
			keywordList: ['board', 'whiteboard', 'free', 'canvas', 'position', 'diagram'],
			explain: 'Blocks placed freely by X and Y, with arrows between them',
		},
		{
			title: 'Flowchart',
			icon: '◇',
			source:
				'Board:\n\tShape ^start {Radius: Full, X: 20, Y: 0, Width: 120, Height: 44}: Start\n\tShape ^ready {Kind: Diamond, X: 0, Y: 84, Width: 160, Height: 96}: Ready?\n\tShape ^work {X: 230, Y: 100, Width: 140, Height: 64}: Get ready\n\tShape ^done {Radius: Full, X: 20, Y: 224, Width: 120, Height: 44}: Done\n\tArrow {From: ^start, To: ^ready, Route: Elbow}:\n\tArrow {From: ^ready.east, To: ^work, Route: Elbow}:\n\t\tno {Side: Above}\n\tArrow {From: ^work.north, To: ^start.east, Route: Elbow}:\n\tArrow {From: ^ready, To: ^done, Route: Elbow}:\n\t\tyes {Side: Below}',
			keywordList: ['flowchart', 'diagram', 'shape', 'box', 'process', 'decision', 'chart', 'arrow'],
			explain: 'Shapes joined by arrows that follow them',
		},
		{
			title: 'Writing area',
			icon: '✎',
			source: 'Board {Paper: Roll, Height: 240, Lines: Lined}:',
			keywordList: ['ink', 'handwriting', 'pen', 'draw', 'write', 'sketch', 'paper', 'lined', 'notebook'],
			explain: 'Lined paper as wide as the page, for the pen; it grows as you write',
		},
		{
			title: 'Graph paper',
			icon: '▦',
			source: 'Board {Paper: Roll, Height: 240, Lines: Grid}:',
			keywordList: ['ink', 'grid', 'graph', 'squared', 'math', 'sketch', 'paper', 'draw'],
			explain: 'Squared paper, for math and sketches',
		},
		{
			title: 'Mood board',
			icon: '▦',
			source: 'Board {Arrange: Masonry}:\n\tText: **Ideas** go on cards, and each card finds the shortest column\n\tText: A short one\n\tText: Drag a card (Alt + drag) to put it somewhere else in the order; a picture, math, or code is a card too\n\tText: Change `ColumnWidth` and `Gap` in the header for wider or tighter columns',
			keywordList: ['masonry', 'pinterest', 'mood', 'cards', 'wall', 'board', 'gallery'],
			explain: 'Cards in columns, Pinterest style',
		},
	],
	plainText: () => '',
};

/** A shape with words in it, and any blocks under them: a flowchart's boxes. Drawn by diagram.ts. */
export const shapeType: BlockTypeDefinition = {
	name: 'Shape',
	content: 'Item',
	layout: { coordinate: 'Flow', childPropertyList: ['Width', 'Align', 'Margin'], arrange: (area) => area.classList.add('oi-flow') },
	guide: () => import('./guide').then((module) => module.shapeGuide),
	render: lazyRenderer(() => diagramCode.load().then((module) => module.shapeRenderer), '', () => diagramCode.now()?.shapeRenderer),
	edit: { kind: 'InlineText', label: true },
	plainText: (block) => block.body,
};

/** An arrow alone (outside a Board): a straight arrow of its Length. */
function drawArrowAlone(frame: HTMLElement, block: ResolvedBlock): void {
	const emPx = 16;
	const length = toPx(block.property.get('Length'), emPx) ?? 3.2 * emPx;
	const curve = arrowCurve({ x: 4, y: 12 }, { x: 4 + length, y: 12 }, 0, emPx);
	frame.innerHTML = `<svg class="oi-arrow-alone" width="${length + 8}" height="24" aria-hidden="true">${arrowMarkup(curve, { kind: readKind(block.property.get('Kind')), head: readHead(block.property.get('Head')), tip: readTip(block.property.get('Tip')), size: emPx })}</svg>`;
}

export const arrowType: BlockTypeDefinition = {
	name: 'Arrow',
	content: 'Item',
	guide: () => import('./guide').then((module) => module.arrowGuide),
	render: {
		mount(frame, block) {
			drawArrowAlone(frame, block);
			return {
				update(next) {
					drawArrowAlone(frame, next);
					return 'Done';
				},
			};
		},
	},
	// blocks inside an arrow (conditions) sit along it; the Board places them once the arrow is drawn
	layout: {
		coordinate: 'Fixed',
		childPropertyList: ['Side', 'At'],
		free: () => true,
		arrange(_area, _container, childList) {
			for (const child of childList) {
				child.element.dataset.oiSide = readSide(child.property.get('Side'));
				child.element.dataset.oiAt = String(readAt(child.property.get('At')));
			}
		},
	},
	plainText: () => '',
};
