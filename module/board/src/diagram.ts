// Flowcharts on a Board: shapes with text in them (`Shape {Kind: Diamond, Width: 140, Height: 80}: Ready?`) and arrows
// that run in right angles between them (`Arrow {From: ^a, To: ^b, Route: Elbow}`), kept off the boxes they join. An
// arrow end that names a block and no side (`^a`) takes the side that gives the shortest way, anew each time something
// moves. Loaded with the first shape or elbow arrow.

import { type RenderContext, type Renderer, type ResolvedBlock, escapeHtml, installStyle, paintOn } from '@octaether/core-sdk';
import { type ArrowCurve, type ArrowStyle, type LabelSide, type Point, arrowLabelPlace, boldHead, boldLine, headLength, headShape, nearestOnArrow } from './arrow';
import { type Box, type ShapeKind, type Side, type Spot, edgeToward, radiusOf, readShapeKind, sideNormal, sidePoint, slantOf } from './shape';

// ---------------------------------------------------------------- shapes

const n = (value: number): string => (Math.round(value * 100) / 100).toString();

/** A shape's outline as SVG, inside `width` × `height` (its line, `stroke` px wide, stays inside the box). */
export function shapeMarkup(kind: ShapeKind, width: number, height: number, radius = 0, stroke = 1.5): string {
	const i = stroke / 2;
	const w = Math.max(1, width - stroke);
	const h = Math.max(1, height - stroke);
	const r = i + w;
	const b = i + h;
	const polygon = (pointList: readonly (readonly [number, number])[]): string => `<path d="M ${pointList.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L ')} Z"/>`;
	switch (kind) {
		case 'Diamond':
			return polygon([[i + w / 2, i], [r, i + h / 2], [i + w / 2, b], [i, i + h / 2]]);
		case 'Parallelogram': {
			const slant = slantOf(kind, w, h);
			return polygon([[i + slant, i], [r, i], [r - slant, b], [i, b]]);
		}
		case 'Hexagon': {
			const slant = slantOf(kind, w, h);
			return polygon([[i + slant, i], [r - slant, i], [r, i + h / 2], [r - slant, b], [i + slant, b], [i, i + h / 2]]);
		}
		case 'Triangle':
			return polygon([[i + w / 2, i], [r, b], [i, b]]);
		case 'Ellipse':
			return `<ellipse cx="${n(i + w / 2)}" cy="${n(i + h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}"/>`;
		case 'Cylinder': {
			const lid = Math.min(h / 5, 14);
			return (
				`<path d="M ${i} ${n(i + lid)} A ${n(w / 2)} ${n(lid)} 0 0 1 ${n(r)} ${n(i + lid)} V ${n(b - lid)} A ${n(w / 2)} ${n(lid)} 0 0 1 ${i} ${n(b - lid)} Z"/>` +
				`<path d="M ${i} ${n(i + lid)} A ${n(w / 2)} ${n(lid)} 0 0 0 ${n(r)} ${n(i + lid)}" fill="none"/>`
			);
		}
		case 'Document': {
			const wave = Math.min(h / 6, 12);
			return `<path d="M ${i} ${i} H ${n(r)} V ${n(b - wave)} C ${n(i + w * 0.7)} ${n(b - wave * 2.6)} ${n(i + w * 0.35)} ${n(b + wave * 0.9)} ${i} ${n(b - wave)} Z"/>`;
		}
		default:
			return `<rect x="${i}" y="${i}" width="${n(w)}" height="${n(h)}" rx="${n(Math.min(radius, w / 2, h / 2))}"/>`;
	}
}

