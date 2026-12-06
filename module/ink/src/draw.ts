// How strokes look: the same shapes on the page (SVG), while the pen is down (a canvas, through Path2D), and in an
// exported PDF or slide deck (the path's text). A Pen stroke with pressure is a filled outline that is wider where
// the pen pressed harder; without pressure (a mouse) it is a line of its width. A Pencil is grainy and lighter, and
// wider when tilted; a Highlighter is a wide see-through line drawn under everything else.

import { type InkPoint, type Stroke, writeNumber } from './stroke';

const n = (value: number): string => writeNumber(value, 2);

/** Whether a stroke is drawn as a filled outline (its width changes along it) rather than a line of one width. */
export function isOutline(stroke: Stroke): boolean {
	if (stroke.tool === 'Highlighter' || stroke.extra.has('Dash')) return false;
	return stroke.pointList.some((point) => point.pressure !== undefined || point.tilt !== undefined);
}

/** The half-width at a point: pressure makes a Pen thicker or thinner around its width, tilt widens a Pencil. */
export function radiusAt(stroke: Stroke, point: InkPoint): number {
	const half = stroke.width / 2;
	const pressure = point.pressure ?? 0.5;
	// (a pencil laid on its side shades wide: little at first, then more and more, to five times as wide nearly flat)
	if (stroke.tool === 'Pencil') return half * (0.6 + 0.8 * pressure) * (1 + 5 * Math.pow(Math.min(85, point.tilt ?? 0) / 90, 1.6));
	return half * (0.35 + 1.3 * pressure);
}

/**
 * Where a stroke's line bends: around each point between its ends, from `start` to `end` with the point as the curve's
 * handle. The gentler the turn, the longer the curve (up to the middles of the lines on both sides); it never cuts a
 * corner by more than about half a px, so a V stays a V however few points are kept of it.
 */
export function bendList(list: readonly { x: number; y: number }[]): { start: { x: number; y: number }; at: { x: number; y: number }; end: { x: number; y: number } }[] {
	const result: ReturnType<typeof bendList> = [];
	for (let index = 1; index < list.length - 1; index++) {
		const before = list[index - 1]!;
		const at = list[index]!;
		const after = list[index + 1]!;
		const a = { x: at.x - before.x, y: at.y - before.y };
		const b = { x: after.x - at.x, y: after.y - at.y };
		const inLength = Math.hypot(a.x, a.y) || 1e-6;
		const outLength = Math.hypot(b.x, b.y) || 1e-6;
		const turn = Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
		const reach = Math.max(0.6, 1 / Math.max(1e-6, Math.tan(Math.min(turn, 3.1) / 2)));
		const back = Math.min(0.5, reach / inLength);
		const on = Math.min(0.5, reach / outLength);
		result.push({ start: { x: at.x - a.x * back, y: at.y - a.y * back }, at, end: { x: at.x + b.x * on, y: at.y + b.y * on } });
	}
	return result;
}

/**
 * The points a little steadier where the line runs on (a slow hand's wobble evened out), each where it was at a real turn
 * (more than about 35°), so corners stay corners. Drawn so, while it is written and after, alike.
 */
export function steadied<T extends { x: number; y: number }>(list: readonly T[]): T[] {
	if (list.length < 3) return [...list];
	const result = [...list];
	for (let index = 1; index < list.length - 1; index++) {
		const before = list[index - 1]!;
		const at = list[index]!;
		const after = list[index + 1]!;
		const a = { x: at.x - before.x, y: at.y - before.y };
		const b = { x: after.x - at.x, y: after.y - at.y };
		const along = (a.x * b.x + a.y * b.y) / ((Math.hypot(a.x, a.y) || 1) * (Math.hypot(b.x, b.y) || 1));
		if (along > 0.82) result[index] = { ...at, x: (before.x + 2 * at.x + after.x) / 4, y: (before.y + 2 * at.y + after.y) / 4 };
	}
	return result;
}

/** A smooth path through points: straight from the first, bent around those between, straight to the last. */
function smoothThrough(list: readonly { x: number; y: number }[], start: 'M' | 'L'): string {
	if (list.length === 0) return '';
	let path = `${start}${n(list[0]!.x)} ${n(list[0]!.y)}`;
	if (list.length === 2) return `${path}L${n(list[1]!.x)} ${n(list[1]!.y)}`;
	let reached = list[0]!;
	for (const { start: from, at, end } of bendList(list)) {
		// (where two bends meet there is no straight part between them)
		if (Math.hypot(from.x - reached.x, from.y - reached.y) > 0.02) path += `L${n(from.x)} ${n(from.y)}`;
		path += `Q${n(at.x)} ${n(at.y)} ${n(end.x)} ${n(end.y)}`;
		reached = end;
	}
	const last = list[list.length - 1]!;
	return `${path}L${n(last.x)} ${n(last.y)}`;
}

