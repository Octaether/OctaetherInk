// Strokes as text: one line each, the tool, its color, and its width written plainly, anything more in braces,
// then the points after the colon (the first where the stroke starts, the rest as steps from the one before):
//
//   Pen Text 2: 120 40, 3 1, 4 2, 5 0
//   Highlighter Yellow 12: 80 96, 40 0
//   Pencil #555 1.5: 60 20 .4 35, 1 1 .5 35        ← pressure third (0 to 1), the pencil's tilt fourth (degrees)
//   Pen Accent 2 {Dash: Dashed, Head: End}: 10 10, 90 0
//
// Steps keep a moved stroke cheap (only its first point changes) and the text short. A line that doesn't read
// stays in the block as it is, and isn't drawn.

import { type PropertyMap, findClosingBracket, formatInline, parseFlowMapText } from '@octaether/core-format';

export type InkTool = 'Pen' | 'Pencil' | 'Highlighter';

export interface InkPoint {
	x: number;
	y: number;
	/** 0 to 1, when the device gives it. */
	pressure?: number;
	/** The pen's tilt from upright, in degrees (the Pencil keeps it, for shading). */
	tilt?: number;
}

export interface Stroke {
	tool: InkTool;
	/** A theme color (`Text`, `Accent`), one of Ink's (`Red`, `Yellow`), or `#hex`. */
	color: string;
	/** px at 100%. */
	width: number;
	/** What is written in braces: `Dash`, `Opacity`, `Head`, `Kind`. */
	extra: PropertyMap;
	/** Where it goes, every point in the block's own units (not steps). */
	pointList: InkPoint[];
}

export interface Box {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
}