export const shapeStyle = `
/* its words, then any blocks in it, in the middle (or where TextPlace says); it grows when they need more than its Height */
.oi-frame[data-oi-type="Shape"] { --oi-shape-fill: var(--oi-board-shape-fill); --oi-shape-line: var(--oi-board-shape-line); position: relative; display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; max-width: none !important; height: auto !important; box-sizing: border-box; padding: var(--oi-shape-pad, 0.35em 0.7em); text-align: center; line-height: 1.35; }
.oi-board-area > .oi-frame[data-oi-type="Shape"] { position: absolute; }
.oi-frame[data-oi-type="Shape"][data-oi-shape-align="Left"] { text-align: start; }
.oi-frame[data-oi-type="Shape"][data-oi-shape-align="Right"] { text-align: end; }
.oi-frame[data-oi-type="Shape"][data-oi-shape-place="Top"] { align-content: start; }
.oi-frame[data-oi-type="Shape"][data-oi-shape-place="Bottom"] { align-content: end; }
.oi-frame[data-oi-type="Shape"] > * { grid-area: 1 / 1; min-width: 0; }
.oi-frame[data-oi-type="Shape"] > .oi-content { position: static; }
.oi-frame[data-oi-type="Shape"] > .oi-content > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: var(--oi-shape-fill); stroke: var(--oi-shape-line); stroke-linejoin: round; }
.oi-shape-text { position: relative; min-height: 1.35em; overflow-wrap: anywhere; }
.oi-shape-text p { margin: 0; }
.oi-frame[data-oi-type="Shape"] > .oi-child { position: relative; grid-area: 2 / 1; margin: 0.3em 0 0; padding: 0; gap: 0.35em; text-align: start; }
.oi-frame[data-oi-type="Shape"]:is([data-oi-shape-align="Center"], [data-oi-shape-align="Right"]) > .oi-child > .oi-frame:not([data-oi-type="Text"]) { margin-inline: auto; }
.oi-frame[data-oi-type="Shape"][data-oi-shape-filled]:not([data-oi-editing]) .oi-shape-text:empty { display: none; }
/* its words being typed: where they are drawn, the shape still around them */
.oi-board-area > .oi-frame[data-oi-type="Shape"][data-oi-editing] { min-width: 0; }
.oi-frame[data-oi-type="Shape"][data-oi-editing] > .oi-content .oi-shape-text { visibility: hidden; }
.oi-frame[data-oi-type="Shape"][data-oi-editing] > :not(.oi-content, .oi-child) { position: relative; z-index: 1; text-align: inherit; }
`;

const sizeOf = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback);

/** The room between a shape's edge and what is in it: more where its edge leans in. */
function shapePad(kind: ShapeKind, width: number, height: number): string {
	const px = (...list: number[]): string => list.map((value) => `${Math.round(value)}px`).join(' ');
	switch (kind) {
		case 'Diamond':
			return px(height * 0.14, width * 0.15);
		case 'Triangle':
			return px(height * 0.42, width * 0.2, height * 0.06);
		case 'Ellipse':
			return px(height * 0.12, width * 0.11);
		case 'Hexagon':
		case 'Parallelogram':
			return px(4, Math.max(10, width * 0.12));
		case 'Cylinder':
			return px(Math.min(height / 5, 14) * 2 + 2, 11, Math.min(height / 5, 14));
		case 'Document':
			return px(6, 11, Math.min(height / 6, 12) * 1.4 + 4);
		default:
			return px(6, 11);
	}
}

/** What the shape in a frame is, as last drawn: its edge is drawn again when the blocks in it make it taller. */
const edgeMap = new WeakMap<HTMLElement, { kind: ShapeKind; radius: unknown; key: string }>();

function drawEdge(content: HTMLElement): void {
	const frame = content.parentElement;
	const edge = edgeMap.get(content);
	const svg = content.querySelector<SVGSVGElement>(':scope > svg');
	if (!frame || !edge || !svg) return;
	const width = frame.offsetWidth || sizeOf(Number.parseFloat(frame.style.width), 140);
	const height = frame.offsetHeight || sizeOf(Number.parseFloat(frame.style.minHeight), 64);
	const key = `${edge.kind}|${width}|${height}|${String(edge.radius)}`;
	if (edge.key === key && svg.childElementCount > 0) return;
	edge.key = key;
	svg.setAttribute('viewBox', `0 0 ${n(width)} ${n(height)}`);
	svg.innerHTML = shapeMarkup(edge.kind, width, height, radiusOf(edge.radius as never, width, height));
}

