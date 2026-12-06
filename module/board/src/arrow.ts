// Arrow geometry and drawing, shared by the Board (in the note) and the Board editor, on a plane in
// CSS px with y pointing down. `size` is 1em in px, so heads and gaps scale with the text.
//
//   Kind  Single (a full head)  Fishhook (half a head: one electron)  Equilibrium (two harpoons, ⇌)
//         Retro (a hollow double arrow, ⇒)  NoReaction (crossed through)  Line (no head)
//   Tip   Filled (a dart), Open (two lines)
//   Curve degrees the arrow bows to the left of where it goes (negative: to the right)

export interface Point {
	x: number;
	y: number;
}

export const arrowKindList = ['Single', 'Fishhook', 'Equilibrium', 'Retro', 'NoReaction', 'Line'] as const;
export type ArrowKind = (typeof arrowKindList)[number];
export type ArrowHead = 'End' | 'Start' | 'Both';

/** A cubic Bézier from `from` to `to`; a straight arrow has its controls on the line. */
export interface ArrowCurve {
	from: Point;
	control1: Point;
	control2: Point;
	to: Point;
}

export interface ArrowStyle {
	kind: ArrowKind;
	head: ArrowHead;
	/** How its heads are drawn: a filled dart, or two lines. */
	tip?: 'Filled' | 'Open';
	/** 1em in px. */
	size: number;
	/** Between shapes: as strong as their edges, with a head to match (chemistry's are as fine as its bonds). */
	bold?: boolean;
	dash?: 'Dashed' | 'Dotted';
	/** A safe CSS color (already resolved), or undefined for the text color. */
	color?: string;
}

export function readKind(value: unknown): ArrowKind {
	return arrowKindList.find((kind) => kind === value) ?? 'Single';
}

export function readHead(value: unknown): ArrowHead {
	return value === 'Start' || value === 'Both' ? value : 'End';
}

export const readTip = (value: unknown): 'Filled' | 'Open' => (value === 'Open' ? 'Open' : 'Filled');

/** Rotates a vector by `degree` to the left as seen on screen (y down). */
function turnLeft(vector: Point, degree: number): Point {
	const radian = (degree * Math.PI) / 180;
	return { x: vector.x * Math.cos(radian) + vector.y * Math.sin(radian), y: -vector.x * Math.sin(radian) + vector.y * Math.cos(radian) };
}

/** How far the controls reach along the chord: short hops still get a visible arc. */
function armOf(length: number, size: number): number {
	return Math.max(0.42, (1.4 * size) / Math.max(length, 1e-6));
}

/** The curve between two points; `curve` = 0 is straight. */
export function arrowCurve(from: Point, to: Point, curve: number, size: number): ArrowCurve {
	const chord = { x: to.x - from.x, y: to.y - from.y };
	const length = Math.hypot(chord.x, chord.y);
	if (Math.abs(curve) < 0.01 || length < 1e-6) {
		return { from, control1: { x: from.x + chord.x / 3, y: from.y + chord.y / 3 }, control2: { x: from.x + (chord.x * 2) / 3, y: from.y + (chord.y * 2) / 3 }, to };
	}
	// the ends turn at most 75° off the chord (past 90° an arc would set off backward and loop); more Curve
	// than that reaches further instead, so the arc grows taller
	const turn = Math.sign(curve) * Math.min(Math.abs(curve), 75);
	const arm = armOf(length, size) * (1 + Math.max(0, Math.abs(curve) - 75) / 40);
	const first = turnLeft(chord, turn);
	const second = turnLeft({ x: -chord.x, y: -chord.y }, -turn);
	return { from, control1: { x: from.x + first.x * arm, y: from.y + first.y * arm }, control2: { x: to.x + second.x * arm, y: to.y + second.y * arm }, to };
}

/**
 * One end of an arrow: where it is (an atom's or a bond's centre, or a plain point) and, for a named thing,
 * its edge facing a point. A lone pair's edge is the pair facing that point.
 */
export interface ArrowEnd {
	point: Point;
	edge?: (toward: Point) => Point | undefined;
	lonePair?: boolean;
}

/** A chord between named things shorter than this (em) is a short hop, like a bond to its own atom. */
const shortChord = 2;

