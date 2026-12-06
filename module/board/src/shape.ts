// What a Board needs to know of shapes before any is drawn: their kinds, their sides, and where an arrow meets their
// edge. How they are drawn, and how elbow arrows run, is in diagram.ts (loaded with the first one).

import type { PropertyValue } from '@octaether/core-format';
import type { Point } from './arrow';

export interface Box {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	/** A shape's own edge, corner by corner (a curve in short steps): where arrows meet it. */
	outline?: readonly Point[];
}

export type Side = 'north' | 'east' | 'south' | 'west';

/** Where an arrow joins a block: the middle of a side, or a place of its edge by its angle (in degrees, 0 is right, 90 up). */
export type Spot = Side | number;

/** `^id.north`, `^id.37`: the spot a name says (none: the arrow finds the nearest side itself). */
export const readSpot = (text: string | undefined): Spot | undefined => (text === 'north' || text === 'east' || text === 'south' || text === 'west' ? text : text !== undefined && text !== '' && Number.isFinite(Number(text)) ? Number(text) : undefined);

export const sideNormal: Readonly<Record<Side, Point>> = { north: { x: 0, y: -1 }, south: { x: 0, y: 1 }, east: { x: 1, y: 0 }, west: { x: -1, y: 0 } };

/** The shapes, by how they look; `title` adds what a flowchart uses each for. */
export const shapeKindList = [
	{ kind: 'Box', title: 'Box (process)' },
	{ kind: 'Diamond', title: 'Diamond (decision)' },
	{ kind: 'Parallelogram', title: 'Parallelogram (input, output)' },
	{ kind: 'Cylinder', title: 'Cylinder (data)' },
	{ kind: 'Document', title: 'Document' },
	{ kind: 'Ellipse', title: 'Ellipse' },
	{ kind: 'Hexagon', title: 'Hexagon (preparation)' },
	{ kind: 'Triangle', title: 'Triangle' },
] as const;

export type ShapeKind = (typeof shapeKindList)[number]['kind'];

export function readShapeKind(value: PropertyValue | undefined): ShapeKind {
	return shapeKindList.find((item) => item.kind === value)?.kind ?? 'Box';
}

/** How round a box's corners are, in px: `Radius: 12`, or `Radius: Full` (half a circle at each end); square by itself. */
export function radiusOf(value: PropertyValue | undefined, width: number, height: number): number {
	const most = Math.max(0, Math.min(width, height) / 2);
	return value === 'Full' ? most : Math.min(most, typeof value === 'number' && value >= 0 ? value : 0);
}

/** How far a parallelogram's or a hexagon's side leans in. */
export const slantOf = (kind: ShapeKind, width: number, height: number): number => (kind === 'Parallelogram' ? Math.min(width / 4, height / 2.2) : Math.min(width / 4, height / 2));

/** A shape's edge, from 0, 0 to its width and height. */
export function shapeOutline(kind: ShapeKind, w: number, h: number, radius: number): Point[] {
	const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, steps: number): Point[] =>
		Array.from({ length: steps + 1 }, (_, index) => {
			const angle = ((from + ((to - from) * index) / steps) * Math.PI) / 180;
			return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) };
		});
	const list = (...pointList: [number, number][]): Point[] => pointList.map(([x, y]) => ({ x, y }));
	const slant = slantOf(kind, w, h);
	switch (kind) {
		case 'Diamond':
			return list([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]);
		case 'Parallelogram':
			return list([slant, 0], [w, 0], [w - slant, h], [0, h]);
		case 'Hexagon':
			return list([slant, 0], [w - slant, 0], [w, h / 2], [w - slant, h], [slant, h], [0, h / 2]);
		case 'Triangle':
			return list([w / 2, 0], [w, h], [0, h]);
		case 'Ellipse':
			return arc(w / 2, h / 2, w / 2, h / 2, 0, 354, 59);
		case 'Cylinder': {
			const lid = Math.min(h / 5, 14);
			return [...arc(w / 2, lid, w / 2, lid, 180, 360, 24), ...arc(w / 2, h - lid, w / 2, lid, 0, 180, 24)];
		}
		case 'Document': {
			// its wavy foot, as diagram.ts draws it (a cubic from the right to the left)
			const wave = Math.min(h / 6, 12);
			const foot = Array.from({ length: 17 }, (_, index) => {
				const t = index / 16;
				const s = 1 - t;
				return { x: s ** 3 * w + 3 * s * s * t * w * 0.7 + 3 * s * t * t * w * 0.35, y: s ** 3 * (h - wave) + 3 * s * s * t * (h - wave * 2.6) + 3 * s * t * t * (h + wave * 0.9) + t ** 3 * (h - wave) };
			});
			return [...list([0, 0], [w, 0]), ...foot];
		}
		default:
			if (radius < 0.5) return list([0, 0], [w, 0], [w, h], [0, h]);
			return [...arc(radius, radius, radius, radius, 180, 270, 8), ...arc(w - radius, radius, radius, radius, 270, 360, 8), ...arc(w - radius, h - radius, radius, radius, 0, 90, 8), ...arc(radius, h - radius, radius, radius, 90, 180, 8)];
	}
}