const headPattern = /^\s*(Pen|Pencil|Highlighter)\s+([^\s{:]+)\s+(\d*\.?\d+)\s*/;

/** A number as written in a stroke: up to `digit` decimals, no trailing zeros, `.6` for 0.6. */
export function writeNumber(value: number, digit = 1): string {
	const factor = 10 ** digit;
	let text = String(Math.round(value * factor) / factor);
	if (text === '-0') text = '0';
	return text.replace(/^(-?)0\./, '$1.');
}

/** A stroke's line; undefined when it doesn't read. */
export function parseStroke(line: string): Stroke | undefined {
	const head = headPattern.exec(line);
	if (!head) return undefined;
	let rest = line.slice(head[0].length);
	let extra: PropertyMap = new Map();
	if (rest.startsWith('{')) {
		const close = findClosingBracket(rest, 0);
		if (close < 0) return undefined;
		const parsed = parseFlowMapText(rest.slice(0, close + 1));
		if (parsed.problem) return undefined;
		extra = parsed.value;
		rest = rest.slice(close + 1).trimStart();
	}
	if (!rest.startsWith(':')) return undefined;
	const pointList = parsePointList(rest.slice(1));
	if (!pointList || pointList.length === 0) return undefined;
	const width = Number(head[3]);
	if (!(width > 0)) return undefined;
	return { tool: head[1] as InkTool, color: head[2]!, width, extra, pointList };
}

/** `x y [pressure [tilt]], dx dy …` → points; undefined when a number doesn't read. */
function parsePointList(text: string): InkPoint[] | undefined {
	const list: InkPoint[] = [];
	let x = 0;
	let y = 0;
	for (const part of text.split(',')) {
		const numberList = part.trim().split(/\s+/).filter(Boolean).map(Number);
		if (numberList.length === 0 && part.trim() === '') continue;
		if (numberList.length < 2 || numberList.length > 4 || numberList.some((value) => !Number.isFinite(value))) return undefined;
		x = list.length === 0 ? numberList[0]! : x + numberList[0]!;
		y = list.length === 0 ? numberList[1]! : y + numberList[1]!;
		const point: InkPoint = { x, y };
		if (numberList[2] !== undefined) point.pressure = Math.max(0, Math.min(1, numberList[2]));
		if (numberList[3] !== undefined) point.tilt = numberList[3];
		list.push(point);
	}
	return list;
}

/** The line of a stroke: points to a tenth of a unit, each step from the one before as written (so nothing drifts). */
export function writeStroke(stroke: Stroke): string {
	const head = `${stroke.tool} ${stroke.color} ${writeNumber(stroke.width, 2)}${stroke.extra.size > 0 ? ` ${formatInline(stroke.extra)}` : ''}`;
	return `${head}: ${writePointList(stroke.pointList)}`;
}

function writePointList(pointList: readonly InkPoint[]): string {
	const partList: string[] = [];
	let lastX = 0;
	let lastY = 0;
	pointList.forEach((point, index) => {
		const x = Math.round(point.x * 10) / 10;
		const y = Math.round(point.y * 10) / 10;
		let part = index === 0 ? `${writeNumber(x)} ${writeNumber(y)}` : `${writeNumber(x - lastX)} ${writeNumber(y - lastY)}`;
		if (point.pressure !== undefined || point.tilt !== undefined) part += ` ${writeNumber(point.pressure ?? 0.5, 2)}`;
		if (point.tilt !== undefined) part += ` ${writeNumber(point.tilt, 0)}`;
		partList.push(part);
		lastX = x;
		lastY = y;
	});
	return partList.join(', ');
}

/** The strokes of an Ink block's body, each with its line (lines that don't read are left out). */
export function strokeListOf(body: string): { stroke: Stroke; line: number }[] {
	const list: { stroke: Stroke; line: number }[] = [];
	body.split('\n').forEach((text, line) => {
		const stroke = parseStroke(text);
		if (stroke) list.push({ stroke, line });
	});
	return list;
}

/** A block's lines as read: the stroke of each (or none), and what it covers. */
export interface InkRead {
	body: string;
	lineList: readonly string[];
	strokeList: readonly (Stroke | undefined)[];
	boxList: readonly (Box | undefined)[];
	box: Box | undefined;
}
const readMap = new WeakMap<object, InkRead>();

/** How many lines at the start, and at the end, two lists have in common. */
export function commonEnds(before: readonly string[], after: readonly string[]): { start: number; end: number } {
	const least = Math.min(before.length, after.length);
	let start = 0;
	while (start < least && before[start] === after[start]) start++;
	let end = 0;
	while (end < least - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
	return { start, end };
}

/** A block's strokes, read once: after a change only the lines that changed are read (a page of handwriting has thousands). */
export function readInk(owner: object, body: string): InkRead {
	const known = readMap.get(owner);
	if (known?.body === body) return known;
	const lineList = body.split('\n');
	const { start, end } = known ? commonEnds(known.lineList, lineList) : { start: 0, end: 0 };
	const middle = lineList.slice(start, lineList.length - end).map(parseStroke);
	const strokeList = known ? [...known.strokeList.slice(0, start), ...middle, ...known.strokeList.slice(known.strokeList.length - end)] : middle;
	const middleBox = middle.map((stroke) => stroke && strokeBox(stroke));
	const boxList = known ? [...known.boxList.slice(0, start), ...middleBox, ...known.boxList.slice(known.boxList.length - end)] : middleBox;
	const read: InkRead = { body, lineList, strokeList, boxList, box: unionBox(boxList.filter((box) => box !== undefined)) };
	readMap.set(owner, read);
	return read;
}

/**
 * A stroke's line moved by (dx, dy): only its first point changes, the rest of the line stays as written.
 * Undefined when the line isn't a stroke.
 */
export function moveStrokeLine(line: string, dx: number, dy: number): string | undefined {
	const stroke = parseStroke(line);
	if (!stroke) return undefined;
	const colon = pointStart(line);
	const pointText = line.slice(colon + 1);
	const comma = pointText.indexOf(',');
	const first = (comma < 0 ? pointText : pointText.slice(0, comma)).trim().split(/\s+/);
	const x = Number(first[0]) + dx;
	const y = Number(first[1]) + dy;
	const moved = [writeNumber(x), writeNumber(y), ...first.slice(2)].join(' ');
	return `${line.slice(0, colon + 1)} ${moved}${comma < 0 ? '' : pointText.slice(comma)}`;
}

/** Where a stroke's points start: the colon after its head (and its braces). */
function pointStart(line: string): number {
	const head = headPattern.exec(line)!;
	let at = head[0].length;
	if (line[at] === '{') at = findClosingBracket(line, at) + 1;
	return line.indexOf(':', at);
}

/** A stroke's line in another color, or another width (the rest as written). */
export function restyleStrokeLine(line: string, change: { color?: string; width?: number }): string | undefined {
	const head = headPattern.exec(line);
	if (!head) return undefined;
	const width = change.width !== undefined ? writeNumber(change.width, 2) : head[3];
	const rest = line.slice(head[0].length);
	return `${head[1]} ${change.color ?? head[2]} ${width}${rest.startsWith('{') ? ' ' : ''}${rest}`;
}

/** How far a stroke reaches, its width included. */
export function strokeBox(stroke: Stroke): Box {
	const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
	const half = stroke.width / 2;
	for (const point of stroke.pointList) {
		box.minX = Math.min(box.minX, point.x - half);
		box.minY = Math.min(box.minY, point.y - half);
		box.maxX = Math.max(box.maxX, point.x + half);
		box.maxY = Math.max(box.maxY, point.y + half);
	}
	return box;
}

export function unionBox(boxList: readonly Box[]): Box | undefined {
	if (boxList.length === 0) return undefined;
	return boxList.reduce((all, box) => ({ minX: Math.min(all.minX, box.minX), minY: Math.min(all.minY, box.minY), maxX: Math.max(all.maxX, box.maxX), maxY: Math.max(all.maxY, box.maxY) }));
}

/** How far a point is from the segment a → b. */
export function segmentDistance(px: number, py: number, a: InkPoint, b: InkPoint): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const length = dx * dx + dy * dy;
	const share = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / length));
	return Math.hypot(px - (a.x + share * dx), py - (a.y + share * dy));
}