/**
 * An arrow between two ends, as the Board draws it in the note and in its editor. Named ends stop at the
 * edge of what they name, facing the curve; a lone pair is the one facing the arrow's middle. A short
 * hop between named things keeps an arc of some size, and one that lands on a labelled atom (a bond to
 * its own atom: the leaving group) arcs up and comes down onto the label, just past its middle.
 */
export function placeArrow(from: ArrowEnd, to: ArrowEnd, curve: number, size: number): ArrowCurve {
	const base = arrowCurve(from.point, to.point, curve, size);
	const length = Math.hypot(to.point.x - from.point.x, to.point.y - from.point.y);
	if (from.edge && to.edge && Math.abs(curve) >= 0.01 && length > 1e-6 && length < shortChord * size) return shortArc(from, to, curve, size);
	const middle = bezierPoint(base, 0.5);
	const fromEdge = from.edge?.(from.lonePair ? middle : base.control1);
	const toEdge = to.edge?.(to.lonePair ? middle : base.control2);
	const placed = { ...base, from: fromEdge ?? base.from, to: toEdge ?? base.to };
	// an arrow from (or to) a lone pair leaves its dots outward, away from the atom, then bends to where it goes,
	// so it never runs back over the pair or the label
	if (from.lonePair && fromEdge) placed.control1 = outward(from.point, fromEdge, base.control1, base.from, 1.6 * size);
	if (to.lonePair && toEdge) placed.control2 = outward(to.point, toEdge, base.control2, base.to, 1.6 * size);
	return placed;
}

/** A control point for an end at a lone pair: as far out as the curve's own (at most `most`), mostly away from the atom, partly toward that control. */
function outward(center: Point, pair: Point, control: Point, end: Point, most: number): Point {
	const unit = (x: number, y: number): Point => {
		const length = Math.hypot(x, y) || 1;
		return { x: x / length, y: y / length };
	};
	const away = unit(pair.x - center.x, pair.y - center.y);
	const toward = unit(control.x - pair.x, control.y - pair.y);
	const direction = unit(2 * away.x + toward.x, 2 * away.y + toward.y);
	const reach = Math.min(Math.hypot(control.x - end.x, control.y - end.y), most);
	return { x: pair.x + direction.x * reach, y: pair.y + direction.y * reach };
}

/** How high a short hop's arc rises (px) for a Curve: more Curve, a higher arc, all the way to 170° (about 2.4em). */
function shortLift(curve: number, size: number): number {
	return size * (0.35 + 0.012 * Math.min(Math.abs(curve), 170));
}

function shortArc(from: ArrowEnd, to: ArrowEnd, curve: number, size: number): ArrowCurve {
	const length = Math.hypot(to.point.x - from.point.x, to.point.y - from.point.y);
	const u = { x: (to.point.x - from.point.x) / length, y: (to.point.y - from.point.y) / length };
	// the side it bows to: the left of where it goes for a positive Curve
	const left = turnLeft(u, 90);
	const n = curve > 0 ? left : { x: -left.x, y: -left.y };
	const lift = shortLift(curve, size);
	const reach = (lift * 4) / 3;
	const apex = { x: (from.point.x + to.point.x) / 2 + n.x * lift, y: (from.point.y + to.point.y) / 2 + n.y * lift };
	const start = from.edge!(from.lonePair ? apex : { x: from.point.x + n.x * size, y: from.point.y + n.y * size }) ?? from.point;
	// a labelled atom is landed on from the bow's side, just past its middle, coming straight down onto it
	// (as textbooks draw a leaving group's arrow): no overshoot past where it lands
	const unitOf = (x: number, y: number): Point => {
		const length = Math.hypot(x, y) || 1;
		return { x: x / length, y: y / length };
	};
	// a tight hook: up from the bond, over, and down onto the label's top just past its middle; more Curve, a taller hook
	// it lands on the label's top just past the middle and arrives along the line to the atom's centre, so the
	// head points right at the atom
	const landing = unitOf(n.x + 0.12 * u.x, n.y + 0.12 * u.y);
	const hook = lift * 1.5;
	const farEdge = to.lonePair ? undefined : to.edge!({ x: to.point.x + landing.x * 100 * size, y: to.point.y + landing.y * 100 * size });
	if (farEdge && Math.hypot(farEdge.x - to.point.x, farEdge.y - to.point.y) > 0.3 * size) {
		return {
			from: start,
			control1: { x: start.x + n.x * hook + u.x * 0.15 * size, y: start.y + n.y * hook + u.y * 0.15 * size },
			control2: { x: farEdge.x + landing.x * hook * 0.95, y: farEdge.y + landing.y * hook * 0.95 },
			to: farEdge,
		};
	}
	// otherwise an arch over the gap, a little wider than it
	const end = to.edge!(to.lonePair ? apex : { x: to.point.x + n.x * size, y: to.point.y + n.y * size }) ?? to.point;
	return {
		from: start,
		control1: { x: start.x + n.x * reach - u.x * 0.25 * size, y: start.y + n.y * reach - u.y * 0.25 * size },
		control2: { x: end.x + n.x * reach, y: end.y + n.y * reach },
		to: end,
	};
}

