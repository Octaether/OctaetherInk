// Vector fields: an arrow at each place of a grid, as long as the field is strong there (scaled so
// the longest fills its cell), colored by its length along a gradient of your own (`Gradient`).

import type { PropertyValue } from '@octaether/core-format';
import { type GradientStop, gradientListOfCss, readGradient } from '@octaether/core-sdk';
import { type PlotItem, niceStep } from './parse';
import { type Evaluated, localScope, toNumber } from './program';

export interface Arrow {
	/** Where it starts, and the field there. */
	at: number[];
	vector: number[];
	/** Its length over the longest one's: 0…1. */
	strength: number;
}

/** A style that is a number written there; undefined otherwise. */
export const numberOf = (value: PropertyValue | undefined): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** How many arrows per row: `Density` (1 by default) times the usual. */
export function densityOf(item: PlotItem): number {
	return Math.max(0.25, Math.min(4, numberOf(item.style.get('Density')) ?? 1));
}

/**
 * The field at each place given, with each arrow's strength among them (or, with `reference`, against
 * that length). Places it can't work out are left out.
 */
export function arrowList(item: PlotItem, evaluated: Evaluated, placeList: readonly number[][], reference?: number): Arrow[] {
	const runList = (item.partList ?? []).map((part) => evaluated.compiled(part));
	const { scope, variable } = localScope(evaluated.scope);
	const list: Arrow[] = [];
	let longest = 0;
	for (const at of placeList) {
		variable.x = at[0];
		variable.y = at[1];
		variable.z = at[2] ?? 0;
		let vector: number[];
		try {
			vector = runList.map((run) => toNumber(run(scope)));
		} catch {
			continue;
		}
		if (!vector.every(Number.isFinite)) continue;
		const length = Math.hypot(...vector);
		longest = Math.max(longest, length);
		list.push({ at, vector, strength: length });
	}
	const scale = Math.max(longest, reference ?? 0);
	for (const arrow of list) arrow.strength = scale > 0 ? arrow.strength / scale : 0;
	return list;
}

const referenceCache = new WeakMap<PlotItem, Map<string, number | undefined>>();

/** `sliderReference`, kept per line and grid: a slider playing redraws every frame on the same grid. */
export function cachedSliderReference(item: PlotItem, evaluated: Evaluated, placeList: readonly number[][]): number | undefined {
	if (!evaluated.sliderList.length) return undefined;
	const key = `${placeList.length}|${placeList[0]?.join()}|${placeList.at(-1)?.join()}`;
	let map = referenceCache.get(item);
	if (!map) referenceCache.set(item, (map = new Map()));
	if (map.has(key)) return map.get(key);
	if (map.size > 32) map.clear();
	const value = sliderReference(item, evaluated, placeList);
	map.set(key, value);
	return value;
}

/** How many values of a slider a field is tried at for its strongest arrow (its ends and between). */
const referenceSampleCount = 5;

/**
 * The longest arrow a field has at these places over its plot's sliders' ranges (each slider at a few
 * values, the others as written): arrows are measured against it, so a slider that only makes the field
 * stronger or weaker grows and shrinks them as it moves. Without sliders: undefined (the longest in view).
 */
export function sliderReference(item: PlotItem, evaluated: Evaluated, placeList: readonly number[][]): number | undefined {
	if (!evaluated.sliderList.length) return undefined;
	const longestOf = (at: Evaluated): number => {
		let longest = 0;
		const runList = (item.partList ?? []).map((part) => at.compiled(part));
		const { scope, variable } = localScope(at.scope);
		for (const place of placeList) {
			variable.x = place[0];
			variable.y = place[1];
			variable.z = place[2] ?? 0;
			try {
				const length = Math.hypot(...runList.map((run) => toNumber(run(scope))));
				if (Number.isFinite(length)) longest = Math.max(longest, length);
			} catch {
				// a place it can't work out: left out
			}
		}
		return longest;
	};
	let reference = longestOf(evaluated.withValue(new Map()));
	for (const slider of evaluated.sliderList) {
		for (let index = 0; index < referenceSampleCount; index++) {
			const value = slider.min + ((slider.max - slider.min) * index) / (referenceSampleCount - 1);
			reference = Math.max(reference, longestOf(evaluated.withValue(new Map([[slider.name, value]]))));
		}
	}
	return reference > 0 ? reference : undefined;
}

export interface FieldAxis {
	/** What is in view on this axis. */
	range: [number, number];
	/** About how many arrows across it. */
	count: number;
}

/**
 * The field on a grid tied to the plot's numbers, not to the screen: arrows sit at multiples of a
 * round step (1, 2, 5, 10…), so they move with the plot and grow as it is zoomed in, until the step
 * gets smaller and more fill in between (those already there stay). The longest arrow in view fills
 * a cell. `rest` is added to each place (the z of a 2D field drawn in space). Gives the arrows in
 * view and the step on each axis.
 */