/** How far a point is from a stroke's edge (0 on it). */
export function strokeDistance(stroke: Stroke, x: number, y: number): number {
	const list = stroke.pointList;
	let best = list.length === 1 ? Math.hypot(list[0]!.x - x, list[0]!.y - y) : Infinity;
	for (let index = 1; index < list.length; index++) best = Math.min(best, segmentDistance(x, y, list[index - 1]!, list[index]!));
	return Math.max(0, best - stroke.width / 2);
}

/** Whether a circle at (x, y) of `radius` touches the stroke (its width counted). */
export function touchStroke(stroke: Stroke, x: number, y: number, radius: number): boolean {
	const reach = radius + stroke.width / 2;
	const list = stroke.pointList;
	if (list.length === 1) return Math.hypot(list[0]!.x - x, list[0]!.y - y) <= reach;
	for (let index = 1; index < list.length; index++) if (segmentDistance(x, y, list[index - 1]!, list[index]!) <= reach) return true;
	return false;
}

const mix = (a: InkPoint, b: InkPoint, share: number): InkPoint => {
	const point: InkPoint = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
	if (a.pressure !== undefined || b.pressure !== undefined) point.pressure = (a.pressure ?? 0.5) + ((b.pressure ?? 0.5) - (a.pressure ?? 0.5)) * share;
	if (a.tilt !== undefined || b.tilt !== undefined) point.tilt = (a.tilt ?? 0) + ((b.tilt ?? 0) - (a.tilt ?? 0)) * share;
	return point;
};

/**
 * The partial eraser: what stays of a stroke's points after a circle at (x, y) takes what it covers (the stroke's
 * width counted). A stroke cut through gives two pieces, each with a new end where it was cut. Undefined: the
 * circle didn't touch it. Pieces too short to see are dropped.
 */