/** The middle line of a stroke (drawn with its width as the line's): for Highlighters, dashes, and strokes without pressure. */
export function centerPath(stroke: Stroke): string {
	const list = steadied(stroke.pointList);
	if (list.length === 1) return `M${n(list[0]!.x)} ${n(list[0]!.y)}l0 0.01`;
	return smoothThrough(list, 'M');
}

/** Both edges of a stroke whose width changes, point by point, with the half-width at each end. */
export function outlineSideList(stroke: Stroke): { leftList: { x: number; y: number }[]; rightList: { x: number; y: number }[]; startRadius: number; endRadius: number } {
	const list = steadied(stroke.pointList);
	const leftList: { x: number; y: number }[] = [];
	const rightList: { x: number; y: number }[] = [];
	// the width eased along the stroke (a pen's pressure jitters a little from one report to the next): each point's is the
	// mean of its own and its neighbors' (two each way), so the edges run smooth and the thick and thin stay
	const rawList = list.map((point) => radiusAt(stroke, point));
	const easedList = rawList.map((_, index) => {
		const from = Math.max(0, index - 2);
		const part = rawList.slice(from, Math.min(rawList.length, index + 3));
		return part.reduce((sum, value) => sum + value, 0) / part.length;
	});
	const radiusList: number[] = [];
	for (let index = 0; index < list.length; index++) {
		const before = list[Math.max(0, index - 1)]!;
		const after = list[Math.min(list.length - 1, index + 1)]!;
		let dx = after.x - before.x;
		let dy = after.y - before.y;
		const length = Math.hypot(dx, dy) || 1;
		dx /= length;
		dy /= length;
		const point = list[index]!;
		const radius = easedList[index]!;
		radiusList.push(radius);
		leftList.push({ x: point.x - dy * radius, y: point.y + dx * radius });
		rightList.push({ x: point.x + dy * radius, y: point.y - dx * radius });
	}
	return { leftList, rightList, startRadius: radiusList[0] ?? 0, endRadius: radiusList[radiusList.length - 1] ?? 0 };
}

/** The outline of a stroke whose width changes (pressure, tilt), with round ends: filled, not stroked. */
export function outlinePath(stroke: Stroke): string {
	const list = stroke.pointList;
	if (list.length === 1) {
		const point = list[0]!;
		const radius = radiusAt(stroke, point);
		return `M${n(point.x - radius)} ${n(point.y)}a${n(radius)} ${n(radius)} 0 1 0 ${n(radius * 2)} 0a${n(radius)} ${n(radius)} 0 1 0 ${n(-radius * 2)} 0Z`;
	}
	const { leftList, rightList, startRadius, endRadius } = outlineSideList(stroke);
	const rightBack = rightList.reverse();
	return (
		smoothThrough(leftList, 'M') +
		`A${n(endRadius)} ${n(endRadius)} 0 0 0 ${n(rightBack[0]!.x)} ${n(rightBack[0]!.y)}` +
		smoothThrough(rightBack, 'L').replace(/^L[^QLA]*/, '') +
		`A${n(startRadius)} ${n(startRadius)} 0 0 0 ${n(leftList[0]!.x)} ${n(leftList[0]!.y)}Z`
	);
}

/** An arrow's head at the stroke's end (`Head: End`, `Start`, `Both`): two short lines along its direction there. */
export function headPath(stroke: Stroke): string {
	const head = stroke.extra.get('Head');
	if (head !== 'End' && head !== 'Start' && head !== 'Both') return '';
	const list = stroke.pointList;
	if (list.length < 2) return '';
	const size = Math.max(6, stroke.width * 4);
	const one = (tip: InkPoint, from: readonly InkPoint[]): string => {
		// the direction over the last few px, so a shaky end doesn't turn the head
		let back = from[0]!;
		for (const point of from) {
			back = point;
			if (Math.hypot(point.x - tip.x, point.y - tip.y) > size) break;
		}
		const angle = Math.atan2(tip.y - back.y, tip.x - back.x);
		const wing = (turn: number): string => `${n(tip.x - size * Math.cos(angle + turn))} ${n(tip.y - size * Math.sin(angle + turn))}`;
		return `M${wing(0.5)}L${n(tip.x)} ${n(tip.y)}L${wing(-0.5)}`;
	};
	let path = '';
	if (head === 'End' || head === 'Both') path += one(list[list.length - 1]!, [...list].reverse().slice(1));
	if (head === 'Start' || head === 'Both') path += one(list[0]!, list.slice(1));
	return path;
}

export interface InkPaint {
	/** A color name (`Red`, `Text`, `#hex`) → CSS. */
	color(name: string): string;
	/** The same for a pencil: its grain in that color (without it, the plain color). */
	grain?(name: string): string;
}

// ---------------------------------------------------------------- a pencil's grain

/** How big the tile of grain is, in a block's px. */
const grainSize = 32;