function drawShape(content: HTMLElement, block: ResolvedBlock, context: RenderContext): void {
	installStyle('board-shape', shapeStyle);
	const kind = readShapeKind(block.property.get('Kind'));
	const width = sizeOf(block.property.get('Width'), 140);
	const height = sizeOf(block.property.get('Height'), kind === 'Diamond' ? 90 : 64);
	const frame = content.parentElement;
	const colorOf = (key: string): string | undefined => {
		const value = block.property.get(key);
		return typeof value === 'string' ? (value === 'None' ? 'transparent' : (paintOn(value) ?? context.resolveColor(value))) : undefined;
	};
	const fill = colorOf('Fill');
	const line = colorOf('Line');
	if (frame) {
		// a shape has a size even when its properties leave it out
		frame.style.width = `${width}px`;
		frame.style.minHeight = `${height}px`;
		frame.style.setProperty('--oi-shape-pad', shapePad(kind, width, height));
		// a color picked for the inside is laid lightly, so text on it reads in light and dark; None is none
		const set = (name: string, value: string | undefined): void => (value ? frame.style.setProperty(name, value) : void frame.style.removeProperty(name));
		set('--oi-shape-fill', fill && (fill === 'transparent' ? fill : `color-mix(in srgb, ${fill} 18%, var(--oi-color-background))`));
		set('--oi-shape-line', line ?? (fill !== 'transparent' ? fill : undefined));
		frame.dataset.oiShapeAlign = String(block.property.get('TextAlign') ?? 'Center');
		frame.dataset.oiShapePlace = String(block.property.get('TextPlace') ?? 'Middle');
		frame.toggleAttribute('data-oi-shape-filled', block.node.childList.length > 0);
	}
	const dash = block.property.get('Dash');
	const dashText = dash === 'Dashed' ? ' stroke-dasharray="6 4"' : dash === 'Dotted' ? ' stroke-dasharray="1.5 3.5" stroke-linecap="round"' : '';
	const words = block.body === '' ? '' : (context.renderInline('Text', block.body, new Map(), 0) ?? escapeHtml(block.body));
	content.innerHTML = `<svg data-oi-shape="${kind}" preserveAspectRatio="none" stroke-width="1.5"${dashText} aria-hidden="true"></svg><div class="oi-shape-text" data-oi-s="0">${words}</div>`;
	edgeMap.set(content, { kind, radius: block.property.get('Radius'), key: '' });
	drawEdge(content);
}

export const shapeRenderer: Renderer = {
	mount(content, block, context) {
		drawShape(content, block, context);
		const observer = typeof ResizeObserver === 'function' && content.parentElement ? new ResizeObserver(() => drawEdge(content)) : undefined;
		if (content.parentElement) observer?.observe(content.parentElement);
		return {
			update(next, nextContext) {
				drawShape(content, next, nextContext);
				return 'Done';
			},
			destroy: () => observer?.disconnect(),
		};
	},
};

// ---------------------------------------------------------------- elbow arrows

/** The side a place on the edge is on: the way an arrow leaves it. */
export const sideOfSpot = (box: Box, spot: Spot): Side => {
	if (typeof spot !== 'number') return spot;
	const at = spotPoint(box, spot);
	const x = (at.x - (box.minX + box.maxX) / 2) / Math.max(1, box.maxX - box.minX);
	const y = (at.y - (box.minY + box.maxY) / 2) / Math.max(1, box.maxY - box.minY);
	return Math.abs(x) >= Math.abs(y) ? (x >= 0 ? 'east' : 'west') : y >= 0 ? 'south' : 'north';
};