/**
 * Where an arrow's bend handle goes: its middle, or, on an arrow so short that the middle crowds its ends,
 * outward from the bow until it is `minimum` px from both ends.
 */
export function arrowHandle(curve: ArrowCurve, minimum: number): Point {
	const middle = bezierPoint(curve, 0.5);
	const { from, to } = curve;
	const clear = (point: Point): boolean => Math.hypot(point.x - from.x, point.y - from.y) >= minimum && Math.hypot(point.x - to.x, point.y - to.y) >= minimum;
	if (clear(middle)) return middle;
	const bow = { x: middle.x - (from.x + to.x) / 2, y: middle.y - (from.y + to.y) / 2 };
	let length = Math.hypot(bow.x, bow.y);
	let direction = bow;
	if (length < 1e-6) {
		// straight: the left of where it goes
		const chord = Math.hypot(to.x - from.x, to.y - from.y) || 1;
		direction = { x: (to.y - from.y) / chord, y: -(to.x - from.x) / chord };
		length = 1;
	}
	const unit = { x: direction.x / length, y: direction.y / length };
	for (let step = 1; step <= 4 * minimum; step++) {
		const point = { x: middle.x + unit.x * step, y: middle.y + unit.y * step };
		if (clear(point)) return point;
	}
	return { x: middle.x + unit.x * minimum, y: middle.y + unit.y * minimum };
}

/**
 * The Curve (whole degrees, −170 to 170) whose bend handle lands nearest to `target`, by trying them: `place`
 * draws the arrow for a Curve and `handle` says where its handle is. The smallest Curve wins a tie.
 */
export function curveForHandle(place: (curve: number) => ArrowCurve | undefined, handle: (curve: ArrowCurve) => Point, target: Point): number {
	let best = { curve: 0, distance: Infinity };
	for (let magnitude = 0; magnitude <= 170; magnitude++) {
		for (const curve of magnitude === 0 ? [0] : [magnitude, -magnitude]) {
			const placed = place(curve);
			if (!placed) continue;
			const point = handle(placed);
			const distance = Math.hypot(point.x - target.x, point.y - target.y);
			if (distance < best.distance - 1e-6) best = { curve, distance };
		}
	}
	return best.curve;
}

export function bezierPoint(curve: ArrowCurve, t: number): Point {
	const s = 1 - t;
	return {
		x: s * s * s * curve.from.x + 3 * s * s * t * curve.control1.x + 3 * s * t * t * curve.control2.x + t * t * t * curve.to.x,
		y: s * s * s * curve.from.y + 3 * s * s * t * curve.control1.y + 3 * s * t * t * curve.control2.y + t * t * t * curve.to.y,
	};
}

/** Points along the curve, for hit tests and boxes. */
export function sampleCurve(curve: ArrowCurve, count = 16): Point[] {
	return Array.from({ length: count + 1 }, (_, index) => bezierPoint(curve, index / count));
}

/**
 * Which way an arrow between two points should bow when no Curve is given: away from the
 * crowd (the centres of what's around), up when it's even.
 */