/** The edge of a shape in a plane: its middle there, how big one of its px is, and how far it is turned. */
export function placedOutline(property: ReadonlyMap<string, PropertyValue>, width: number, height: number, center: Point, scale: number, degree: number): Point[] {
	const angle = (degree * Math.PI) / 180;
	const cos = Math.cos(angle) * scale;
	const sin = Math.sin(angle) * scale;
	return shapeOutline(readShapeKind(property.get('Kind')), width, height, radiusOf(property.get('Radius'), width, height)).map(({ x, y }) => ({ x: center.x + (x - width / 2) * cos - (y - height / 2) * sin, y: center.y + (x - width / 2) * sin + (y - height / 2) * cos }));
}

/** Where a ray from a point inside an outline leaves it. */
function leaveOutline(outline: readonly Point[], from: Point, dx: number, dy: number): Point | undefined {
	let best = -1;
	for (let index = 0; index < outline.length; index++) {
		const a = outline[index]!;
		const b = outline[(index + 1) % outline.length]!;
		const ex = b.x - a.x;
		const ey = b.y - a.y;
		const cross = dx * ey - dy * ex;
		if (Math.abs(cross) < 1e-9) continue;
		const along = ((a.x - from.x) * ey - (a.y - from.y) * ex) / cross;
		const on = ((a.x - from.x) * dy - (a.y - from.y) * dx) / cross;
		if (along > best && on >= -1e-6 && on <= 1 + 1e-6) best = along;
	}
	return best > 0 ? { x: from.x + dx * best, y: from.y + dy * best } : undefined;
}

/** The middle of a block's side: on a shape's own edge, straight out from its middle. */
export function sidePoint(box: Box, side: Side): Point {
	const x = (box.minX + box.maxX) / 2;
	const y = (box.minY + box.maxY) / 2;
	const normal = sideNormal[side];
	const on = box.outline && leaveOutline(box.outline, { x, y }, normal.x, normal.y);
	return on ?? (side === 'east' ? { x: box.maxX, y } : side === 'west' ? { x: box.minX, y } : side === 'south' ? { x, y: box.maxY } : { x, y: box.minY });
}

/** Where the line from a box's middle toward a point leaves it: a shape's own edge where it has one. */
export function edgeToward(box: Box, toward: Point): Point {
	const x = (box.minX + box.maxX) / 2;
	const y = (box.minY + box.maxY) / 2;
	const halfX = (box.maxX - box.minX) / 2;
	const halfY = (box.maxY - box.minY) / 2;
	const dx = toward.x - x;
	const dy = toward.y - y;
	if (Math.hypot(dx, dy) < 1e-6 || halfX <= 0 || halfY <= 0) return { x, y };
	const on = box.outline && leaveOutline(box.outline, { x, y }, dx, dy);
	if (on) return on;
	const share = 1 / Math.max(Math.abs(dx) / halfX, Math.abs(dy) / halfY);
	return { x: x + dx * share, y: y + dy * share };
}