export function gridArrowList(item: PlotItem, evaluated: Evaluated, axisList: readonly FieldAxis[], rest: readonly number[] = [], reference?: (placeList: readonly number[][]) => number | undefined): { arrowList: Arrow[]; stepList: number[] } {
	const stepList = axisList.map((axis) => niceStep(Math.max(1e-12, axis.range[1] - axis.range[0]) / Math.max(1, axis.count)));
	let placeList: number[][] = [[]];
	axisList.forEach((axis, index) => {
		const step = stepList[index]!;
		const first = Math.ceil(axis.range[0] / step - 1e-9);
		const last = Math.floor(axis.range[1] / step + 1e-9);
		const valueList = Array.from({ length: Math.max(0, Math.min(400, last - first + 1)) }, (_, at) => (first + at) * step);
		placeList = placeList.flatMap((place) => valueList.map((value) => [...place, value]));
	});
	const fullList = rest.length ? placeList.map((place) => [...place, ...rest]) : placeList;
	return { arrowList: arrowList(item, evaluated, fullList, reference?.(fullList)), stepList };
}

/** A gradient's stops, colors made CSS by `resolve` (a theme color's name → what it is now). */
export function gradientStopOf(item: PlotItem, resolve: (color: string) => string): GradientStop[] | undefined {
	const list = gradientOf(item);
	return list ? readGradient(list).map((stop) => ({ color: resolve(stop.color), at: stop.at })) : undefined;
}

/** The colors of `Gradient: [Blue, "Teal 40%", Red]` as written (two or more), or undefined: the line's one color. */
export function gradientOf(item: PlotItem): string[] | undefined {
	const value = item.style.get('Gradient');
	const list = (Array.isArray(value) ? value : []).map(String).filter(Boolean);
	return list.length >= 2 ? list : undefined;
}

/** `Gradient: None`: one color, though the line would take the theme's gradient (a field, a surface). */
export function gradientOff(item: PlotItem): boolean {
	// None reads as no value (null); a quoted "None" too
	const value = item.style.get('Gradient');
	return value === null || value === 'None';
}

/** The theme's gradient for plots (`--oi-plot-gradient`, as the browser computes it on `element`): its stops, CSS colors. */
export function themeGradientStop(element: Element): GradientStop[] | undefined {
	const list = gradientListOfCss(getComputedStyle(element).getPropertyValue('--oi-plot-gradient'));
	return list ? readGradient(list) : undefined;
}

/**
 * The stops a line is drawn along: its own `Gradient`, else for a line that takes one by default (a
 * field's arrows, a surface) the theme's, unless it has one `Color` or says `Gradient: None`.
 */
export function lineGradientStop(item: PlotItem, resolve: (color: string) => string, byDefault: boolean, theme: () => GradientStop[] | undefined): GradientStop[] | undefined {
	const own = gradientStopOf(item, resolve);
	if (own) return own;
	return byDefault && !item.style.has('Color') && !gradientOff(item) ? theme() : undefined;
}

/** How many colors a gradient is drawn in: arrows are grouped by them. */
export const gradientStepCount = 8;

/** The two stops around a place (0…1) and how far along from the first: stops each at their own place. */
function segmentOf<T extends { at: number }>(stopList: readonly T[], at: number): { low: T; high: T; part: number } {
	const place = Math.max(0, Math.min(1, at));
	if (place <= stopList[0]!.at) return { low: stopList[0]!, high: stopList[0]!, part: 0 };
	for (let index = 1; index < stopList.length; index++) {
		const high = stopList[index]!;
		if (place > high.at) continue;
		const low = stopList[index - 1]!;
		return { low, high, part: high.at > low.at ? (place - low.at) / (high.at - low.at) : 1 };
	}
	const last = stopList.at(-1)!;
	return { low: last, high: last, part: 0 };
}

/** The CSS color at a place (0…1) of a gradient whose stops are CSS colors at their places: a mix of the two around it. */
export function gradientCss(stopList: readonly GradientStop[], at: number): string {
	const { low, high, part } = segmentOf(stopList, at);
	if (low === high || part <= 0) return low.color;
	if (part >= 1) return high.color;
	return `color-mix(in oklab, ${low.color} ${((1 - part) * 100).toFixed(1)}%, ${high.color})`;
}

export type Rgb = [number, number, number];

/** The RGB color at a place (0…1) of a gradient of RGB stops (0…1 each), each at its place. */
export function gradientRgb(stopList: readonly { rgb: Rgb; at: number }[], at: number): Rgb {
	const { low, high, part } = segmentOf(stopList, at);
	const [a, b] = [low.rgb, high.rgb];
	return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, a[2] + (b[2] - a[2]) * part];
}