/** The grain of a pencil: a tile with holes in it, always the same ones. */
export const grainPath: string = (() => {
	let seed = 7;
	const random = (): number => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	let path = `M0 0h${grainSize}v${grainSize}h-${grainSize}z`;
	for (let y = 0; y < grainSize; y++) for (let x = 0; x < grainSize; x++) if (random() < 0.27) path += `M${x} ${y}h1v1h-1z`;
	return path;
})();

/** How dark it is in the holes. */
const grainBase = 0.45;

/** A pencil's grain in a color, for an SVG: `paint` is what a stroke is filled with, `html` its pattern. */
export function grainPattern(id: string, color: string): { paint: string; html: string } {
	return { paint: `url(#${id})`, html: `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${grainSize}" height="${grainSize}"><rect width="${grainSize}" height="${grainSize}" fill="${color}" opacity="${grainBase}"/><path d="${grainPath}" fill="${color}" fill-rule="evenodd"/></pattern>` };
}

/** The same grain for a canvas, at the screen's sharpness. */
export function grainFill(context: CanvasRenderingContext2D, color: string, origin: { x: number; y: number } = { x: 0, y: 0 }, scale = 1): CanvasPattern | string {
	const ratio = Math.max(1, Math.round(globalThis.devicePixelRatio || 1));
	const tile = document.createElement('canvas');
	tile.width = tile.height = grainSize * ratio;
	const own = tile.getContext('2d');
	if (!own) return color;
	own.scale(ratio, ratio);
	own.fillStyle = color;
	own.globalAlpha = grainBase;
	own.fillRect(0, 0, grainSize, grainSize);
	own.globalAlpha = 1;
	own.fill(new Path2D(grainPath), 'evenodd');
	const pattern = context.createPattern(tile, 'repeat');
	// (laid from where the block's grain starts, as big as it is there)
	pattern?.setTransform(new DOMMatrix().translate(origin.x, origin.y).scale(scale / ratio));
	return pattern ?? color;
}

/** The SVG of one stroke: `index` is its line in the block, so a click or the lasso knows which it is. */
export function strokeSvg(stroke: Stroke, line: number, paint: InkPaint): string {
	const color = (stroke.tool === 'Pencil' ? paint.grain?.(stroke.color) : undefined) ?? paint.color(stroke.color);
	const opacity = Number(stroke.extra.get('Opacity'));
	const head = headPath(stroke);
	const headSvg = head ? `<path d="${head}" fill="none" stroke="${color}" stroke-width="${n(stroke.width)}" stroke-linecap="round" stroke-linejoin="round"/>` : '';
	const opacityAttribute = Number.isFinite(opacity) && opacity > 0 && opacity < 1 ? ` opacity="${n(opacity)}"` : '';
	if (stroke.tool === 'Highlighter') {
		return `<path class="oi-ink-highlighter" data-oi-line="${line}" d="${centerPath(stroke)}" fill="none" stroke="${color}" stroke-width="${n(stroke.width)}" stroke-linecap="round" stroke-linejoin="round"${opacityAttribute}/>`;
	}
	const pencil = stroke.tool === 'Pencil' ? ' class="oi-ink-pencil"' : '';
	if (!isOutline(stroke)) {
		const dash = stroke.extra.get('Dash');
		const dashAttribute = dash === 'Dashed' ? ` stroke-dasharray="${n(stroke.width * 3)} ${n(stroke.width * 2.5)}"` : dash === 'Dotted' ? ` stroke-dasharray="0.01 ${n(stroke.width * 2)}"` : '';
		return `<g data-oi-line="${line}"${pencil}${opacityAttribute}><path d="${centerPath(stroke)}" fill="none" stroke="${color}" stroke-width="${n(stroke.width)}" stroke-linecap="round" stroke-linejoin="round"${dashAttribute}/>${headSvg}</g>`;
	}
	return `<g data-oi-line="${line}"${pencil}${opacityAttribute}><path d="${outlinePath(stroke)}" fill="${color}"/>${headSvg}</g>`;
}

/** Draws a stroke on a canvas (the stroke being written, before it is saved), as it will be drawn then. */
export function paintStroke(context: CanvasRenderingContext2D, stroke: Stroke, color: string | CanvasPattern, under = 0.4): void {
	context.save();
	// (a highlighter as see-through as on the page; the canvas itself is blended into the page there)
	if (stroke.tool === 'Highlighter') context.globalAlpha = under;
	else if (stroke.tool === 'Pencil') context.globalAlpha = 0.9;
	if (isOutline(stroke)) {
		context.fillStyle = color;
		context.fill(new Path2D(outlinePath(stroke)));
	} else {
		context.strokeStyle = color;
		context.lineWidth = stroke.width;
		context.lineCap = 'round';
		context.lineJoin = 'round';
		context.stroke(new Path2D(centerPath(stroke)));
	}
	context.restore();
}