export function autoCurve(from: Point, to: Point, crowdList: readonly Point[], size: number): number {
	const crowd = (curve: number): number => {
		const apex = bezierPoint(arrowCurve(from, to, curve, size), 0.5);
		return crowdList.reduce((sum, point) => sum + 1 / Math.max((point.x - apex.x) ** 2 + (point.y - apex.y) ** 2, 1), 0);
	};
	const left = crowd(45);
	const right = crowd(-45);
	if (Math.abs(left - right) > 1e-9) return left < right ? 45 : -45;
	// even: bow upward on screen
	return bezierPoint(arrowCurve(from, to, 45, size), 0.5).y <= (from.y + to.y) / 2 ? 45 : -45;
}

function number(value: number): string {
	return (Math.round(value * 100) / 100).toString();
}

/** A head's length and half its width (em): a whole head, and the fishhook's one barb, longer so it reads at a glance. */
export const headLength = 0.4;
export const headWidth = 0.15;
export const barbLength = 0.46;
export const barbWidth = 0.21;
const lineHead = 0.46;

/**
 * An arrowhead's markup at `tip`, pointing away from `back`: a whole dart (Pair), one barb (Half: a fishhook or a
 * harpoon) on the left of where it goes (`side` -1: the right), or an open V (Open: a retrosynthesis arrow's, wide;
 * Line: any arrow with `Tip: Open`). `size` is 1em.
 */
export function headShape(tip: Point, back: Point, kind: 'Pair' | 'Half' | 'Open' | 'Line', size: number, side = 1): string {
	const length = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
	const ux = (tip.x - back.x) / length;
	const uy = (tip.y - back.y) / length;
	const long = (kind === 'Half' ? barbLength : kind === 'Line' ? lineHead : headLength) * size;
	const wide = (kind === 'Half' ? barbWidth : kind === 'Open' ? 0.29 : kind === 'Line' ? lineHead * 0.62 : headWidth) * size;
	const base = { x: tip.x - ux * long, y: tip.y - uy * long };
	const left = { x: base.x + uy * wide, y: base.y - ux * wide };
	const right = { x: base.x - uy * wide, y: base.y + ux * wide };
	if (kind === 'Open' || kind === 'Line') return `<path d="M ${number(left.x)} ${number(left.y)} L ${number(tip.x)} ${number(tip.y)} L ${number(right.x)} ${number(right.y)}" fill="none" stroke-linejoin="round"/>`;
	// a whole head is a dart, its back cut in a little; a fishhook is one barb on the left of where it goes
	const notch = { x: tip.x - ux * long * 0.82, y: tip.y - uy * long * 0.82 };
	const pointList = kind === 'Pair' ? [tip, left, notch, right] : [tip, side > 0 ? left : right, notch];
	return `<polygon points="${pointList.map((point) => `${number(point.x)},${number(point.y)}`).join(' ')}" fill="currentColor" stroke="none" stroke-linejoin="miter"/>`;
}

/**
 * The point a head points from: on the curve, a head's length back from its tip, so the head lines up with the
 * line as it is drawn there (a control point can lie off to the side where the curve bends near its end).
 */
export function headBack(curve: ArrowCurve, long: number, atEnd: boolean): Point {
	const part = atEnd ? trimCurve(curve, 0, long) : trimCurve(curve, long, 0);
	const back = atEnd ? part.to : part.from;
	const tip = atEnd ? curve.to : curve.from;
	if (Math.hypot(back.x - tip.x, back.y - tip.y) > long * 0.5) return back;
	return atEnd ? curve.control2 : curve.control1;
}

/**
 * The part of a curve between `start` px from its start and `end` px from its end (straight-line distance from
 * that end), so a line stops inside its head. A cubic is split exactly (de Casteljau).
 */
