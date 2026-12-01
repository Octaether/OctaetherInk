// Dynamical systems on a plot: a sequence where each value feeds the next (x_{n+1} = f(x_n)), its
// cobweb, its orbit diagram (where it settles, for each value of a parameter), and the path a point
// takes through a field (a solution curve, both ways in time). Plain numbers in, numbers out: the
// view draws them.

export type Point2 = [number, number];

/** x_0, x_1 = step(x_0, 0), … up to x_count (stopping at the first value that isn't a number). */
export function iterate(step: (x: number, n: number) => number, start: number, count: number): number[] {
	const list = [start];
	let x = start;
	for (let n = 0; n < count && Number.isFinite(x); n++) {
		x = step(x, n);
		list.push(x);
	}
	return list;
}

/**
 * A cobweb from `start`: up (or down) from the x-axis to the curve, across to the line y = x, up to the
 * curve again, `count` times: the corners in order.
 */
export function cobweb(map: (x: number) => number, start: number, count: number): Point2[] {
	const list: Point2[] = [[start, 0]];
	let x = start;
	for (let n = 0; n < count; n++) {
		const y = map(x);
		if (!Number.isFinite(y)) break;
		list.push([x, y], [y, y]);
		x = y;
	}
	return list;
}

/**
 * An orbit diagram: for each parameter value, the sequence from `start`, its first `skip` values left out
 * (on its way to where it settles) and the next `keep` kept: [parameter, value] pairs, flat.
 */
export function orbit(step: (x: number, n: number, parameter: number) => number, parameterList: readonly number[], start: number, skip: number, keep: number): Float64Array {
	const out = new Float64Array(parameterList.length * keep * 2);
	let at = 0;
	for (const parameter of parameterList) {
		let x = start;
		for (let n = 0; n < skip && Number.isFinite(x); n++) x = step(x, n, parameter);
		for (let n = 0; n < keep; n++) {
			x = step(x, skip + n, parameter);
			if (!Number.isFinite(x)) break;
			out[at++] = parameter;
			out[at++] = x;
		}
	}
	return out.subarray(0, at);
}

export interface Bound {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
}

export interface Trace {
	/** Where the point goes as time runs on, from the start. */
	forward: Point2[];
	/** Where it came from (as time runs back), from the start. */
	backward: Point2[];
	/** How the way forward ends: at a point it settles on, around a loop, off the edge, or long. */
	end: 'Fixed' | 'Cycle' | 'Edge' | 'Long';
}

/**
 * The path through a field from `start`, both ways in time. Steps are about `pixel` long on screen (`scale`:
 * screen units per x and per y), so a field of very different sizes draws as smoothly; Runge–Kutta (fourth
 * order) along the field's direction. It stops where the field vanishes (a fixed point) or it stays put,
 * where it comes back to its start (a closed orbit), past `bound`, or after `limit` steps.
 */
export function trace(field: (x: number, y: number) => Point2, start: Point2, bound: Bound, scale: Point2, pixel = 2, limit = 4000): Trace {
	const [sx, sy] = scale;
	/** The field's direction on screen, a step of `pixel` long, back in the plot's numbers (time running `sign`-wise). */
	const direction = (x: number, y: number, sign: number): Point2 | undefined => {
		const [p, q] = field(x, y);
		const dx = p * sx;
		const dy = q * sy;
		const length = Math.hypot(dx, dy);
		if (!Number.isFinite(length) || length < 1e-9) return undefined;
		return [(sign * dx * pixel) / length / sx, (sign * dy * pixel) / length / sy];
	};
	const run = (sign: number): { list: Point2[]; end: Trace['end'] } => {
		const list: Point2[] = [start];
		let [x, y] = start;
		for (let count = 0; count < limit; count++) {
			const k1 = direction(x, y, sign);
			if (!k1) return { list, end: 'Fixed' };
			const k2 = direction(x + k1[0] / 2, y + k1[1] / 2, sign);
			const k3 = k2 && direction(x + k2[0] / 2, y + k2[1] / 2, sign);
			const k4 = k3 && direction(x + k3[0], y + k3[1], sign);
			if (!k2 || !k3 || !k4) return { list, end: 'Fixed' };
			x += (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]) / 6;
			y += (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]) / 6;
			if (!Number.isFinite(x) || !Number.isFinite(y)) return { list, end: 'Edge' };
			list.push([x, y]);
			if (x < bound.xMin || x > bound.xMax || y < bound.yMin || y > bound.yMax) return { list, end: 'Edge' };
			// back where it began (after going around): a closed orbit
			if (count > 40 && Math.hypot((x - start[0]) * sx, (y - start[1]) * sy) < pixel * 0.75) {
				list.push(start);
				return { list, end: 'Cycle' };
			}
			// winding in on a point (a spiral) without reaching it: it has settled
			if (count >= 200 && count % 50 === 0) {
				const [px, py] = list[list.length - 200]!;
				let far = 0;
				for (let back = list.length - 200; back < list.length; back++) far = Math.max(far, Math.hypot((list[back]![0] - px) * sx, (list[back]![1] - py) * sy));
				if (far < pixel * 1.5) return { list, end: 'Fixed' };
			}
		}
		return { list, end: 'Long' };
	};
	const forward = run(1);
	const backward = forward.end === 'Cycle' ? { list: [start] } : run(-1);
	return { forward: forward.list, backward: backward.list, end: forward.end };
}

/** Where arrows go along a path on screen: every `spacing` (in screen units), each with the way it points (radians). */
export function arrowAlong(pixelList: readonly Point2[], spacing: number): { x: number; y: number; angle: number }[] {
	const list: { x: number; y: number; angle: number }[] = [];
	let travelled = spacing / 2;
	for (let index = 1; index < pixelList.length; index++) {
		const [ax, ay] = pixelList[index - 1]!;
		const [bx, by] = pixelList[index]!;
		const length = Math.hypot(bx - ax, by - ay);
		if (length === 0) continue;
		travelled += length;
		while (travelled >= spacing) {
			travelled -= spacing;
			const along = 1 - travelled / length;
			list.push({ x: ax + (bx - ax) * along, y: ay + (by - ay) * along, angle: Math.atan2(by - ay, bx - ax) });
		}
	}
	return list;
}