/** A spot's point on a block's edge. */
export function spotPoint(box: Box, spot: Spot): Point {
	if (typeof spot !== 'number') return sidePoint(box, spot);
	const angle = (spot * Math.PI) / 180;
	return edgeToward(box, { x: (box.minX + box.maxX) / 2 + Math.cos(angle) * 1000, y: (box.minY + box.maxY) / 2 - Math.sin(angle) * 1000 });
}


/** One end of an elbow arrow: a block's box (and the side, when its name says one), or a plain point. */
export interface RouteEnd {
	box?: Box;
	side?: Spot;
	point?: Point;
}

const sideList: readonly Side[] = ['east', 'west', 'south', 'north'];

/** True when a horizontal or vertical segment runs through the inside of a box. */
function crosses(a: Point, b: Point, box: Box): boolean {
	const pad = 1;
	return Math.max(a.x, b.x) > box.minX + pad && Math.min(a.x, b.x) < box.maxX - pad && Math.max(a.y, b.y) > box.minY + pad && Math.min(a.y, b.y) < box.maxY - pad;
}

function tidy(pointList: readonly Point[]): Point[] {
	const list: Point[] = [];
	for (const point of pointList) {
		const last = list.at(-1);
		if (last && Math.abs(last.x - point.x) < 0.01 && Math.abs(last.y - point.y) < 0.01) continue;
		const before = list.at(-2);
		// three in a row on one line, going the same way: the middle one says nothing
		if (last && before) {
			const sameX = Math.abs(before.x - last.x) < 0.01 && Math.abs(last.x - point.x) < 0.01 && (last.y - before.y) * (point.y - last.y) >= 0;
			const sameY = Math.abs(before.y - last.y) < 0.01 && Math.abs(last.y - point.y) < 0.01 && (last.x - before.x) * (point.x - last.x) >= 0;
			if (sameX || sameY) list.pop();
		}
		list.push(point);
	}
	return list.length > 1 ? list : [pointList[0]!, pointList.at(-1)!];
}

/** The cheapest way between two points leaving in given directions: few bends, short, through neither box. */
function wayBetween(from: Point, fromSide: Side | undefined, to: Point, toSide: Side | undefined, boxList: readonly Box[], stub: number): { pointList: Point[]; cost: number } {
	const out = (point: Point, side: Side | undefined): Point => (side ? { x: point.x + sideNormal[side].x * stub, y: point.y + sideNormal[side].y * stub } : point);
	const a = out(from, fromSide);
	const b = out(to, toSide);
	const left = Math.min(a.x, b.x, ...boxList.map((box) => box.minX - stub));
	const right = Math.max(a.x, b.x, ...boxList.map((box) => box.maxX + stub));
	const top = Math.min(a.y, b.y, ...boxList.map((box) => box.minY - stub));
	const bottom = Math.max(a.y, b.y, ...boxList.map((box) => box.maxY + stub));
	const middleList: Point[][] = [[], [{ x: a.x, y: b.y }], [{ x: b.x, y: a.y }]];
	for (const x of [(a.x + b.x) / 2, left, right]) middleList.push([{ x, y: a.y }, { x, y: b.y }]);
	for (const y of [(a.y + b.y) / 2, top, bottom]) middleList.push([{ x: a.x, y }, { x: b.x, y }]);
	let best: { pointList: Point[]; cost: number } | undefined;
	for (const middle of middleList) {
		if (middle.length === 0 && Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01) continue;
		const full = [from, a, ...middle, b, to];
		let cost = 0;
		for (let index = 1; index < full.length; index++) {
			const start = full[index - 1]!;
			const end = full[index]!;
			cost += Math.abs(end.x - start.x) + Math.abs(end.y - start.y);
			for (const box of boxList) if (crosses(start, end, box)) cost += 100_000;
			// turning straight back on itself
			const before = full[index - 2];
			if (before && (start.x - before.x) * (end.x - start.x) + (start.y - before.y) * (end.y - start.y) < -0.01) cost += 50_000;
		}
		const pointList = tidy(full);
		cost += (pointList.length - 2) * 24;
		if (!best || cost < best.cost - 0.001) best = { pointList, cost };
	}
	return best!;
}