export function trimCurve(curve: ArrowCurve, start: number, end: number): ArrowCurve {
	const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
	/** The t where `part` is `distance` from its own end (or start): the distance grows inward, so bisect on it. */
	const find = (part: ArrowCurve, distance: number, fromEnd: boolean): number => {
		const anchor = fromEnd ? part.to : part.from;
		let low = 0;
		let high = 1;
		for (let step = 0; step < 30; step++) {
			const t = (low + high) / 2;
			const at = bezierPoint(part, fromEnd ? 1 - t : t);
			if (Math.hypot(at.x - anchor.x, at.y - anchor.y) < distance) low = t;
			else high = t;
		}
		const t = (low + high) / 2;
		return fromEnd ? 1 - t : t;
	};
	const length = Math.hypot(curve.to.x - curve.from.x, curve.to.y - curve.from.y);
	if (start + end >= length * 0.9) return curve;
	let part = curve;
	if (end > 0) {
		const t = find(part, end, true);
		const a = lerp(part.from, part.control1, t);
		const b = lerp(part.control1, part.control2, t);
		const c = lerp(part.control2, part.to, t);
		const d = lerp(a, b, t);
		const e = lerp(b, c, t);
		part = { from: part.from, control1: a, control2: d, to: lerp(d, e, t) };
	}
	if (start > 0) {
		const whole = part;
		const t = find(whole, start, false);
		const a = lerp(whole.from, whole.control1, t);
		const b = lerp(whole.control1, whole.control2, t);
		const c = lerp(whole.control2, whole.to, t);
		const d = lerp(a, b, t);
		const e = lerp(b, c, t);
		part = { from: lerp(d, e, t), control1: e, control2: c, to: whole.to };
	}
	return part;
}

function line(from: Point, to: Point): string {
	return `<line x1="${number(from.x)}" y1="${number(from.y)}" x2="${number(to.x)}" y2="${number(to.y)}"/>`;
}

/** How much bigger a bold arrow's head is, and how wide its line (em). */
export const boldHead = 1.4;
export const boldLine = 0.092;

/** SVG markup for an arrow (a <g> in the plane's own px; strokes in currentColor). */
export function arrowMarkup(curve: ArrowCurve, style: ArrowStyle, extra = ''): string {
	const { size } = style;
	const { from, to } = curve;
	const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
	const normal = { x: (to.y - from.y) / length, y: -(to.x - from.x) / length };
	const shift = (point: Point, distance: number): Point => ({ x: point.x + normal.x * distance, y: point.y + normal.y * distance });
	const dash = style.dash === 'Dashed' ? ` stroke-dasharray="${number((style.bold ? 0.3 : 0.16) * size)} ${number((style.bold ? 0.24 : 0.12) * size)}"` : style.dash === 'Dotted' ? ` stroke-dasharray="0.01 ${number((style.bold ? 0.22 : 0.14) * size)}"` : '';
	const color = style.color ? ` style="color: ${style.color.replace(/["<>]/g, '')}"` : '';
	const partList: string[] = [];
	if (style.kind === 'Equilibrium') {
		// two harpoons, the top one going forward
		const top = [shift(from, 0.09 * size), shift(to, 0.09 * size)] as const;
		const bottom = [shift(to, -0.09 * size), shift(from, -0.09 * size)] as const;
		partList.push(line(top[0], top[1]), headShape(top[1], top[0], 'Half', size, 1), line(bottom[0], bottom[1]), headShape(bottom[1], bottom[0], 'Half', size, 1));
	} else if (style.kind === 'Retro') {
		const ux = (to.x - from.x) / length;
		const uy = (to.y - from.y) / length;
		const stop = { x: to.x - ux * 0.2 * size, y: to.y - uy * 0.2 * size };
		partList.push(line(shift(from, 0.08 * size), shift(stop, 0.08 * size)), line(shift(from, -0.08 * size), shift(stop, -0.08 * size)), headShape(to, from, 'Open', size));
	} else {
		const headed = style.kind !== 'Line';
		const open = style.tip === 'Open' && style.kind !== 'Fishhook';
		const headSize = style.bold ? size * boldHead : size;
		const inset = open ? 0 : (style.kind === 'Fishhook' ? barbLength : headLength) * headSize * 0.7;
		const shaft = trimCurve(curve, headed && style.head !== 'End' ? inset : 0, headed && style.head !== 'Start' ? inset : 0);
		partList.push(`<path d="M ${number(shaft.from.x)} ${number(shaft.from.y)} C ${number(shaft.control1.x)} ${number(shaft.control1.y)} ${number(shaft.control2.x)} ${number(shaft.control2.y)} ${number(shaft.to.x)} ${number(shaft.to.y)}" fill="none"${dash}/>`);
		if (headed) {
			const head = style.kind === 'Fishhook' ? 'Half' : open ? 'Line' : 'Pair';
			const long = (head === 'Half' ? barbLength : headLength) * headSize;
			if (style.head !== 'Start') partList.push(headShape(to, headBack(curve, long, true), head, headSize));
			if (style.head !== 'End') partList.push(headShape(from, headBack(curve, long, false), head, headSize));
		}
		if (style.kind === 'NoReaction') {
			const middle = bezierPoint(curve, 0.5);
			const ux = (to.x - from.x) / length;
			const uy = (to.y - from.y) / length;
			const across = { x: (normal.x + ux * 0.6) * 0.26 * size, y: (normal.y + uy * 0.6) * 0.26 * size };
			partList.push(line({ x: middle.x - across.x, y: middle.y - across.y }, { x: middle.x + across.x, y: middle.y + across.y }));
		}
	}
	return `<g class="oi-arrow-shape" stroke="currentColor" stroke-width="${number((style.bold ? boldLine : 0.058) * size)}" stroke-linecap="round"${color}${extra}>${partList.join('')}</g>`;
}