export function eraseCircle(pointList: readonly InkPoint[], x: number, y: number, radius: number): InkPoint[][] | undefined {
	const inside = (point: InkPoint): boolean => Math.hypot(point.x - x, point.y - y) < radius;
	if (pointList.length === 1) return inside(pointList[0]!) ? [] : undefined;
	let touched = false;
	const pieceList: InkPoint[][] = [];
	let piece: InkPoint[] = [];
	const close = (): void => {
		if (piece.length >= 2) pieceList.push(piece);
		piece = [];
	};
	if (!inside(pointList[0]!)) piece.push(pointList[0]!);
	for (let index = 1; index < pointList.length; index++) {
		const a = pointList[index - 1]!;
		const b = pointList[index]!;
		// where the segment a → b (a + t (b − a), t in 0..1) is in the circle: t0..t1
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const fx = a.x - x;
		const fy = a.y - y;
		const qa = dx * dx + dy * dy;
		const qb = 2 * (fx * dx + fy * dy);
		const qc = fx * fx + fy * fy - radius * radius;
		const discriminant = qb * qb - 4 * qa * qc;
		if (qa === 0 || discriminant <= 0) {
			if (inside(b)) {
				touched = true;
				close();
			} else piece.push(b);
			continue;
		}
		const root = Math.sqrt(discriminant);
		const t0 = (-qb - root) / (2 * qa);
		const t1 = (-qb + root) / (2 * qa);
		if (t1 <= 0 || t0 >= 1) {
			piece.push(b);
			continue;
		}
		touched = true;
		if (t0 > 0) piece.push(mix(a, b, t0));
		close();
		if (t1 < 1) piece.push(mix(a, b, t1), b);
	}
	close();
	if (!touched) return undefined;
	return pieceList.filter((list) => pathLength(list) > 0.5);
}

export function pathLength(pointList: readonly InkPoint[]): number {
	let length = 0;
	for (let index = 1; index < pointList.length; index++) length += Math.hypot(pointList[index]!.x - pointList[index - 1]!.x, pointList[index]!.y - pointList[index - 1]!.y);
	return length;
}

/** Points the eye can't tell apart dropped (Ramer–Douglas–Peucker within `tolerance`); a point's pressure keeps it when it changes. */
export function simplify(pointList: readonly InkPoint[], tolerance: number): InkPoint[] {
	if (pointList.length <= 2) return [...pointList];
	const keep = new Uint8Array(pointList.length);
	keep[0] = 1;
	keep[pointList.length - 1] = 1;
	const stack: [number, number][] = [[0, pointList.length - 1]];
	while (stack.length > 0) {
		const [first, last] = stack.pop()!;
		let farthest = -1;
		let distance = tolerance;
		for (let index = first + 1; index < last; index++) {
			const point = pointList[index]!;
			let away = segmentDistance(point.x, point.y, pointList[first]!, pointList[last]!);
			// a change of pressure counts as distance too, so a stroke keeps its thick and thin
			if (point.pressure !== undefined) {
				const expected = mix(pointList[first]!, pointList[last]!, (index - first) / (last - first)).pressure ?? point.pressure;
				away = Math.max(away, Math.abs(point.pressure - expected) * 20 * tolerance);
			}
			if (away > distance) {
				distance = away;
				farthest = index;
			}
		}
		if (farthest >= 0) {
			keep[farthest] = 1;
			stack.push([first, farthest], [farthest, last]);
		}
	}
	return pointList.filter((_, index) => keep[index] === 1);
}

/** Whether a point is inside a closed shape (the lasso), by the even-odd rule. */
export function insidePolygon(x: number, y: number, polygon: readonly { x: number; y: number }[]): boolean {
	let inside = false;
	for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
		const a = polygon[index]!;
		const b = polygon[previous]!;
		if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
	}
	return inside;
}

/** Whether the lasso holds a stroke: most of its points inside (a stroke crossing the lasso's edge a little still counts). */
export function lassoHolds(stroke: Stroke, polygon: readonly { x: number; y: number }[]): boolean {
	const list = stroke.pointList;
	let count = 0;
	for (const point of list) if (insidePolygon(point.x, point.y, polygon)) count++;
	return count / list.length >= 0.6;
}