/** An elbow arrow's corners, start to end. An end without a side takes the one that gives the cheapest way. */
export function routeElbow(from: RouteEnd, to: RouteEnd, size: number): Point[] {
	const fromSideList: (Side | undefined)[] = from.box ? (from.side !== undefined ? [sideOfSpot(from.box, from.side)] : [...sideList]) : [undefined];
	const toSideList: (Side | undefined)[] = to.box ? (to.side !== undefined ? [sideOfSpot(to.box, to.side)] : [...sideList]) : [undefined];
	const boxList = [from.box, to.box].filter((box): box is Box => box !== undefined);
	let best: { pointList: Point[]; cost: number } | undefined;
	for (const fromSide of fromSideList) {
		const start = fromSide ? spotPoint(from.box!, from.side ?? fromSide) : from.point!;
		for (const toSide of toSideList) {
			const end = toSide ? spotPoint(to.box!, to.side ?? toSide) : to.point!;
			// two boxes close together: the stubs are no longer than half the gap between them
			const gap = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
			const way = wayBetween(start, fromSide, end, toSide, boxList, Math.min(1.2 * size, Math.max(0.5 * size, gap / 2)));
			// a flowchart runs down and to the right, and out of facing sides: those win a tie
			const facing = !fromSide || !toSide || (sideNormal[fromSide].x + sideNormal[toSide].x === 0 && sideNormal[fromSide].y + sideNormal[toSide].y === 0);
			const cost = way.cost + (fromSide === 'north' || fromSide === 'west' ? 6 : 0) + (facing ? 0 : 4);
			if (!best || cost < best.cost - 0.001) best = { pointList: way.pointList, cost };
		}
	}
	return best!.pointList;
}

/** An elbow arrow drawn: its corners rounded (`corner` px: 0 is sharp), its heads as any arrow's. */
export function elbowMarkup(pointList: readonly Point[], style: ArrowStyle, corner = 0.5 * style.size): string {
	const { size } = style;
	const headSize = size * boldHead;
	const headed = style.kind !== 'Line';
	const long = style.tip === 'Open' ? 0 : headLength * headSize;
	const cut = (tip: Point, next: Point): Point => {
		const length = Math.hypot(next.x - tip.x, next.y - tip.y) || 1;
		const share = Math.min(1, (long * 0.7) / length);
		return { x: tip.x + (next.x - tip.x) * share, y: tip.y + (next.y - tip.y) * share };
	};
	const line = [...pointList];
	if (headed && style.head !== 'Start') line[line.length - 1] = cut(pointList.at(-1)!, pointList.at(-2)!);
	if (headed && style.head !== 'End') line[0] = cut(pointList[0]!, pointList[1]!);
	let path = `M ${n(line[0]!.x)} ${n(line[0]!.y)}`;
	for (let index = 1; index < line.length - 1; index++) {
		const before = line[index - 1]!;
		const at = line[index]!;
		const after = line[index + 1]!;
		const inLength = Math.hypot(at.x - before.x, at.y - before.y) || 1;
		const outLength = Math.hypot(after.x - at.x, after.y - at.y) || 1;
		const radius = Math.min(corner, inLength / 2, outLength / 2);
		if (radius < 0.5) {
			path += ` L ${n(at.x)} ${n(at.y)}`;
			continue;
		}
		const start = { x: at.x - ((at.x - before.x) / inLength) * radius, y: at.y - ((at.y - before.y) / inLength) * radius };
		const end = { x: at.x + ((after.x - at.x) / outLength) * radius, y: at.y + ((after.y - at.y) / outLength) * radius };
		path += ` L ${n(start.x)} ${n(start.y)} Q ${n(at.x)} ${n(at.y)} ${n(end.x)} ${n(end.y)}`;
	}
	path += ` L ${n(line.at(-1)!.x)} ${n(line.at(-1)!.y)}`;
	const dash = style.dash === 'Dashed' ? ` stroke-dasharray="${n(0.3 * size)} ${n(0.22 * size)}"` : style.dash === 'Dotted' ? ` stroke-dasharray="0.01 ${n(0.2 * size)}"` : '';
	const color = style.color ? ` style="color: ${style.color.replace(/["<>]/g, '')}"` : '';
	const headList: string[] = [];
	if (headed && style.head !== 'Start') headList.push(headShape(pointList.at(-1)!, pointList.at(-2)!, style.tip === 'Open' ? 'Line' : 'Pair', headSize));
	if (headed && style.head !== 'End') headList.push(headShape(pointList[0]!, pointList[1]!, style.tip === 'Open' ? 'Line' : 'Pair', headSize));
	return `<g class="oi-arrow-shape" stroke="currentColor" stroke-width="${n(boldLine * size)}" stroke-linecap="round" stroke-linejoin="${corner < 0.5 ? 'miter' : 'round'}"${color}><path d="${path}" fill="none"${dash}/>${headList.join('')}</g>`;
}