/** The way an arrow's Above points: the left of where it goes; a curved arrow's Above is the outside of its bow. */
function aboveNormal(curve: ArrowCurve, size: number): Point {
	const { from, to } = curve;
	const middle = bezierPoint(curve, 0.5);
	const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
	const normal = { x: (to.y - from.y) / length, y: -(to.x - from.x) / length };
	const bow = { x: middle.x - (from.x + to.x) / 2, y: middle.y - (from.y + to.y) / 2 };
	return Math.hypot(bow.x, bow.y) > 0.05 * size && bow.x * normal.x + bow.y * normal.y < 0 ? { x: -normal.x, y: -normal.y } : normal;
}

/** A block's place along an arrow: `At` (0 the start, 1 the end; 0.5 when missing or not a number). */
export function readAt(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}

/** Where words along an arrow stand: over it, under it, or on it (`Center`: the line stops for them). */
export type LabelSide = 'Above' | 'Below' | 'Center';
export const readSide = (value: unknown): LabelSide => (value === 'Below' || value === 'Center' ? value : 'Above');

/**
 * Where a block attached to the arrow (`Side: Above`, `Below`, or `Center`, `At` along it) goes: a point next to
 * the arrow, and the CSS translate that puts the block's near edge on it. Above is the left of where the
 * arrow goes (up for an arrow going right); a curved arrow's Above is the outside of its bow. `out` px
 * more keeps blocks on the same side and spot from covering each other. With the block's own size (`box`), its middle
 * stands straight out from that point of the arrow, just far enough to clear it at any slope.
 */
export function arrowLabelPlace(curve: ArrowCurve, side: LabelSide, size: number, at = 0.5, out = 0, box?: { width: number; height: number }): { point: Point; translate: string; depth: number } {
	const on = bezierPoint(curve, at);
	if (side === 'Center') return { point: on, translate: 'translate(-50%, -50%)', depth: 0 };
	let normal = aboveNormal(curve, size);
	if (side === 'Below') normal = { x: -normal.x, y: -normal.y };
	const depth = box ? Math.abs(normal.x) * box.width + Math.abs(normal.y) * box.height : 0;
	const gap = 0.14 * size + out + depth / 2;
	const point = { x: on.x + normal.x * gap, y: on.y + normal.y * gap };
	const translate =
		Math.abs(normal.y) >= Math.abs(normal.x) ? (normal.y < 0 ? 'translate(-50%, -100%)' : 'translate(-50%, 0)') : normal.x < 0 ? 'translate(-100%, -50%)' : 'translate(0, -50%)';
	return { point, translate: box ? 'translate(-50%, -50%)' : translate, depth };
}

/** The point of an arrow nearest to `point`: how far along (0–1), how far away (px), and on which side. */
export function nearestOnArrow(curve: ArrowCurve, point: Point, size: number): { at: number; distance: number; side: 'Above' | 'Below' } {
	let best = { t: 0.5, distance: Infinity };
	const count = 64;
	for (let index = 0; index <= count; index++) {
		const on = bezierPoint(curve, index / count);
		const distance = Math.hypot(on.x - point.x, on.y - point.y);
		if (distance < best.distance) best = { t: index / count, distance };
	}
	const on = bezierPoint(curve, best.t);
	const normal = aboveNormal(curve, size);
	return { at: best.t, distance: best.distance, side: (point.x - on.x) * normal.x + (point.y - on.y) * normal.y >= 0 ? 'Above' : 'Below' };
}