const straight = (from: Point, to: Point): ArrowCurve => ({
	from,
	control1: { x: from.x + (to.x - from.x) / 3, y: from.y + (to.y - from.y) / 3 },
	control2: { x: from.x + ((to.x - from.x) * 2) / 3, y: from.y + ((to.y - from.y) * 2) / 3 },
	to,
});

const lengthListOf = (pointList: readonly Point[]): number[] => pointList.slice(1).map((point, index) => Math.hypot(point.x - pointList[index]!.x, point.y - pointList[index]!.y));

/** Where text along an elbow arrow goes (as arrowLabelPlace does on a curve): `at` is a share of its whole length. */
export function elbowLabelPlace(pointList: readonly Point[], side: LabelSide, size: number, at: number, out: number, box: { width: number; height: number }): ReturnType<typeof arrowLabelPlace> {
	const lengthList = lengthListOf(pointList);
	let rest = at * lengthList.reduce((sum, length) => sum + length, 0);
	let index = 0;
	while (index < lengthList.length - 1 && rest > lengthList[index]!) rest -= lengthList[index++]!;
	let length = lengthList[index]!;
	if (at === 0.5) {
		// in the middle: of the run the middle is on, or of the longest one when that is too short for the words
		const across = (item: number): boolean => Math.abs(pointList[item + 1]!.x - pointList[item]!.x) > Math.abs(pointList[item + 1]!.y - pointList[item]!.y);
		const fits = (item: number): boolean => lengthList[item]! >= (across(item) ? box.width : box.height) + size;
		if (!fits(index)) {
			const longest = lengthList.reduce((best, _, item) => ((fits(item) ? 1e6 : 0) + lengthList[item]! > (fits(best) ? 1e6 : 0) + lengthList[best]! ? item : best), index);
			index = longest;
			length = lengthList[index]!;
		}
		rest = length / 2;
	}
	return arrowLabelPlace(straight(pointList[index]!, pointList[index + 1]!), side, size, length > 0 ? Math.min(1, rest / length) : 0, out, box);
}

export function nearestOnElbow(pointList: readonly Point[], point: Point, size: number): { at: number; distance: number; side: 'Above' | 'Below' } {
	let best: { at: number; distance: number; side: 'Above' | 'Below' } = { at: 0.5, distance: Infinity, side: 'Above' };
	const lengthList = lengthListOf(pointList);
	const total = lengthList.reduce((sum, length) => sum + length, 0) || 1;
	let before = 0;
	lengthList.forEach((length, index) => {
		const near = nearestOnArrow(straight(pointList[index]!, pointList[index + 1]!), point, size);
		if (near.distance < best.distance) best = { ...near, at: (before + near.at * length) / total };
		before += length;
	});
	return best;
}
