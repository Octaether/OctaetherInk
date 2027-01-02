// The Plot block on the page: the plot (2D here; 3D loads its own code when a plot is in space),
// sliders for numbers, and the list of lines with their colors, values, and mistakes. Clicking the
// list edits the block. Loaded the first time a plot shows.
//
//   interactive  drag to move, the wheel zooms once you click the plot (pinch or Ctrl + wheel
//                always), double-click goes back; Keep this view writes X and Y into the block
//   fixed        Interactive: False shows exactly X and Y, and the pointer does nothing

import { waitsForTap } from './touch';
import type { ExpressionNode, Value } from '@octaether/core-expression';
import { type PropertyMap, type PropertyValue, formatInline } from '@octaether/core-format';
import { type ColorPicker, type GradientPicker, type GradientStop, type HotkeyLookup, gradientCssText, hotkeyExtension, gradientListOfCss, gradientPickerExtension, type MenuEntry, type Point, type PopupMenu, type QueryMenu, type RenderContext, type RenderHandle, type Renderer, type ResolvedBlock, type TableData, type TableSnapshot, type TagAccess, type TextField, colorPickerExtension, escapeHtml, installStyle, menuExtension, radiusOf, smoothRectPath, themeRadiusList, tableDataExtension, tagExtension, t, tr } from '@octaether/core-sdk';
import { dateLabel, dateTickList, numberLabel, numberTickList } from './axis';
import { type TrendKind, fitTrend, trendText } from './fit';
import { aspectRatioOf, isHidden, niceStep, type PlotItem, type PlotProgram } from './parse';
import { insertLine, moveLines, numberText, removeLine, replaceSpan, setLine, setLineStyle, setSliderRange } from './source';
import { toTex } from './tex';
import { type Evaluated, type Series, evaluateProgram, localScope, pointListOf, programOf, seriesOf, toNumber } from './program';
import { type Viewport, fromPixelX, fromPixelY, joinSegment, marchSquare, pathOf, sampleCurve, sampleFunction, shadeRegion, toPixelX, toPixelY } from './sample';
import { type Point2, arrowAlong, cobweb, iterate, orbit, trace } from './dynamic';
import { compileComplex, domainColor } from './complex';
import { cachedSliderReference, densityOf, numberOf, gradientCss, gradientOf, gradientOff, gradientStepCount, gradientStopOf, gridArrowList, lineGradientStop, themeGradientStop } from './field';
import { plotStyle } from './style';

/** The colors lines take in turn: tokens, so a theme can give plots colors of their own. */
export const colorList = ['Plot.Color1', 'Plot.Color2', 'Plot.Color3', 'Plot.Color4', 'Plot.Color5', 'Plot.Color6', 'Plot.Color7', 'Plot.Color8'];

/** A category's own color on a pie, donut, or bar line: `CategoryColor: {Rice: #c0643c, Egg: Accent}` (names in any case). */
export function categoryColorOf(item: PlotItem, name: string): string | undefined {
	const map = item.style.get('CategoryColor');
	if (!(map instanceof Map)) return undefined;
	const wanted = name.trim().toLowerCase();
	for (const [key, value] of map) if (key.trim().toLowerCase() === wanted && (typeof value === 'string' || typeof value === 'number') && String(value).trim()) return String(value).trim();
	return undefined;
}

/** The line's `CategoryColor` map with one category's color set (undefined removes it; an empty map goes). */
export function withCategoryColor(item: PlotItem, name: string, color: string | undefined): Map<string, PropertyValue> | undefined {
	const old = item.style.get('CategoryColor');
	const next = new Map<string, PropertyValue>();
	const wanted = name.trim().toLowerCase();
	if (old instanceof Map) for (const [key, value] of old) if (key.trim().toLowerCase() !== wanted) next.set(key, value);
	if (color) next.set(name, color);
	return next.size ? next : undefined;
}

/** What a stage (2D or 3D) does for the shell around it. */
export interface Stage {
	readonly element: HTMLElement;
	draw(program: PlotProgram, evaluated: Evaluated, colorOf: (item: PlotItem) => string, block: ResolvedBlock, context: RenderContext): void;
	/** The view was moved from the block's own. */
	moved(): boolean;
	/** The properties that keep the current view (X, Y, Z, Camera). */
	keptView(): Map<string, PropertyValue>;
	resetView(): void;
	zoom(factor: number): void;
	/** Moves the view by a share of its width and height (0.1: a tenth to the right, or up). */
	shift?(fx: number, fy: number): void;
	/** The view as it is now (undefined: the block's own), for Undo to put back. */
	viewState(): unknown;
	setViewState(state: unknown): void;
	/** Draws again with what the theme now says (its colors and corners). */
	repaint(): void;
	/** Things it learned while drawing (a trend's equation), by line. */
	noteMap: Map<PlotItem, string>;
	/** False when there is no view to zoom (a pie). */
	zoomable?(): boolean;
	anchor?(name: string, toward?: Point): Point | undefined;
	destroy(): void;
}

export interface StageHost {
	/** Redraws the buttons (Keep this view) after the view moved. */
	viewChanged(): void;
	/** A move of the view is over (a drag let go, a burst of wheel turns, a button): one Undo step. */
	viewSettled(): void;
	/** A point that can be dragged (its numbers are written in the line, or sliders). */
	movable(item: PlotItem): boolean;
	/** A line's points' shape (its own, else the theme's). */
	pointShape(item: PlotItem | undefined): PointShape;
	/** A point dragged to (x, y); `done` when let go (then written). */
	dragPoint(item: PlotItem, x: number, y: number, done: boolean): void;
	interactive(): boolean;
	focused(): boolean;
	focus(): void;
	/** A slice's or bar's color asked for (a right-click, or the legend's swatch). */
	pickCategoryColor?(item: PlotItem, name: string, x: number, y: number): void;
	/** A category's color from elsewhere (the vault's tag colors), when it has one. */
	tagColor?(name: string): string | undefined;
	/** True while the plot is far off screen: the draw waits until it comes near (and is kept to do then). */
	holdDraw?(): boolean;
}

const rangeOf = (value: PropertyValue | undefined): [number, number] | undefined => {
	if (!Array.isArray(value) || value.length < 2) return undefined;
	const [a, b] = value.map((item) => (typeof item === 'number' ? item : typeof item === 'string' ? (dayNumber(item) ?? Number(item)) : Number.NaN));
	return a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b) && b > a ? [a, b] : undefined;
};

function dayNumber(text: string): number | undefined {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text.trim());
	return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000 : undefined;
}

/** A number to keep in the text: as few digits as the view needs. */
export function keepNumber(value: number, span: number): number {
	const step = niceStep(span / 1000);
	return Number((Math.round(value / step) * step).toFixed(Math.max(0, -Math.floor(Math.log10(step)))));
}

const textOf = (value: PropertyValue | undefined): string | undefined => (typeof value === 'string' ? value : undefined);

/** A corner as written (`4`, `4px`, a kind of the theme's: `Card`, or `Round`) → CSS; undefined when it isn't one. */
export function radiusCss(value: PropertyValue | undefined): string | undefined {
	if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return `${value}px`;
	if (typeof value !== 'string') return undefined;
	const text = value.trim();
	if (text === 'Round') return '999px';
	if ((themeRadiusList as readonly string[]).includes(text)) return `var(--oi-radius-${text.toLowerCase()})`;
	return /^\d+(?:\.\d+)?px$/.test(text) ? text : undefined;
}

/**
 * A corner's size in px, for shapes drawn in SVG: a line's own (`BarRadius: 2`), else what reaches the
 * element (the plot's own, then the theme's Plot corner, then its kind of corner) through `variable`.
 */
function cornerOf(element: Element, own: PropertyValue | undefined, variable: string, fallback: number): number {
	const css = radiusCss(own);
	if (css === undefined) return radiusOf(element, variable, fallback);
	const kind = /^var\((--oi-radius-[a-z]+)\)$/.exec(css);
	return kind ? radiusOf(element, kind[1]!, fallback) : Number.parseFloat(css);
}
const valueText = (value: Value): string => (Array.isArray(value) ? `[${value.slice(0, 6).map(valueText).join(', ')}${value.length > 6 ? ', …' : ''}]` : typeof value === 'number' ? (Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(6)))) : value);

// ---------------------------------------------------------------- 2D

interface HoverTarget {
	kind: 'Curve' | 'Point';
	color: string;
	work?: (x: number) => number;
	along?: 'x' | 'y';
	pixelList?: number[];
	categoryList?: string[];
	dateAxis?: boolean;
}

class Stage2D implements Stage {
	readonly element: HTMLElement;
	readonly noteMap = new Map<PlotItem, string>();
	private readonly svgHost: HTMLElement;
	private readonly hover: HTMLElement;
	/** The view moved by you; undefined: the block's own. */
	private view: Viewport | undefined;
	private shown: Viewport | undefined;
	private dateAxis = false;
	private categoryList: string[] | undefined;
	private hoverList: HoverTarget[] = [];
	private redraw: (() => void) | undefined;
	private frame = 0;
	private readonly pointerMap = new Map<number, { x: number; y: number }>();
	private pan: { view: Viewport; x: number; y: number } | undefined;
	/** Points that can be dragged, where they are drawn; and the one being dragged. */
	private handleList: { item: PlotItem; px: number; py: number }[] = [];
	private pointDrag: { item: PlotItem; pointerId: number } | undefined;
	private pinch: { view: Viewport; distance: number; x: number; y: number } | undefined;
	private readonly resize: ResizeObserver | undefined;
	private lastWidth = 0;
	private widthCheck = 0;
	/** A drag or pinch moved the view (an Undo step when it is let go); the wheel's pause before its step. */
	private moving = false;
	private wheelTimer: ReturnType<typeof setTimeout> | undefined;
	/** A pie chart has no view to move. */
	private pieMode = false;
	/** A pie's slices (for their labels), and the one a click keeps lit. */
	private sliceList: PieSlice[] = [];
	private pinned: number | undefined;
	/** Bars, by their column on screen, with what their label says. */
	private barList: { left: number; right: number; x: number; y: number; label: string; color: string; item: PlotItem; name: string }[] = [];
	/** The line a pie is drawn from (its slices' colors are written there). */
	private pieItem: PlotItem | undefined;

	constructor(private readonly host: StageHost) {
		this.element = document.createElement('div');
		this.element.className = 'oi-plot-stage';
		this.svgHost = document.createElement('div');
		this.svgHost.className = 'oi-plot-svg-host';
		this.hover = document.createElement('div');
		this.hover.className = 'oi-plot-hover';
		this.hover.hidden = true;
		this.element.append(this.svgHost, this.hover);
		this.bind();
		this.resize =
			typeof ResizeObserver === 'undefined'
				? undefined
				: new ResizeObserver(() => {
						// a note put aside (another tab in front) is off the page: nothing to fit until it comes back
						if (this.element.isConnected && this.element.clientWidth !== this.lastWidth) this.schedule();
					});
		this.resize?.observe(this.element);
	}

	destroy(): void {
		this.resize?.disconnect();
		cancelAnimationFrame(this.frame);
		cancelAnimationFrame(this.widthCheck);
		clearTimeout(this.wheelTimer);
	}

	private schedule(): void {
		cancelAnimationFrame(this.frame);
		if (this.host.holdDraw?.()) return;
		this.frame = requestAnimationFrame(() => this.redraw?.());
	}

	moved(): boolean {
		return this.view !== undefined;
	}

	viewState(): unknown {
		return this.view ? { ...this.view } : undefined;
	}

	setViewState(state: unknown): void {
		this.view = state ? { ...(state as Viewport) } : undefined;
		this.schedule();
		this.host.viewChanged();
	}

	repaint(): void {
		this.schedule();
	}

	zoomable(): boolean {
		return !this.pieMode;
	}

	resetView(): void {
		this.view = undefined;
		this.redraw?.();
		this.host.viewChanged();
	}

	keptView(): Map<string, PropertyValue> {
		const view = this.shown;
		if (!view) return new Map();
		const keep = (value: number, span: number): PropertyValue => (this.dateAxis ? dateLabelIso(value) : keepNumber(value, span));
		const xSpan = view.xMax - view.xMin;
		const ySpan = view.yMax - view.yMin;
		return new Map<string, PropertyValue>([
			['X', [keep(view.xMin, xSpan), keep(view.xMax, xSpan)]],
			['Y', [keepNumber(view.yMin, ySpan), keepNumber(view.yMax, ySpan)]],
		]);
	}

	zoom(factor: number): void {
		const view = this.shown;
		if (!view) return;
		this.zoomAt(factor, view.width / 2, view.height / 2);
		this.host.viewSettled();
	}

	shift(fx: number, fy: number): void {
		const view = this.shown;
		if (!view || this.pieMode) return;
		const dx = (view.xMax - view.xMin) * fx;
		const dy = (view.yMax - view.yMin) * fy;
		this.view = { ...view, xMin: view.xMin + dx, xMax: view.xMax + dx, yMin: view.yMin + dy, yMax: view.yMax + dy };
		this.schedule();
		this.host.viewChanged();
		this.host.viewSettled();
	}

	private zoomAt(factor: number, px: number, py: number): void {
		const view = this.shown;
		if (!view || this.pieMode) return;
		const x = fromPixelX(view, px);
		const y = fromPixelY(view, py);
		this.view = { ...view, xMin: x - (x - view.xMin) * factor, xMax: x + (view.xMax - x) * factor, yMin: y - (y - view.yMin) * factor, yMax: y + (view.yMax - y) * factor };
		this.schedule();
		this.host.viewChanged();
	}

	anchor(name: string): Point | undefined {
		const match = /^\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/.exec(name.trim());
		const view = this.shown;
		if (!match || !view) return undefined;
		const rect = this.svgHost.getBoundingClientRect();
		return { x: rect.left + toPixelX(view, Number(match[1])), y: rect.top + toPixelY(view, Number(match[2])) };
	}

	draw(program: PlotProgram, evaluated: Evaluated, colorOf: (item: PlotItem) => string, block: ResolvedBlock, context: RenderContext): void {
		this.redraw = () => this.paint(program, evaluated, colorOf, block, context);
		this.redraw();
	}

	private initialView(program: PlotProgram, evaluated: Evaluated, block: ResolvedBlock, width: number, height: number, seriesList: { item: PlotItem; series: Series }[]): Viewport {
		const xRange = rangeOf(block.property.get('X'));
		const yRange = rangeOf(block.property.get('Y'));
		const dataX: number[] = [];
		const dataY: number[] = [];
		let bar = false;
		for (const { item, series } of seriesList) {
			series.xList.forEach((x, index) => {
				const y = series.yList[index]!;
				if (Number.isFinite(x) && Number.isFinite(y)) {
					dataX.push(x);
					dataY.push(y);
				}
			});
			if (textOf(item.style.get('Kind')) === 'Bar' || series.categoryList) bar = true;
		}
		for (const item of program.itemList) {
			if (item.kind !== 'Point') continue;
			try {
				for (const point of pointListOf(item, evaluated)) {
					if (Number.isFinite(point[0]!) && Number.isFinite(point[1]!)) {
						dataX.push(point[0]!);
						dataY.push(point[1]!);
					}
				}
			} catch {
				// reported with the line
			}
		}
		const hasSeries = seriesList.length > 0;
		const aspectText = textOf(block.property.get('Aspect'));
		// Equal: one unit as long on both axes; Free: each fills the box; a box's shape (4:3) keeps a graph's units equal
		const equal = aspectText === 'Equal' ? true : aspectText === 'Free' ? false : !hasSeries;
		const fit = (list: number[], pad: number, zero: boolean): [number, number] | undefined => {
			if (list.length === 0) return undefined;
			let min = Math.min(...list);
			let max = Math.max(...list);
			if (zero) {
				min = Math.min(min, 0);
				max = Math.max(max, 0);
			}
			if (max === min) {
				min -= 1;
				max += 1;
			}
			const margin = (max - min) * pad;
			return [zero && min === 0 ? 0 : min - margin, max + margin];
		};
		let x = xRange ?? (hasSeries ? fit(dataX, bar ? 0.08 : 0.05, false) : undefined);
		if (x && bar && !xRange) {
			// room for half a bar on each side: a bar is as wide as the gap between its neighbours (a month for months)
			const distinct = [...new Set(dataX)].sort((a, b) => a - b);
			let gap = Number.POSITIVE_INFINITY;
			for (let index = 1; index < distinct.length; index++) gap = Math.min(gap, distinct[index]! - distinct[index - 1]!);
			const half = (Number.isFinite(gap) ? gap : 1) * 0.6;
			x = [Math.min(x[0], distinct[0]! - half), Math.max(x[1], distinct.at(-1)! + half)];
		}
		let y = yRange ?? (hasSeries ? fit(dataY, 0.1, bar) : undefined);
		const pixelRatio = height / width;
		if (!x && !y) x = [-10, 10];
		if (equal) {
			if (x && !y) {
				const span = (x[1] - x[0]) * pixelRatio;
				y = [-span / 2, span / 2];
			} else if (y && !x) {
				const span = (y[1] - y[0]) / pixelRatio;
				x = [-span / 2, span / 2];
			}
		}
		x ??= [-10, 10];
		y ??= [-10 * pixelRatio, 10 * pixelRatio];
		return { xMin: x[0], xMax: x[1], yMin: y[0], yMax: y[1], width, height };
	}

	private paint(program: PlotProgram, evaluated: Evaluated, colorOf: (item: PlotItem) => string, block: ResolvedBlock, context: RenderContext): void {
		this.lastWidth = this.element.clientWidth;
		const width = Math.max(120, this.lastWidth || 600);
		const height = Math.max(80, this.element.clientHeight || 300);
		// drawn mid-layout (a Grid's column is narrower for a moment while the note draws again), the width
		// is back before the observer looks, so it never says: look again once the page has settled
		cancelAnimationFrame(this.widthCheck);
		this.widthCheck = requestAnimationFrame(() => {
			if (this.element.isConnected && this.element.clientWidth !== this.lastWidth) this.schedule();
		});
		this.noteMap.clear();
		const seriesList: { item: PlotItem; series: Series }[] = [];
		for (const item of program.itemList) {
			if (item.kind !== 'Data') continue;
			try {
				seriesList.push({ item, series: seriesOf(item, evaluated) });
			} catch (error) {
				this.noteMap.set(item, error instanceof Error ? error.message : String(error));
			}
		}
		this.dateAxis = seriesList.some(({ series }) => series.dateAxis);
		this.categoryList = seriesList.find(({ series }) => series.categoryList)?.series.categoryList;
		const pie = seriesList.find(({ item }) => textOf(item.style.get('Kind')) === 'Pie' || textOf(item.style.get('Kind')) === 'Donut');
		this.pieMode = pie !== undefined;
		this.element.toggleAttribute('data-pie', this.pieMode);
		this.barList = [];
		if (pie) {
			this.shown = { xMin: -1, xMax: 1, yMin: -1, yMax: 1, width, height };
			this.hoverList = [];
			const how = combineText(pie.item, Boolean(pie.series.categoryList));
			const unit = how?.startsWith('count') ? undefined : evaluated.columnInfo(pie.item.partList?.[1])?.unit;
			const drawn = pieSvg(pie.item, pie.series, width, height, (color) => context.resolveColor(color) ?? color, unit, this.host.tagColor, { swatch: cornerOf(this.element, pie.item.style.get('DotRadius'), '--oi-plot-dot-radius', 4), row: radiusOf(this.element, '--oi-radius-highlight', 6) });
			this.pieItem = pie.item;
			this.svgHost.innerHTML = drawn.svg;
			this.sliceList = drawn.sliceList;
			if (this.pinned !== undefined && this.pinned >= this.sliceList.length) this.pinned = undefined;
			this.accent('slice', this.pinned);
			return;
		}
		this.sliceList = [];
		this.pinned = undefined;
		let view = this.view ? { ...this.view, width, height } : this.initialView(program, evaluated, block, width, height, seriesList);
		if (this.view && (this.view.width !== width || this.view.height !== height)) {
			// a new size keeps the scale: the view grows or shrinks around its middle
			const sx = ((view.xMax - view.xMin) / this.view.width) * width;
			const sy = ((view.yMax - view.yMin) / this.view.height) * height;
			const cx = (view.xMin + view.xMax) / 2;
			const cy = (view.yMin + view.yMax) / 2;
			view = { xMin: cx - sx / 2, xMax: cx + sx / 2, yMin: cy - sy / 2, yMax: cy + sy / 2, width, height };
			this.view = view;
		}
		this.shown = view;
		const resolve = (color: string): string => context.resolveColor(color) ?? color;
		const showGrid = block.property.get('Grid') !== false;
		const showAxis = block.property.get('Axis') !== false;
		let grid = '';
		let axis = '';
		let label = '';
		const xTickList = this.categoryList
			? this.categoryList.map((name, index) => ({ value: index, label: name })).filter((tick) => tick.value >= view.xMin && tick.value <= view.xMax)
			: this.dateAxis
				? dateTickList(view.xMin, view.xMax, width)
				: numberTickList(view.xMin, view.xMax, width);
		const yTickList = numberTickList(view.yMin, view.yMax, height, 60);
		const xAxisY = Math.min(height - 16, Math.max(2, toPixelY(view, 0)));
		const yAxisX = Math.min(width - 4, Math.max(28, toPixelX(view, 0)));
		const bottomLabel = this.dateAxis || this.categoryList || toPixelY(view, 0) > height - 16 || toPixelY(view, 0) < 0;
		const leftLabel = this.dateAxis || this.categoryList || toPixelX(view, 0) < 28 || toPixelX(view, 0) > width;
		for (const tick of xTickList) {
			const px = toPixelX(view, tick.value);
			if (showGrid && !this.categoryList) grid += `M${px.toFixed(1)} 0V${height}`;
			if (showAxis) {
				const y = bottomLabel ? height - 4 : xAxisY + 13;
				if (tick.value !== 0 || bottomLabel) label += `<text x="${px.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle">${escapeHtml(tick.label)}</text>`;
			}
		}
		for (const tick of yTickList) {
			const py = toPixelY(view, tick.value);
			if (showGrid) grid += `M0 ${py.toFixed(1)}H${width}`;
			if (showAxis && (tick.value !== 0 || leftLabel)) {
				const x = leftLabel ? 4 : yAxisX - 5;
				label += `<text x="${x.toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="${leftLabel ? 'start' : 'end'}">${escapeHtml(tick.label)}</text>`;
			}
		}
		if (showAxis) {
			const zeroY = toPixelY(view, 0);
			const zeroX = toPixelX(view, 0);
			if (zeroY >= 0 && zeroY <= height) axis += `M0 ${zeroY.toFixed(1)}H${width}`;
			if (zeroX >= 0 && zeroX <= width && !this.dateAxis && !this.categoryList) axis += `M${zeroX.toFixed(1)} 0V${height}`;
		}
		// the axes are named after the columns drawn (and how they are combined), unless XLabel and YLabel say
		const xName = textOf(block.property.get('XLabel')) ?? (seriesList.length ? seriesList.map(({ item }) => axisName(evaluated.columnInfo(item.partList?.[0]), undefined)).find(Boolean) : undefined);
		const yName =
			textOf(block.property.get('YLabel')) ??
			(seriesList.length
				? [...new Set(seriesList.map(({ item }) => {
						const how = combineText(item, Boolean(seriesList.find((entry) => entry.item === item)?.series.categoryList));
						return axisName(evaluated.columnInfo(item.partList?.[1]), how);
					}).filter(Boolean))].join(', ') || undefined
				: undefined);
		if (xName) label += `<text class="oi-plot-axis-name" x="${width - 6}" y="${(bottomLabel ? height - 18 : xAxisY - 6).toFixed(1)}" text-anchor="end">${escapeHtml(xName)}</text>`;
		if (yName) label += `<text class="oi-plot-axis-name" x="${(leftLabel ? 6 : yAxisX + 6).toFixed(1)}" y="14">${escapeHtml(yName)}</text>`;
		// what each line draws
		let region = '';
		let curve = '';
		let mark = '';
		this.hoverList = [];
		this.handleList = [];
		const strokeOf = (item: PlotItem, color: string, fallbackWidth = 2.2): string => {
			const lineWidth = typeof item.style.get('Width') === 'number' ? (item.style.get('Width') as number) : fallbackWidth;
			const dash = item.style.get('Style') === 'Dashed' ? ' stroke-dasharray="7 5"' : item.style.get('Style') === 'Dotted' ? ' stroke-dasharray="1.5 4" stroke-linecap="round"' : '';
			const opacity = typeof item.style.get('Opacity') === 'number' ? ` stroke-opacity="${item.style.get('Opacity')}"` : '';
			return `fill="none" stroke="${escapeHtml(color)}" stroke-width="${lineWidth}"${dash}${opacity} stroke-linejoin="round"`;
		};
		const fail = (item: PlotItem, error: unknown): void => {
			this.noteMap.set(item, error instanceof Error ? error.message : String(error));
		};
		for (const item of program.itemList) {
			const color = resolve(colorOf(item));
			if (isHidden(program, item)) continue;
			try {
				switch (item.kind) {
					case 'Explicit':
					case 'Function': {
						if (item.kind === 'Function' && (item.parameterList?.length !== 1 || item.parameterList[0] !== 'x')) break;
						const along = item.kind === 'Explicit' && item.name === 'x' ? 'y' : 'x';
						const run = evaluated.compiled(item.right!);
						const { scope, variable } = localScope(evaluated.scope);
						const work = (value: number): number => {
							variable[along] = value;
							return toNumber(run(scope));
						};
						const domain = rangeOf(item.style.get('Domain'));
						curve += `<path d="${pathOf(sampleFunction(work, view, along, domain))}" ${strokeOf(item, color)}/>`;
						this.hoverList.push({ kind: 'Curve', color, work, along });
						// {Cobweb: 0.2}: the map's cobweb from 0.2 (draw y = x beside it to read it)
						const from = numberOf(item.style.get('Cobweb'));
						if (from !== undefined && along === 'x') {
							const web = cobweb(work, from, clamp(Math.round(numberOf(item.style.get('Steps')) ?? 30), 1, 2000));
							curve += `<path d="${pathOf([web.flatMap(([x, y]) => [toPixelX(view, x), toPixelY(view, y)])])}" fill="none" stroke="${escapeHtml(color)}" stroke-width="1.3" stroke-linejoin="round" opacity="0.85"/>`;
							this.noteMap.set(item, `x_${(web.length - 1) / 2} = ${numberText(web.at(-1)![0])}`);
						}
						break;
					}
					case 'Polar': {
						const run = evaluated.compiled(item.right!);
						const { scope, variable } = localScope(evaluated.scope);
						const range = rangeOf(item.style.get('Theta')) ?? rangeOf(item.style.get('T')) ?? [0, 2 * Math.PI];
						const work = (theta: number): [number, number] => {
							variable['θ'] = theta;
							variable.t = theta;
							const r = toNumber(run(scope));
							return [r * Math.cos(theta), r * Math.sin(theta)];
						};
						curve += `<path d="${pathOf(sampleCurve(work, range[0], range[1], view, 720))}" ${strokeOf(item, color)}/>`;
						break;
					}
					case 'Parametric': {
						const [xNode, yNode] = item.partList!;
						const runX = evaluated.compiled(xNode!);
						const runY = evaluated.compiled(yNode!);
						const { scope, variable } = localScope(evaluated.scope);
						const range = rangeOf(item.style.get('T')) ?? [0, 2 * Math.PI];
						const work = (t: number): [number, number] => {
							variable.t = t;
							return [toNumber(runX(scope)), toNumber(runY(scope))];
						};
						curve += `<path d="${pathOf(sampleCurve(work, range[0], range[1], view))}" ${strokeOf(item, color)}/>`;
						break;
					}
					case 'Implicit': {
						const { left, right, relation } = item;
						const runLeft = evaluated.compiled(left!);
						const runRight = evaluated.compiled(right!);
						const { scope, variable } = localScope(evaluated.scope);
						const work = (x: number, y: number): number => {
							variable.x = x;
							variable.y = y;
							return toNumber(runLeft(scope)) - toNumber(runRight(scope));
						};
						if (relation !== '=') {
							const strict = relation === '<' || relation === '>';
							const below = relation === '<' || relation === '<=';
							const fill = `fill="${escapeHtml(color)}" fill-opacity="${typeof item.style.get('Opacity') === 'number' ? item.style.get('Opacity') : 0.2}"`;
							// y < f(x) (or f(x) > y): the area under or over the curve, exactly
							const yLeft = left!.kind === 'Name' && left!.name === 'y' && !nameUses(right!, 'y');
							const yRight = right!.kind === 'Name' && right!.name === 'y' && !nameUses(left!, 'y');
							if (yLeft || yRight) {
								const runCurve = yLeft ? runRight : runLeft;
								const curveWork = (x: number): number => {
									variable.x = x;
									return toNumber(runCurve(scope));
								};
								const under = yLeft ? below : !below;
								const lineList = sampleFunction(curveWork, view, 'x');
								for (const line of lineList) {
									const edge = under ? height + 10 : -10;
									region += `<path d="${pathOf([line])}L${line.at(-2)!.toFixed(1)} ${edge}L${line[0]!.toFixed(1)} ${edge}Z" ${fill}/>`;
								}
								curve += `<path d="${pathOf(lineList)}" ${strokeOf(item, color, 2)}${strict ? ' stroke-dasharray="7 5"' : ''}/>`;
							} else {
								const rectList = shadeRegion((x, y) => {
									const value = work(x, y);
									return below ? (strict ? value < 0 : value <= 0) : strict ? value > 0 : value >= 0;
								}, view);
								let data = '';
								for (let index = 0; index < rectList.length; index += 4) data += `M${rectList[index]} ${rectList[index + 1]}h${rectList[index + 2]}v${rectList[index + 3]}h${-rectList[index + 2]!}z`;
								region += `<path d="${data}" ${fill}/>`;
								curve += `<path d="${pathOf(joinSegment(marchSquare(work, view)))}" ${strokeOf(item, color, 2)}${strict ? ' stroke-dasharray="7 5"' : ''}/>`;
							}
						} else curve += `<path d="${pathOf(joinSegment(marchSquare(work, view)))}" ${strokeOf(item, color)}/>`;
						break;
					}
					case 'Point': {
						const pointList = pointListOf(item, evaluated);
						const pixelList: number[] = [];
						const name = textOf(item.style.get('Label')) ?? item.name;
						const movable = pointList.length === 1 && this.host.movable(item);
						for (const point of pointList) {
							const px = toPixelX(view, point[0]!);
							const py = toPixelY(view, point[1]!);
							if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
							pixelList.push(px, py);
							mark += pointMark(this.host.pointShape(item), px, py, 4.5, escapeHtml(color));
							if (movable) {
								// a ring says it can be dragged
								mark += `<circle class="oi-plot-handle" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="9" fill="${escapeHtml(color)}" fill-opacity="0.18" stroke="${escapeHtml(color)}" stroke-opacity="0.5"/>`;
								this.handleList.push({ item, px, py });
							}
							if (name) mark += `<text class="oi-plot-point-label" x="${(px + 8).toFixed(1)}" y="${(py - 8).toFixed(1)}" fill="${escapeHtml(color)}">${escapeHtml(name)}</text>`;
						}
						this.hoverList.push({ kind: 'Point', color, pixelList });
						// (0.5, 0) {Flow: F}: the path from this point through the field F (drag the point to move it)
						const fieldName = textOf(item.style.get('Flow'));
						if (fieldName) {
							const own = evaluated.scope.functionMap?.[fieldName];
							if (!own) throw new Error(`${fieldName} is no field here: write F(x, y) = (…, …)`);
							const field = (x: number, y: number): Point2 => {
								const value = own(x, y);
								return Array.isArray(value) ? [toNumber(value[0] ?? Number.NaN), toNumber(value[1] ?? Number.NaN)] : [Number.NaN, Number.NaN];
							};
							const startList = pointList.filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1])).map((point): Point2 => [point[0]!, point[1]!]);
							curve += flowSvg(field, startList, view, color, item.style.get('Arrow') !== false, numberOf(item.style.get('Width')) ?? 2);
						}
						break;
					}
					case 'Data': {
						const series = seriesList.find((entry) => entry.item === item)?.series;
						if (!series) break;
						const how = combineText(item, Boolean(series.categoryList));
						const unit = how?.startsWith('count') ? undefined : evaluated.columnInfo(item.partList?.[1])?.unit;
						const drawn = this.drawSeries(item, series, view, color, strokeOf, unit, resolve);
						region += drawn.region;
						curve += drawn.curve;
						mark += drawn.mark;
						// a bar lights up whole (see showHover); other kinds show the point nearest
						if (!drawn.bar) this.hoverList.push({ kind: 'Point', color, pixelList: drawn.pixelList, categoryList: series.categoryList, dateAxis: series.dateAxis });
						const trendKind = (['Linear', 'Quadratic', 'Exponential'] as TrendKind[]).find((kind) => kind === textOf(item.style.get('Trend')));
						if (trendKind) {
							const trend = fitTrend(trendKind, series.xList, series.yList);
							if (trend) {
								curve += `<path d="${pathOf(sampleFunction(trend.at, view, 'x'))}" fill="none" stroke="${escapeHtml(color)}" stroke-width="1.6" stroke-dasharray="6 4" opacity="0.85"/>`;
								this.noteMap.set(item, trendText(trend, series.dateAxis));
							} else this.noteMap.set(item, 'not enough points for a trend');
						}
						break;
					}
					case 'Field': {
						curve += fieldSvg(item, evaluated, view, color, resolve, () => themeGradientStop(this.element));
						// {Flow: 4}: paths through it from a 4 × 4 grid of starts (a phase portrait)
						const seed = numberOf(item.style.get('Flow'));
						if (seed !== undefined && !item.space) {
							const count = clamp(Math.round(seed), 1, 12);
							const startList: Point2[] = [];
							for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) startList.push([view.xMin + ((column + 0.5) / count) * (view.xMax - view.xMin), view.yMin + ((row + 0.5) / count) * (view.yMax - view.yMin)]);
							curve += flowSvg(fieldFunction(item, evaluated), startList, view, color, item.style.get('Arrow') !== false, numberOf(item.style.get('Width')) ?? 1.4);
						}
						break;
					}
					case 'Complex': {
						region += complexSvg(item, evaluated, view);
						this.noteMap.set(item, t('the color is the angle of w, the light its size: dark at a zero, bright at a pole'));
						break;
					}
					case 'Sequence': {
						const drawn = sequenceSvg(item, evaluated, view, color, this.element, this.host.pointShape(item), (text) => this.noteMap.set(item, text));
						region += drawn.region;
						curve += drawn.curve;
						mark += drawn.mark;
						break;
					}
					default:
				}
			} catch (error) {
				fail(item, error);
			}
		}
		const clip = `oi-plot-clip-${Math.random().toString(36).slice(2, 8)}`;
		this.svgHost.innerHTML =
			`<svg class="oi-plot-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${t('Plot')}">` +
			`<defs><clipPath id="${clip}"><rect width="${width}" height="${height}"/></clipPath></defs>` +
			`<g clip-path="url(#${clip})">` +
			(grid ? `<path class="oi-plot-grid" d="${grid}"/>` : '') +
			(axis ? `<path class="oi-plot-axis" d="${axis}"/>` : '') +
			region +
			curve +
			mark +
			`</g><g class="oi-plot-label">${label}</g></svg>`;
		this.hover.hidden = true;
	}

	private drawSeries(item: PlotItem, series: Series, view: Viewport, color: string, strokeOf: (item: PlotItem, color: string, width?: number) => string, unit?: string, resolve: (color: string) => string = (value) => value): { region: string; curve: string; mark: string; pixelList: number[]; bar: boolean } {
		const kind = textOf(item.style.get('Kind')) ?? (series.categoryList ? 'Bar' : 'Scatter');
		const pairList = series.xList.map((x, index) => [x, series.yList[index]!] as [number, number]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
		if (kind === 'Line' || kind === 'Area') pairList.sort((a, b) => a[0] - b[0]);
		const pixelList = pairList.flatMap(([x, y]) => [toPixelX(view, x), toPixelY(view, y)]);
		let region = '';
		let curve = '';
		let mark = '';
		const safe = escapeHtml(color);
		if (kind === 'Bar') {
			const sorted = [...new Set(pairList.map(([x]) => x))].sort((a, b) => a - b);
			let gap = series.categoryList ? 1 : Number.POSITIVE_INFINITY;
			for (let index = 1; index < sorted.length; index++) gap = Math.min(gap, sorted[index]! - sorted[index - 1]!);
			if (!Number.isFinite(gap)) gap = (view.xMax - view.xMin) / 20;
			const barWidth = Math.max(2, ((gap * view.width) / (view.xMax - view.xMin)) * 0.72);
			const zero = Math.min(view.height + 2, Math.max(-2, toPixelY(view, 0)));
			const group = textOf(item.style.get('Group'));
			// colored by value (`Gradient`): the lowest bar takes the first color, the highest the last
			const gradient = gradientStopOf(item, resolve);
			const valueList = pairList.map(([, y]) => y);
			const low = Math.min(...valueList);
			const high = Math.max(...valueList);
			// the end away from zero is rounded (the theme's control radius, in the app's continuous corners)
			const corner = Math.min(cornerOf(this.element, item.style.get('BarRadius'), '--oi-plot-bar-radius', 6), barWidth / 2);
			for (let index = 0; index < pixelList.length; index += 2) {
				const px = pixelList[index]!;
				const py = pixelList[index + 1]!;
				const [x, y] = pairList[index / 2]!;
				const name = seriesXName(x, series, group);
				// a bar's own color (CategoryColor), then by value (Gradient), then its tag's, then the line's
				const own = categoryColorOf(item, name) ?? (gradient ? gradientCss(gradient, high > low ? (y - low) / (high - low) : 1) : series.categoryList ? this.host.tagColor?.(name) : undefined);
				const barColor = own ? resolve(own) : color;
				this.barList.push({ left: px - barWidth / 2, right: px + barWidth / 2, x: px, y: Math.min(py, zero), label: `${name} · ${withUnit(y, unit)}`, color: barColor, item, name });
				const end = Math.min(corner, Math.abs(zero - py));
				const radius: [number, number, number, number] = py <= zero ? [end, end, 0, 0] : [0, 0, end, end];
				region += `<path data-bar="${this.barList.length - 1}" d="${smoothRectPath(px - barWidth / 2, Math.min(py, zero), barWidth, Math.abs(zero - py), radius)}" fill="${escapeHtml(barColor)}" fill-opacity="0.85"/>`;
			}
		} else if (kind === 'Line' || kind === 'Area') {
			if (pixelList.length >= 2) {
				if (kind === 'Area') {
					const zero = toPixelY(view, 0);
					region += `<path d="${pathOf([pixelList])}L${pixelList.at(-2)!.toFixed(1)} ${zero.toFixed(1)}L${pixelList[0]!.toFixed(1)} ${zero.toFixed(1)}Z" fill="${safe}" fill-opacity="0.18"/>`;
				}
				curve += `<path d="${pathOf([pixelList])}" ${strokeOf(item, color)}/>`;
				if (pixelList.length <= 120) for (let index = 0; index < pixelList.length; index += 2) mark += pointMark(this.host.pointShape(item), pixelList[index]!, pixelList[index + 1]!, 2.6, safe);
			}
		} else {
			for (let index = 0; index < pixelList.length; index += 2) mark += pointMark(this.host.pointShape(item), pixelList[index]!, pixelList[index + 1]!, 3.6, safe, 0.9);
		}
		return { region, curve, mark, pixelList, bar: kind === 'Bar' };
	}

	// ------------------------------------------------------------ pointer

	private bind(): void {
		const element = this.element;
		// a right-click on a slice or a bar: its own color
		element.addEventListener('contextmenu', (event) => {
			if (!this.host.pickCategoryColor || !this.host.interactive()) return;
			const target = event.target as Element;
			const slice = target.closest<SVGElement>('[data-slice]');
			const bar = target.closest<SVGElement>('[data-bar]');
			let picked: { item: PlotItem; name: string } | undefined;
			if (slice && this.pieItem) picked = { item: this.pieItem, name: this.sliceList[Number(slice.dataset.slice)]?.name ?? '' };
			else if (bar) {
				const entry = this.barList[Number(bar.dataset.bar)];
				// that bar's own color, over the line's (one color or a gradient), a table's, and the theme's
				if (entry?.name) {
					event.preventDefault();
					event.stopPropagation();
					this.host.pickCategoryColor(entry.item, entry.name, event.clientX, event.clientY + 6);
				}
				return;
			}
			if (!picked?.name) return;
			event.preventDefault();
			event.stopPropagation();
			this.host.pickCategoryColor(picked.item, picked.name, event.clientX, event.clientY + 6);
		});
		element.addEventListener('pointerdown', (event) => {
			if (this.pieMode) {
				const swatch = (event.target as Element).closest<SVGElement>('.oi-plot-pie-swatch');
				if (swatch && this.pieItem && this.host.pickCategoryColor && this.host.interactive() && event.button === 0) {
					event.preventDefault();
					const rect = swatch.getBoundingClientRect();
					this.host.pickCategoryColor(this.pieItem, this.sliceList[Number(swatch.dataset.swatch)]?.name ?? '', rect.left, rect.bottom + 4);
					return;
				}
				const slice = (event.target as Element).closest<SVGElement>('[data-slice]');
				const index = slice ? Number(slice.dataset.slice) : undefined;
				this.pinned = index === undefined || index === this.pinned ? undefined : index;
				this.accent('slice', event.pointerType === 'mouse' ? (index ?? this.pinned) : this.pinned);
				return;
			}
			if (!this.host.interactive() || (event.target as Element).closest('button')) return;
			if (event.button !== 0 && event.pointerType === 'mouse') return;
			if (waitsForTap(this.host, element, event)) return;
			this.host.focus();
			// a point that can be dragged moves; elsewhere the view does
			const handle = this.handleAt(event);
			if (handle && this.pointerMap.size === 0) {
				element.setPointerCapture(event.pointerId);
				this.pointDrag = { item: handle.item, pointerId: event.pointerId };
				event.preventDefault();
				return;
			}
			element.setPointerCapture(event.pointerId);
			this.pointerMap.set(event.pointerId, { x: event.clientX, y: event.clientY });
			this.startGesture();
			event.preventDefault();
		});
		element.addEventListener('pointermove', (event) => {
			if (this.pointDrag && event.pointerId === this.pointDrag.pointerId) {
				const spot = this.dataAt(event);
				if (spot) this.host.dragPoint(this.pointDrag.item, spot.x, spot.y, false);
				return;
			}
			const known = this.pointerMap.get(event.pointerId);
			if (!known) {
				if (event.pointerType === 'mouse') {
					this.showHover(event);
					element.style.cursor = this.host.interactive() && this.handleAt(event) ? 'move' : '';
				}
				return;
			}
			known.x = event.clientX;
			known.y = event.clientY;
			this.moveGesture();
		});
		const end = (event: PointerEvent): void => {
			if (this.pointDrag && event.pointerId === this.pointDrag.pointerId) {
				const spot = this.dataAt(event);
				const item = this.pointDrag.item;
				this.pointDrag = undefined;
				if (spot) this.host.dragPoint(item, spot.x, spot.y, true);
				return;
			}
			if (!this.pointerMap.delete(event.pointerId)) return;
			this.startGesture();
			if (this.pointerMap.size === 0 && this.moving) {
				this.moving = false;
				this.host.viewSettled();
			}
		};
		element.addEventListener('pointerup', end);
		element.addEventListener('pointercancel', end);
		element.addEventListener('pointerleave', () => {
			if (this.pieMode) this.accent('slice', this.pinned);
			else if (this.pointerMap.size === 0) {
				this.hover.hidden = true;
				if (this.barList.length) this.accent('bar', undefined);
			}
		});
		element.addEventListener(
			'wheel',
			(event) => {
				if (!this.host.interactive() || !(this.host.focused() || event.ctrlKey)) return;
				event.preventDefault();
				const rect = this.svgHost.getBoundingClientRect();
				const factor = Math.exp(event.deltaY * (event.ctrlKey ? 0.01 : 0.0015) * (event.deltaMode === 1 ? 16 : 1));
				this.zoomAt(factor, event.clientX - rect.left, event.clientY - rect.top);
				// a burst of turns is one step
				clearTimeout(this.wheelTimer);
				this.wheelTimer = setTimeout(() => this.host.viewSettled(), 400);
			},
			{ passive: false },
		);
		element.addEventListener('dblclick', (event) => {
			if (!this.host.interactive() || (event.target as Element).closest('button')) return;
			event.preventDefault();
			this.resetView();
			this.host.viewSettled();
		});
	}

	/** The draggable point under the pointer (within 12 px). */
	private handleAt(event: PointerEvent): { item: PlotItem; px: number; py: number } | undefined {
		const rect = this.svgHost.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		return this.handleList.find((handle) => Math.hypot(handle.px - x, handle.py - y) <= 12);
	}

	/** The plot coordinates under the pointer, rounded to what the zoom shows. */
	private dataAt(event: PointerEvent): { x: number; y: number } | undefined {
		const view = this.shown;
		if (!view) return undefined;
		const rect = this.svgHost.getBoundingClientRect();
		const round = (value: number, span: number): number => {
			const step = niceStep(span / 200);
			return Number((Math.round(value / step) * step).toPrecision(12));
		};
		return { x: round(fromPixelX(view, event.clientX - rect.left), view.xMax - view.xMin), y: round(fromPixelY(view, event.clientY - rect.top), view.yMax - view.yMin) };
	}

	/** One finger (or the mouse) pans; two pinch. Starts again whenever a finger comes or goes. */
	private startGesture(): void {
		const view = this.shown;
		const list = [...this.pointerMap.values()];
		this.pan = undefined;
		this.pinch = undefined;
		if (!view || list.length === 0) return;
		if (list.length === 1) this.pan = { view, x: list[0]!.x, y: list[0]!.y };
		else {
			const [a, b] = list as [{ x: number; y: number }, { x: number; y: number }];
			this.pinch = { view, distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		}
	}

	private moveGesture(): void {
		if (this.pieMode) return;
		const list = [...this.pointerMap.values()];
		this.hover.hidden = true;
		if (this.pan && list.length === 1) {
			const { view, x, y } = this.pan;
			const dx = ((list[0]!.x - x) / view.width) * (view.xMax - view.xMin);
			const dy = ((list[0]!.y - y) / view.height) * (view.yMax - view.yMin);
			this.view = { ...view, xMin: view.xMin - dx, xMax: view.xMax - dx, yMin: view.yMin + dy, yMax: view.yMax + dy };
		} else if (this.pinch && list.length >= 2) {
			const [a, b] = list as [{ x: number; y: number }, { x: number; y: number }];
			const { view, distance, x, y } = this.pinch;
			const factor = distance / (Math.hypot(a.x - b.x, a.y - b.y) || 1);
			const rect = this.svgHost.getBoundingClientRect();
			const cx = fromPixelX(view, x - rect.left);
			const cy = fromPixelY(view, y - rect.top);
			const mx = (a.x + b.x) / 2 - x;
			const my = (a.y + b.y) / 2 - y;
			const sx = (view.xMax - view.xMin) / view.width;
			const sy = (view.yMax - view.yMin) / view.height;
			this.view = {
				...view,
				xMin: cx - (cx - view.xMin) * factor - mx * sx * factor,
				xMax: cx + (view.xMax - cx) * factor - mx * sx * factor,
				yMin: cy - (cy - view.yMin) * factor + my * sy * factor,
				yMax: cy + (view.yMax - cy) * factor + my * sy * factor,
			};
		} else return;
		this.moving = true;
		this.schedule();
		this.host.viewChanged();
	}

	/** The point on a curve (or the data point) nearest the pointer, with its coordinates. */
	private showHover(event: PointerEvent): void {
		const view = this.shown;
		if (!view) return;
		if (this.pieMode) {
			const slice = (event.target as Element).closest<SVGElement>('[data-slice]');
			this.accent('slice', slice ? Number(slice.dataset.slice) : this.pinned);
			return;
		}
		const rect = this.svgHost.getBoundingClientRect();
		const px = event.clientX - rect.left;
		const py = event.clientY - rect.top;
		// over a bar's column: that bar, lit, with its value
		if (this.barList.length) {
			const index = this.barList.findIndex((bar) => px >= bar.left && px <= bar.right);
			this.accent('bar', index >= 0 ? index : undefined);
			if (index >= 0) return;
		}
		let best: { x: number; y: number; distance: number; color: string; label: string } | undefined;
		const xText = (value: number, target?: HoverTarget): string => {
			if (target?.categoryList) return target.categoryList[Math.round(value)] ?? '';
			if (this.dateAxis) return dateLabel(value);
			return numberLabel(value, (view.xMax - view.xMin) / 1000);
		};
		const yText = (value: number): string => numberLabel(value, (view.yMax - view.yMin) / 1000);
		for (const target of this.hoverList) {
			if (target.kind === 'Curve' && target.work) {
				if (target.along === 'x') {
					const value = target.work(fromPixelX(view, px));
					const cy = toPixelY(view, value);
					const distance = Math.abs(cy - py);
					if (Number.isFinite(cy) && distance < 14 && (!best || distance < best.distance)) best = { x: px, y: cy, distance, color: target.color, label: `(${xText(fromPixelX(view, px))}, ${yText(value)})` };
				} else {
					const value = target.work(fromPixelY(view, py));
					const cx = toPixelX(view, value);
					const distance = Math.abs(cx - px);
					if (Number.isFinite(cx) && distance < 14 && (!best || distance < best.distance)) best = { x: cx, y: py, distance, color: target.color, label: `(${xText(value)}, ${yText(fromPixelY(view, py))})` };
				}
			} else if (target.pixelList) {
				for (let index = 0; index < target.pixelList.length; index += 2) {
					const distance = Math.hypot(target.pixelList[index]! - px, target.pixelList[index + 1]! - py);
					if (distance < 12 && (!best || distance < best.distance)) {
						const x = fromPixelX(view, target.pixelList[index]!);
						best = { x: target.pixelList[index]!, y: target.pixelList[index + 1]!, distance, color: target.color, label: `(${xText(x, target)}, ${yText(fromPixelY(view, target.pixelList[index + 1]!))})` };
					}
				}
			}
		}
		if (!best) {
			this.hover.hidden = true;
			return;
		}
		this.hover.hidden = false;
		delete this.hover.dataset.tag;
		this.hover.style.left = `${best.x}px`;
		this.hover.style.top = `${best.y}px`;
		this.hover.style.setProperty('--oi-plot-hover-color', best.color);
		this.hover.innerHTML = `<span class="oi-plot-hover-dot"></span><span class="oi-plot-hover-label">${escapeHtml(best.label)}</span>`;
		this.keepLabelInside();
	}

	/** Keeps the hover label inside the plot (its frame clips): below its point when there is no room above, and moved in from the sides. */
	private keepLabelInside(): void {
		const label = this.hover.querySelector<HTMLElement>('.oi-plot-hover-label');
		const stage = this.hover.offsetParent as HTMLElement | null;
		if (!label || !stage) return;
		label.style.marginLeft = '';
		label.style.top = '';
		const room = stage.getBoundingClientRect();
		let box = label.getBoundingClientRect();
		if (box.width === 0) return;
		if (box.top < room.top + 2) {
			if (this.hover.dataset.tag) this.hover.dataset.tag = 'Below';
			else label.style.top = '10px';
			box = label.getBoundingClientRect();
		}
		const shift = box.left < room.left + 2 ? room.left + 2 - box.left : box.right > room.right - 2 ? room.right - 2 - box.right : 0;
		if (shift) label.style.marginLeft = `${shift}px`;
	}

	/** Lights one slice (or bar) and dims the rest, with its name and value beside it; undefined: none. */
	private accent(kind: 'slice' | 'bar', index: number | undefined): void {
		const svg = this.svgHost.querySelector<SVGSVGElement>('svg');
		if (!svg) return;
		const on = index === undefined ? undefined : String(index);
		svg.toggleAttribute('data-active', on !== undefined);
		for (const element of svg.querySelectorAll<SVGElement>(`[data-${kind}]`)) element.toggleAttribute('data-on', element.dataset[kind] === on);
		const spot = index === undefined ? undefined : kind === 'slice' ? this.sliceList[index] : this.barList[index] && { ...this.barList[index]!, side: 'Above' as const };
		if (!spot) {
			this.hover.hidden = true;
			return;
		}
		this.hover.hidden = false;
		this.hover.dataset.tag = spot.side;
		this.hover.style.left = `${spot.x}px`;
		this.hover.style.top = `${spot.y}px`;
		this.hover.style.setProperty('--oi-plot-hover-color', spot.color);
		this.hover.innerHTML = `<span class="oi-plot-hover-label">${escapeHtml(spot.label)}</span>`;
		this.keepLabelInside();
	}
}

/** A field's arrows on a grid of the plot's numbers (about one per 44 px, times its Density), grouped by color; they move and grow with a zoom. */
function fieldSvg(item: PlotItem, evaluated: Evaluated, view: Viewport, color: string, resolve: (color: string) => string, theme: () => GradientStop[] | undefined): string {
	const density = densityOf(item);
	const { arrowList: list, stepList } = gridArrowList(item, evaluated, [
		{ range: [view.xMin, view.xMax], count: (view.width / 44) * density },
		{ range: [view.yMin, view.yMax], count: (view.height / 44) * density },
	], [], (placeList) => cachedSliderReference(item, evaluated, placeList));
	// by strength along its own gradient, else the theme's (unless it has one color)
	const gradient = lineGradientStop(item, resolve, true, theme);
	const unitX = view.width / (view.xMax - view.xMin);
	const unitY = view.height / (view.yMax - view.yMin);
	// a cell of the grid on screen: the longest arrow fills it
	const step = Math.min(stepList[0]! * unitX, stepList[1]! * unitY);
	const pathList = new Map<number, string>();
	for (const arrow of list) {
		if (arrow.strength === 0) continue;
		// on screen: x right, y up. Colored by strength, each the same length (its color says how strong it
		// is); in one color, as long as its strength, the strongest a cell
		const dx = arrow.vector[0]! * unitX;
		const dy = -arrow.vector[1]! * unitY;
		const size = Math.hypot(dx, dy) || 1;
		const length = gradient ? step * 0.7 : Math.max(3, step * 0.82 * arrow.strength);
		const ux = dx / size;
		const uy = dy / size;
		const x0 = toPixelX(view, arrow.at[0]!) - (ux * length) / 2;
		const y0 = toPixelY(view, arrow.at[1]!) - (uy * length) / 2;
		const x1 = x0 + ux * length;
		const y1 = y0 + uy * length;
		const head = Math.min(6, length * 0.4);
		const wing = (turn: number): string => {
			const cos = Math.cos(turn);
			const sin = Math.sin(turn);
			return `M${x1.toFixed(1)} ${y1.toFixed(1)}L${(x1 - head * (ux * cos - uy * sin)).toFixed(1)} ${(y1 - head * (ux * sin + uy * cos)).toFixed(1)}`;
		};
		const bucket = gradient ? Math.round(arrow.strength * (gradientStepCount - 1)) : 0;
		pathList.set(bucket, `${pathList.get(bucket) ?? ''}M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}${wing(0.45)}${wing(-0.45)}`);
	}
	const width = typeof item.style.get('Width') === 'number' ? (item.style.get('Width') as number) : 1.5;
	const opacity = typeof item.style.get('Opacity') === 'number' ? ` stroke-opacity="${item.style.get('Opacity')}"` : '';
	return [...pathList]
		.map(([bucket, data]) => `<path d="${data}" fill="none" style="stroke: ${escapeHtml(gradient ? gradientCss(gradient, bucket / (gradientStepCount - 1)) : color)}" stroke-width="${width}"${opacity} stroke-linecap="round"/>`)
		.join('');
}

/** A line that draws something (not a number, a value, or a function of something other than x). */
function drawable(item: PlotItem): boolean {
	return !['Define', 'Value', 'Folder'].includes(item.kind) && !(item.kind === 'Function' && item.parameterList?.join() !== 'x');
}

// ---------------------------------------------------------------- dynamical systems (dynamic.ts does the numbers)

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** A color the page draws, as a canvas takes it (a theme's color is a variable there). */
function canvasColor(element: HTMLElement, css: string): string {
	const probe = document.createElement('span');
	probe.style.color = css;
	element.append(probe);
	const color = getComputedStyle(probe).color;
	probe.remove();
	return color || css;
}

/** A sequence's step, x_{n+1} from x_n and n (and a parameter an orbit diagram sweeps), and where it starts. */
function sequenceStep(item: PlotItem, evaluated: Evaluated): { step: (x: number, n: number, parameter?: [string, number]) => number; start: number } {
	const run = evaluated.compiled(item.right!);
	const { scope, variable } = localScope(evaluated.scope);
	const name = item.name!;
	const step = (x: number, n: number, parameter?: [string, number]): number => {
		variable[`${name}_n`] = x;
		variable.n = n;
		if (parameter) variable[parameter[0]] = parameter[1];
		return toNumber(run(scope));
	};
	const start = numberOf(item.style.get('Start')) ?? toNumber(evaluated.scope.variable[`${name}_0`] ?? Number.NaN);
	return { step, start };
}

/**
 * A sequence drawn: its values against n (as dots joined); with `Cobweb`, its map, the line y = x, and the
 * cobweb from where it starts; with `Orbit: r`, the orbit diagram over r (`Skip`, `Keep`): a picture of dots.
 */
function sequenceSvg(item: PlotItem, evaluated: Evaluated, view: Viewport, color: string, element: HTMLElement, shape: PointShape, note: (text: string) => void): { region: string; curve: string; mark: string } {
	const { step, start } = sequenceStep(item, evaluated);
	const name = item.name!;
	if (!Number.isFinite(start)) throw new Error(`it needs where it starts: ${name}_0 = 0.2, or {Start: 0.2}`);
	const safe = escapeHtml(color);
	const width = numberOf(item.style.get('Width')) ?? 2;
	const orbitName = textOf(item.style.get('Orbit'));
	if (orbitName) {
		const skip = clamp(Math.round(numberOf(item.style.get('Skip')) ?? 300), 0, 5000);
		const keep = clamp(Math.round(numberOf(item.style.get('Keep')) ?? 150), 1, 2000);
		const columnCount = clamp(Math.round(view.width), 60, 900);
		const parameterList = Array.from({ length: columnCount }, (_, index) => fromPixelX(view, ((index + 0.5) * view.width) / columnCount));
		const pairList = orbit((x, n, parameter) => step(x, n, [orbitName, parameter]), parameterList, start, skip, keep);
		// thousands of dots: drawn on a canvas, put in as one picture, darker where they gather
		const ratio = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(view.width * ratio));
		canvas.height = Math.max(1, Math.round(view.height * ratio));
		const paint = canvas.getContext('2d');
		if (!paint) return { region: '', curve: '', mark: '' };
		paint.fillStyle = canvasColor(element, color);
		paint.globalAlpha = 0.3;
		const size = Math.max(1, ratio * 1.1);
		for (let index = 0; index < pairList.length; index += 2) {
			const px = toPixelX(view, pairList[index]!) * ratio;
			const py = toPixelY(view, pairList[index + 1]!) * ratio;
			if (py >= 0 && py <= canvas.height) paint.fillRect(px - size / 2, py - size / 2, size, size);
		}
		note(`${keep} values of ${name} after ${skip} steps, for each ${orbitName}`);
		return { region: `<image href="${canvas.toDataURL()}" x="0" y="0" width="${view.width}" height="${view.height}" preserveAspectRatio="none"/>`, curve: '', mark: '' };
	}
	const count = clamp(Math.round(numberOf(item.style.get('Steps')) ?? 30), 1, 2000);
	if (item.style.has('Cobweb')) {
		const from = numberOf(item.style.get('Cobweb')) ?? start;
		const map = (x: number): number => step(x, 0);
		const diagonal = `M${toPixelX(view, view.xMin).toFixed(1)} ${toPixelY(view, view.xMin).toFixed(1)}L${toPixelX(view, view.xMax).toFixed(1)} ${toPixelY(view, view.xMax).toFixed(1)}`;
		const web = cobweb(map, from, count);
		const last = web.at(-1)![0];
		note(`${name}_${(web.length - 1) / 2} = ${numberText(last)}`);
		return {
			region: '',
			curve:
				`<path d="${diagonal}" fill="none" stroke="var(--oi-plot-axis, currentColor)" stroke-width="1.2" stroke-dasharray="5 4" opacity="0.7"/>` +
				`<path d="${pathOf(sampleFunction(map, view, 'x'))}" fill="none" stroke="${safe}" stroke-width="${width}"/>` +
				`<path d="${pathOf([web.flatMap(([x, y]) => [toPixelX(view, x), toPixelY(view, y)])])}" fill="none" stroke="${safe}" stroke-width="1.3" stroke-linejoin="round" opacity="0.85"/>`,
			mark: pointMark(shape, toPixelX(view, from), toPixelY(view, 0), 3.5, safe),
		};
	}
	const valueList = iterate(step, start, count);
	const pixelList = valueList.flatMap((value, n) => [toPixelX(view, n), toPixelY(view, value)]);
	note(`${name}_${valueList.length - 1} = ${numberText(valueList.at(-1)!)}`);
	let mark = '';
	if (valueList.length <= 400) for (let index = 0; index < pixelList.length; index += 2) mark += pointMark(shape, pixelList[index]!, pixelList[index + 1]!, 3, safe);
	return { region: '', curve: `<path d="${pathOf([pixelList])}" fill="none" stroke="${safe}" stroke-width="1.3" stroke-opacity="0.5" stroke-linejoin="round"/>`, mark };
}

/**
 * Paths through a field from each start: forward in time solid with arrows the way time runs, backward
 * fainter; each ends where it settles, closes a loop, or leaves the view (well past it).
 */
function flowSvg(field: (x: number, y: number) => Point2, startList: readonly Point2[], view: Viewport, color: string, arrow: boolean, width: number): string {
	const spanX = view.xMax - view.xMin;
	const spanY = view.yMax - view.yMin;
	const bound = { xMin: view.xMin - spanX, xMax: view.xMax + spanX, yMin: view.yMin - spanY, yMax: view.yMax + spanY };
	const scale: Point2 = [view.width / spanX, -view.height / spanY];
	const safe = escapeHtml(color);
	let svg = '';
	// a path that winds onto a cycle goes round it again and again: an arrow where one already points the same way is left out
	const placedList: { x: number; y: number; angle: number }[] = [];
	for (const start of startList) {
		const { forward, backward } = trace(field, start, bound, scale);
		const pixel = (list: readonly Point2[]): Point2[] => list.map(([x, y]): Point2 => [toPixelX(view, x), toPixelY(view, y)]);
		const ahead = pixel(forward);
		svg += `<path d="${pathOf([pixel(backward).flat()])}" fill="none" stroke="${safe}" stroke-width="${width}" stroke-opacity="0.4" stroke-linejoin="round"/>`;
		svg += `<path d="${pathOf([ahead.flat()])}" fill="none" stroke="${safe}" stroke-width="${width}" stroke-linejoin="round"/>`;
		if (arrow) {
			for (const { x, y, angle } of arrowAlong(ahead, 80)) {
				if (x < -10 || y < -10 || x > view.width + 10 || y > view.height + 10) continue;
				if (placedList.some((other) => Math.hypot(other.x - x, other.y - y) < 36 && Math.abs(Math.atan2(Math.sin(other.angle - angle), Math.cos(other.angle - angle))) < 0.8)) continue;
				placedList.push({ x, y, angle });
				const tip = (radius: number, turn: number): string => `${(x + Math.cos(angle + turn) * radius).toFixed(1)} ${(y + Math.sin(angle + turn) * radius).toFixed(1)}`;
				svg += `<path d="M${tip(5, 0)}L${tip(5, 2.5)}L${tip(5, -2.5)}Z" fill="${safe}"/>`;
			}
		}
	}
	return svg;
}

/** `w = f(z)` painted over the view: each spot's color is f there (domain coloring), a picture made on a canvas. */
function complexSvg(item: PlotItem, evaluated: Evaluated, view: Viewport): string {
	const work = compileComplex(item.right!, (name) => {
		const value = evaluated.scope.variable[name];
		return value === undefined ? undefined : toNumber(value);
	});
	// a sample every 2 px: smooth enough, quick enough to follow a slider
	const columnCount = Math.max(1, Math.round(view.width / 2));
	const rowCount = Math.max(1, Math.round(view.height / 2));
	const canvas = document.createElement('canvas');
	canvas.width = columnCount;
	canvas.height = rowCount;
	const paint = canvas.getContext('2d');
	if (!paint) return '';
	const image = paint.createImageData(columnCount, rowCount);
	for (let row = 0; row < rowCount; row++) {
		const y = fromPixelY(view, ((row + 0.5) / rowCount) * view.height);
		for (let column = 0; column < columnCount; column++) {
			const x = fromPixelX(view, ((column + 0.5) / columnCount) * view.width);
			const [r, g, b] = domainColor(work([x, y]));
			const at = (row * columnCount + column) * 4;
			image.data[at] = r;
			image.data[at + 1] = g;
			image.data[at + 2] = b;
			image.data[at + 3] = 255;
		}
	}
	paint.putImageData(image, 0, 0);
	return `<image href="${canvas.toDataURL()}" x="0" y="0" width="${view.width}" height="${view.height}" preserveAspectRatio="none" style="image-rendering: auto"/>`;
}

/** A field as a function of (x, y): a named one (`F`) from your functions, or a line's own parts (P, Q). */
function fieldFunction(item: PlotItem, evaluated: Evaluated): (x: number, y: number) => Point2 {
	const [pNode, qNode] = item.partList ?? [];
	const runP = evaluated.compiled(pNode!);
	const runQ = evaluated.compiled(qNode!);
	const { scope, variable } = localScope(evaluated.scope);
	return (x, y) => {
		variable.x = x;
		variable.y = y;
		return [toNumber(runP(scope)), toNumber(runQ(scope))];
	};
}

const isPieItem = (item: PlotItem): boolean => item.kind === 'Data' && ['Pie', 'Donut'].includes(textOf(item.style.get('Kind')) ?? '');

/** A chart's line: a table's rows as bars or a pie, or by date or by name along x (not numbers a graph can share). */
function isChartItem(item: PlotItem, evaluated: Evaluated): boolean {
	if (item.kind !== 'Data' || item.partList?.length !== 2) return false;
	if (['Bar', 'Pie', 'Donut'].includes(textOf(item.style.get('Kind')) ?? '')) return true;
	return ['Date', 'DateTime', 'Text', 'Tag', 'Link'].includes(evaluated.columnType(item.partList[0]!) ?? '');
}

/** A line's formula drawn as a Math block draws it (full-size fractions, limits as in a block), in its row. */
const displayProperty: PropertyMap = new Map([['Display', true]]);

function nameUses(node: import('@octaether/core-expression').ExpressionNode, name: string): boolean {
	switch (node.kind) {
		case 'Name':
			return node.name === name;
		case 'Call':
			return node.argumentList.some((item) => nameUses(item, name));
		case 'Unary':
			return nameUses(node.operand, name);
		case 'Binary':
			return nameUses(node.left, name) || nameUses(node.right, name);
		case 'List':
		case 'Tuple':
			return node.itemList.some((item) => nameUses(item, name));
		case 'Piecewise':
			return node.caseList.some((item) => (item.condition ? nameUses(item.condition, name) : false) || nameUses(item.value, name));
		case 'Series':
			return nameUses(node.from, name) || nameUses(node.to, name) || (node.index !== name && nameUses(node.body, name));
		default:
			return false;
	}
}

const dateLabelIso = (day: number): string => {
	const date = new Date(Math.round(day) * 86_400_000);
	return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
};

// ---------------------------------------------------------------- the block

const keepMark = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
const resetMark = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 3-6.3"/><path d="M4 4v4h4"/></svg>';
/** The view's menu: a box with a corner mark. */
const viewMark = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="9" rx="1"/><path d="M10 12.5v-3h3.5"/></svg>';
const plusMark = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
const minusMark = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3.5 8h9"/></svg>';
const playMark = '<svg viewBox="0 0 16 16" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M4.5 3v10l8.5-5z"/></svg>';
/** A point's mark: a dot, a square, a cross, or a ring (`Shape`, else the theme's Plot.PointShape). */
export type PointShape = 'Round' | 'Square' | 'Cross' | 'Open';

export function pointMark(shape: PointShape, x: number, y: number, radius: number, color: string, opacity = 1): string {
	const at = (value: number): string => value.toFixed(1);
	const fade = opacity < 1 ? ` fill-opacity="${opacity}"` : '';
	if (shape === 'Square') return `<rect x="${at(x - radius * 0.9)}" y="${at(y - radius * 0.9)}" width="${at(radius * 1.8)}" height="${at(radius * 1.8)}" fill="${color}"${fade}/>`;
	if (shape === 'Cross')
		return `<path d="M${at(x - radius)} ${at(y - radius)}L${at(x + radius)} ${at(y + radius)}M${at(x + radius)} ${at(y - radius)}L${at(x - radius)} ${at(y + radius)}" stroke="${color}" stroke-width="${at(Math.max(1.6, radius / 2.2))}" stroke-linecap="round" fill="none"/>`;
	if (shape === 'Open') return `<circle cx="${at(x)}" cy="${at(y)}" r="${at(radius * 0.85)}" fill="var(--oi-plot-background, var(--oi-color-background))" stroke="${color}" stroke-width="${at(Math.max(1.5, radius / 2.5))}"/>`;
	return `<circle cx="${at(x)}" cy="${at(y)}" r="${at(radius)}" fill="${color}"${fade}/>`;
}

/** The usual shapes a box snaps to as its edge is dragged past them (within 4%). */
const ratioList = [
	{ value: 1, text: '1:1' },
	{ value: 4 / 3, text: '4:3' },
	{ value: 3 / 2, text: '3:2' },
	{ value: 16 / 9, text: '16:9' },
	{ value: 2, text: '2:1' },
	{ value: 3 / 4, text: '3:4' },
];

function snapRatio(ratio: number): { value: number; text: string } | undefined {
	return ratioList.find((item) => Math.abs(ratio / item.value - 1) < 0.04);
}

/** The plot clicked last: the Plot.* commands act on it (from a key, or the command palette). */
export let focusedPlot: PlotView | undefined;

/** The box that scrolls a note, by the note. */
const scrollerMap = new WeakMap<Element, HTMLElement | null>();

const moreMark = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="3.5" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.5" cy="8" r="1.3"/></svg>';
const pauseMark = '<svg viewBox="0 0 16 16" width="11" height="11" fill="currentColor" aria-hidden="true"><rect x="4" y="3" width="3" height="10" rx="1"/><rect x="9" y="3" width="3" height="10" rx="1"/></svg>';

/** Lazy 3D: its code loads when a plot is first in space. */
let stage3dLoad: Promise<{ createStage3D(host: StageHost): Stage }> | undefined;
/** What a drawn piece of a row may be written as in its line (a minus drawn −, a product drawn ·, π written pi). */
const writtenAs: Readonly<Record<string, readonly string[]>> = { '−': ['-'], '·': ['*', '\\cdot'], '×': ['*', '\\times'], '÷': ['/'], 'π': ['\\pi', 'pi', 'π'], '≤': ['<=', '\\le'], '≥': ['>=', '\\ge'], '≠': ['!=', '\\ne'], '√': ['sqrt', '\\sqrt'] };

/**
 * Where in its line a click on a drawn row lands: the row's pieces (drawn from the line, not mapped to it) are
 * found in the line in order, the clicked one gives the place (its end when clicked on its right half). In a row
 * drawn as plain text, the character clicked. Undefined: the line's end.
 */
function caretInRow(row: HTMLElement, line: string, x: number, y: number): number | undefined {
	const expression = row.querySelector<HTMLElement>('.oi-plot-expression');
	if (!expression) return undefined;
	const leafList = [...expression.querySelectorAll<HTMLElement>('mi, mn, mo, mtext')];
	if (leafList.length === 0) {
		// plain text: the character under the pointer
		const position = (document as Document & { caretRangeFromPoint?(x: number, y: number): Range | null }).caretRangeFromPoint?.(x, y);
		return position && expression.contains(position.startContainer) && expression.textContent === line ? position.startOffset : undefined;
	}
	const hit = leafList.find((leaf) => {
		const rect = leaf.getBoundingClientRect();
		return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
	});
	if (!hit) return undefined;
	let from = 0;
	for (const leaf of leafList) {
		const text = (leaf.textContent ?? '').trim();
		if (text === '') continue;
		let at = -1;
		let length = 0;
		for (const form of [text, ...(writtenAs[text] ?? [])]) {
			const found = line.indexOf(form, from);
			if (found >= 0 && (at < 0 || found < at)) {
				at = found;
				length = form.length;
			}
		}
		if (at < 0) {
			if (leaf === hit) return from;
			continue;
		}
		from = at + length;
		if (leaf === hit) {
			const rect = leaf.getBoundingClientRect();
			return x > rect.left + rect.width / 2 ? at + length : at;
		}
	}
	return undefined;
}

export class PlotView {
	readonly root: HTMLElement;
	private readonly stageHost: HTMLElement;
	private readonly toolElement: HTMLElement;
	private readonly listElement: HTMLElement;
	private stage: Stage | undefined;
	private space: boolean | undefined;
	private program!: PlotProgram;
	private evaluated!: Evaluated;
	/** Slider values while you drag (written to the text when you let go). */
	private readonly override = new Map<string, number>();
	/** What the slider rows were drawn for. */
	private sliderShape = '';
	private readonly snapshotMap = new Map<string, TableSnapshot | undefined>();
	private readonly watchMap = new Map<string, () => void>();
	/** The sliders playing, each with its way and where it is (unrounded); one frame loop moves them all. */
	private readonly playMap = new Map<string, { direction: number; position: number }>();
	private playFrame = 0;
	private isFocused = false;
	/** The stage's view as of the last Undo step (a drag, a zoom), to step back to. */
	private settledView: unknown;
	private readonly onOutside = (event: PointerEvent): void => {
		if (this.isFocused && !this.root.contains(event.target as Node)) {
			this.isFocused = false;
			this.root.classList.remove('oi-plot-focused');
		}
	};
	/** Keys for the plot you clicked (Plot.* in Setting → Hotkey): arrows move, + and − zoom, 0 resets, E equal units. */
	private readonly onKey = (event: KeyboardEvent): void => {
		if (!this.isFocused || !this.root.isConnected || event.defaultPrevented) return;
		const active = document.activeElement;
		if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement || (active instanceof HTMLElement && active.isContentEditable)) return;
		const command = this.context.extension<HotkeyLookup>(hotkeyExtension)?.commandFor(event, 'Plot');
		if (!command || !this.runCommand(command)) return;
		event.preventDefault();
		event.stopPropagation();
	};

	/**
	 * The bottom edge, dragged: the box takes that shape (`Aspect`, snapped to 1:1, 4:3, 3:2, 16:9, 2:1 as it
	 * passes them), and nothing is stretched: a range written in the block grows with the box, its units kept.
	 * One step of Ctrl+Z. In 3D, the box's height (`Height`).
	 */
	private bindResize(): void {
		const handle = document.createElement('div');
		handle.className = 'oi-plot-resize';
		handle.setAttribute('aria-hidden', 'true');
		this.stageHost.append(handle);
		handle.addEventListener('pointerdown', (event) => {
			if (this.context.readOnly() || !this.interactive() || event.button !== 0) return;
			event.preventDefault();
			event.stopPropagation();
			const width = this.stageHost.clientWidth;
			const startHeight = this.stageHost.clientHeight;
			const startY = event.clientY;
			const space = this.dimension() === 3 || this.program.space;
			let height = startHeight;
			handle.setPointerCapture(event.pointerId);
			const move = (moveEvent: PointerEvent): void => {
				height = Math.max(120, Math.min(width * 2, startHeight + moveEvent.clientY - startY));
				const snapped = space ? undefined : snapRatio(width / height);
				if (snapped) height = width / snapped.value;
				this.stageHost.style.aspectRatio = '';
				this.stageHost.style.height = `${Math.round(height)}px`;
			};
			const up = (): void => {
				handle.removeEventListener('pointermove', move);
				if (Math.abs(height - startHeight) < 2) return;
				if (space) {
					this.context.setProperty('Height', `${Math.round(height)}px`);
					return;
				}
				const snapped = snapRatio(width / height);
				const y = this.block.property.get('Y');
				const factor = height / startHeight;
				this.context.note.transact(() => {
					this.context.setProperty('Aspect', snapped ? snapped.text : `${Number((width / height).toFixed(2))}:1`);
					// a range written in the block keeps its units: it grows (or shrinks) with the box, around its middle
					if (Array.isArray(y) && typeof y[0] === 'number' && typeof y[1] === 'number') {
						const middle = (y[0] + y[1]) / 2;
						const half = ((y[1] - y[0]) / 2) * factor;
						this.context.setProperty('Y', [keepNumber(middle - half, half * 2), keepNumber(middle + half, half * 2)]);
					}
				});
			};
			handle.addEventListener('pointermove', move);
			handle.addEventListener('pointerup', up, { once: true });
			handle.addEventListener('pointercancel', up, { once: true });
		});
	}

	/** The view's menu (the box button on the plot): its shape, equal units, grid and axes, ranges typed in, back to its own. */
	private viewMenu(rect: DOMRect): void {
		const menu = this.context.extension<PopupMenu>(menuExtension);
		if (!menu || this.context.readOnly()) return;
		// it stays open while you set one thing after another: each switch redraws its checks
		menu.open({ x: rect.left, y: rect.bottom + 2, itemList: this.viewMenuList(menu), refresh: () => this.viewMenuList(menu) });
	}

	private viewMenuList(menu: PopupMenu): MenuEntry[] {
		const property = (name: string): PropertyValue | undefined => this.block.property.get(name);
		const space = this.dimension() === 3 || this.program.space;
		const aspect = property('Aspect');
		const shapeList = space ? ['1:1:1', '1:1:0.5', '2:2:1', '1:1:2'] : ['1:1', '4:3', '3:2', '16:9', '2:1'];
		const range = (value: PropertyValue | undefined): string => (Array.isArray(value) ? `[${value.join(', ')}]` : '');
		return [
			{
				title: t('Shape'),
				childList: [
					{ title: t('As tall as Height says'), checked: aspectRatioOf(aspect) === undefined, stay: true, run: () => this.context.setProperty('Aspect', aspect === 'Equal' || aspect === 'Free' ? aspect : undefined) },
					...shapeList.map((text) => ({ title: text, checked: aspect === text, stay: true, run: () => this.context.setProperty('Aspect', text) })),
				],
			},
			...(space
				? []
				: [
						{
							title: t('Equal units on both axes'),
							checked: aspect === 'Equal' || (aspect !== 'Free' && !this.program.itemList.some((item) => item.kind === 'Data')),
							hint: this.context.extension<HotkeyLookup>(hotkeyExtension)?.keyText('Plot.EqualScale') ?? '',
							stay: true,
							run: () => this.runCommand('Plot.EqualScale'),
						},
					]),
			{ title: t('Grid'), checked: property('Grid') !== false, stay: true, run: () => this.context.setProperty('Grid', property('Grid') === false ? undefined : false) },
			{ title: t('Axes'), checked: property('Axis') !== false, stay: true, run: () => this.context.setProperty('Axis', property('Axis') === false ? undefined : false) },
			{
				title: t('Ranges'),
				hint: [range(property('X')), range(property('Y')), space ? range(property('Z')) : ''].filter(Boolean).join(' ') || t('Auto'),
				separatorBefore: true,
				run: () =>
					void menu.prompt(t('Ranges, as X: [-2, 2], Y: [-1, 1] (empty: as the plot sees fit)'), ['X', 'Y', ...(space ? ['Z'] : [])].map((name) => `${name}: ${range(property(name)) || '[]'}`).join(', '), t('Set')).then((text) => {
						if (text === undefined) return;
						this.context.note.transact(() => {
							for (const name of ['X', 'Y', ...(space ? ['Z'] : [])]) {
								const match = new RegExp(`${name}\\s*:\\s*\\[\\s*(-?[\\d.e+-]+)\\s*,\\s*(-?[\\d.e+-]+)\\s*\\]`).exec(text);
								const low = match ? Number(match[1]) : Number.NaN;
								const high = match ? Number(match[2]) : Number.NaN;
								this.context.setProperty(name, Number.isFinite(low) && Number.isFinite(high) && high > low ? [low, high] : undefined);
							}
						});
					}),
			},
			{ title: t('Back to its own view'), hint: this.context.extension<HotkeyLookup>(hotkeyExtension)?.keyText('Plot.ResetView') ?? '', run: () => this.runCommand('Plot.ResetView') },
		];
	}

	/** A Plot.* command on this plot; false when it does nothing here. */
	runCommand(command: string): boolean {
		const stage = this.stage;
		if (!stage || stage.zoomable?.() === false) return false;
		const pan: Readonly<Record<string, [number, number]>> = { 'Plot.PanLeft': [-0.1, 0], 'Plot.PanRight': [0.1, 0], 'Plot.PanUp': [0, 0.1], 'Plot.PanDown': [0, -0.1] };
		if (pan[command]) {
			if (!stage.shift) return false;
			stage.shift(...pan[command]!);
		} else if (command === 'Plot.ZoomIn') stage.zoom(0.7);
		else if (command === 'Plot.ZoomOut') stage.zoom(1 / 0.7);
		else if (command === 'Plot.ResetView') {
			stage.resetView();
			this.viewSettled();
		} else if (command === 'Plot.EqualScale') {
			if (this.context.readOnly()) return false;
			this.context.setProperty('Aspect', this.block.property.get('Aspect') === 'Equal' ? 'Free' : 'Equal');
		} else return false;
		return true;
	}

	constructor(
		readonly frame: HTMLElement,
		private block: ResolvedBlock,
		private context: RenderContext,
	) {
		this.root = document.createElement('div');
		this.root.className = 'oi-plot';
		this.stageHost = document.createElement('div');
		this.stageHost.className = 'oi-plot-frame';
		this.toolElement = document.createElement('div');
		this.toolElement.className = 'oi-plot-tool';
		this.listElement = document.createElement('div');
		this.listElement.className = 'oi-plot-list';
		// a finger held on a row, or Alt + drag on one, moves that line, not the block (see bindDrag)
		this.listElement.dataset.oiOwnDrag = '';
		this.listElement.dataset.oiOwnAlt = '';
		this.stageHost.append(this.toolElement);
		this.root.append(this.stageHost, this.listElement);
		frame.append(this.root);
		document.addEventListener('pointerdown', this.onOutside, true);
		document.addEventListener('keydown', this.onKey);
		document.addEventListener('oi-draw-all', this.drawAll);
		window.addEventListener('beforeprint', this.drawAll);
		this.watchNear();
		this.bindResize();
		this.bindTool();
		this.bindSlider();
		this.bindList();
		this.bindDrag();
		this.render();
	}

	update(block: ResolvedBlock, context: RenderContext): void {
		this.block = block;
		this.context = context;
		// a number the text now holds wins over the one being dragged
		this.override.clear();
		this.render();
	}

	destroy(): void {
		this.lineField?.destroy();
		this.lineField = undefined;
		document.removeEventListener('pointerdown', this.onOutside, true);
		document.removeEventListener('keydown', this.onKey);
		document.removeEventListener('oi-draw-all', this.drawAll);
		window.removeEventListener('beforeprint', this.drawAll);
		this.nearWatch?.disconnect();
		this.destroyed = true;
		// gone while a line was dragged: the note outlines blocks again
		if (this.lineDrag) document.body.classList.remove('oi-inner-dragging');
		if (focusedPlot === this) focusedPlot = undefined;
		this.stopPlay();
		for (const cleanup of this.watchMap.values()) cleanup();
		this.stage?.destroy();
		this.root.remove();
	}

	anchor(name: string, toward?: Point): Point | undefined {
		return this.stage?.anchor?.(name, toward);
	}

	/** The theme changed: drawn again once its colors and corners are in place. */
	themeChanged(): void {
		if (this.holdDraw()) return;
		requestAnimationFrame(() => this.stage?.repaint());
	}

	/**
	 * A move of the view (a drag, a zoom, a turn, Reset) as one step of the note's Undo: Ctrl+Z puts
	 * the view back where it was, Ctrl+Shift+Z moves it again.
	 */
	private viewSettled(): void {
		const stage = this.stage;
		if (!stage) return;
		const before = this.settledView;
		const after = stage.viewState();
		if (JSON.stringify(before) === JSON.stringify(after)) return;
		this.settledView = after;
		const put = (state: unknown): void => {
			if (this.stage !== stage) return;
			stage.setViewState(state);
			this.settledView = state;
		};
		this.context.note.record({ label: t('Move the plot'), undo: () => put(before), redo: () => put(after) });
	}

	/** The tables the plot reads by title (`Data: Gym log`, or a list of them). */
	private dataList(): string[] {
		const value = this.block.property.get('Data');
		return (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).map(String).filter((item) => item.trim() !== '');
	}

	private interactive(): boolean {
		const own = this.block.property.get('Interactive');
		return own === undefined ? this.context.setting('Plot.Interactive') !== false : own !== false;
	}

	private stageHostApi(): StageHost {
		return {
			viewChanged: () => this.renderTool(),
			viewSettled: () => this.viewSettled(),
			movable: (item) => this.movable(item),
			pointShape: (item) => this.pointShape(item),
			dragPoint: (item, x, y, done) => this.dragPoint(item, x, y, done),
			interactive: () => this.interactive(),
			focused: () => this.isFocused,
			focus: () => {
				this.isFocused = true;
				focusedPlot = this;
				this.root.classList.add('oi-plot-focused');
			},
			pickCategoryColor: (item, name, x, y) => this.pickCategoryColor(item, name, x, y),
			tagColor: (name) => this.context.extension<TagAccess>(tagExtension)?.colorOf(name),
			holdDraw: () => this.holdDraw(),
		};
	}

	/**
	 * A note's plots draw as they come near the screen: a long note opens (and takes a theme, a width)
	 * without drawing the dozens below. Only in the app's own notes (`data-oi-lazy`); a picture of a
	 * note, made off screen, draws them all, and so do printing and `oi-draw-all` (a picture of this one).
	 */
	private near: boolean | undefined = typeof IntersectionObserver === 'undefined' ? true : undefined;
	private drawPending = false;
	private nearWatch: IntersectionObserver | undefined;
	private destroyed = false;

	/** Watches how near the screen the plot is, within the box that scrolls the note (it would cut a margin off). */
	private watchNear(): void {
		if (typeof IntersectionObserver === 'undefined' || this.nearWatch || this.destroyed) return;
		if (!this.root.isConnected) {
			requestAnimationFrame(() => this.watchNear());
			return;
		}
		// a plot outside the app's own notes (a picture made off screen, a preview) draws at once
		if (!this.root.closest('[data-oi-lazy]')) {
			this.near = true;
			this.drawWaiting();
			return;
		}
		const note = this.root.closest('.oi-note') ?? this.root;
		let scroller = scrollerMap.get(note);
		if (scroller === undefined) {
			// once for a note (each look at the styles would work them out again, plot after plot)
			scroller = note.parentElement;
			while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
			scrollerMap.set(note, scroller);
		}
		this.nearWatch = new IntersectionObserver(
			(entryList) => {
				const entry = entryList[entryList.length - 1]!;
				// a note taken off the page (closed, put aside) is not near anything
				this.near = this.root.isConnected && (entry.isIntersecting || !this.root.closest('[data-oi-lazy]'));
				if (this.near) this.drawWaiting();
			},
			{ root: scroller, rootMargin: '800px 0px' },
		);
		this.nearWatch.observe(this.root);
	}
	private readonly drawAll = (): void => {
		this.near = true;
		this.drawWaiting();
	};

	private holdDraw(): boolean {
		if (this.near) return false;
		this.drawPending = true;
		return true;
	}

	private drawWaiting(): void {
		if (!this.drawPending) return;
		this.drawPending = false;
		this.drawStage();
		// what the drawing found to say under its lines (a curve with no points in view)
		if (this.stage?.noteMap.size) this.renderList();
	}

	/** A data line drawn as bars: said so (Kind: Bar), or a chart of categories with no kind given. */
	private barLine(item: PlotItem): boolean {
		const kind = textOf(item.style.get('Kind'));
		if (kind === 'Bar') return true;
		if (kind !== undefined) return false;
		try {
			return seriesOf(item, this.evaluated).categoryList !== undefined;
		} catch {
			return false;
		}
	}

	/** A surface in a 3D plot (z = f(x, y), or an equation in x, y, and z): colored by height unless it has one color. */
	private surfaceLine(item: PlotItem): boolean {
		return this.drawn.space && item.space && ((item.kind === 'Explicit' && item.name === 'z') || (item.kind === 'Implicit' && item.relation === '='));
	}

	/** A line drawn along a gradient unless it says otherwise: a field's arrows (by strength), a surface (by height). */
	private gradientByDefault(item: PlotItem): boolean {
		return item.kind === 'Field' || this.surfaceLine(item);
	}

	/** A line that can be drawn along a gradient: those, and bars (by value). */
	private gradientCapable(item: PlotItem): boolean {
		return this.gradientByDefault(item) || (item.kind === 'Data' && this.barLine(item));
	}

	/** Drawn along a gradient now: its own, or (a field, a surface) the theme's while it has no one color. */
	private gradientLine(item: PlotItem): boolean {
		if (gradientOf(item)) return true;
		return this.gradientByDefault(item) && !item.style.has('Color') && !gradientOff(item);
	}

	/** What its gradient colors by, in words. */
	private gradientTitle(item: PlotItem): string {
		return item.kind === 'Field' ? t('Color by strength') : this.surfaceLine(item) ? t('Color by height') : t('Color by value');
	}

	/** Several of a line's style keys at once, as one undo step. */
	private setLineStyleList(lineIndex: number, list: readonly (readonly [string, PropertyValue | undefined])[]): void {
		let next = this.block.body;
		for (const [key, value] of list) next = setLineStyle(next, lineIndex, key, value);
		if (next !== this.block.body) this.context.setBody(next);
	}

	/** One slice's or bar's color, written in the line's `CategoryColor` (No color: back to the plot's own). */
	private pickCategoryColor(item: PlotItem, name: string, x: number, y: number): void {
		const picker = this.context.extension<ColorPicker>(colorPickerExtension);
		if (!picker || !name) return;
		picker.open({
			x,
			y,
			current: categoryColorOf(item, name),
			title: name,
			onPick: (color) => {
				const next = setLineStyle(this.block.body, item.line, 'CategoryColor', withCategoryColor(item, name, color));
				if (next !== this.block.body) this.context.setBody(next);
			},
		});
	}

	private dimension(): number | undefined {
		const value = this.block.property.get('Dimension');
		return value === 3 || value === '3' || value === '3D' ? 3 : value === 2 || value === '2' || value === '2D' ? 2 : undefined;
	}

	/** A line's points' shape: its own `Shape`, else the theme's Plot.PointShape, else round. */
	pointShape(item: PlotItem | undefined): PointShape {
		const own = textOf(item?.style.get('Shape'));
		if (own === 'Round' || own === 'Square' || own === 'Cross' || own === 'Open') return own;
		const themed = this.context.theme.token['Plot.PointShape'];
		return themed === 'Square' ? 'Square' : 'Round';
	}

	/** `Polar: False`: r and θ are names like any other (a growth rate r, an angle you set). */
	private polar(): boolean {
		return this.block.property.get('Polar') !== false;
	}

	private heightCss(): string {
		const value = this.block.property.get('Height');
		if (typeof value === 'number' && value > 0) return `${value}px`;
		if (typeof value === 'string' && /^\d+(\.\d+)?(px|em|rem|vh)$/.test(value.trim())) return value.trim();
		const setting = this.context.setting('Plot.Height');
		return typeof setting === 'string' && /^\d+(\.\d+)?(px|em)$/.test(setting) ? setting : '20em';
	}

	/** The lines this plot draws (a graph's or a chart's), and why each other one isn't drawn here. */
	private drawn!: PlotProgram;
	private readonly misfitMap = new Map<PlotItem, { reason: string; action: 'Space' | 'Split' }>();
	/** A graph or a chart; undefined while it draws nothing yet (anything can be added). */
	private plotKind: 'Graph' | 'Chart' | undefined;

	/**
	 * One kind per plot: a graph (math, 2D or 3D) or a chart (a table's rows by date or by name, bars,
	 * a pie). `Kind: Chart` or `Kind: Graph` says which; otherwise the first line drawn does. A line of
	 * the other kind stays in the list, saying so, with a click to put it in a plot of its own.
	 */
	private sortOut(): void {
		this.misfitMap.clear();
		const program = this.program;
		const own = textOf(this.block.property.get('Kind'));
		const drawnList = program.itemList.filter(drawable);
		const chart = (item: PlotItem): boolean => isChartItem(item, this.evaluated);
		const first = drawnList[0];
		const isChart = own === 'Chart' || (own !== 'Graph' && first !== undefined && chart(first));
		if (isChart) {
			const firstChart = drawnList.find(chart);
			const pieAlone = firstChart !== undefined && isPieItem(firstChart);
			for (const item of drawnList) {
				if (!chart(item)) this.misfitMap.set(item, { reason: t('A graph line: a chart draws only a table’s rows'), action: 'Split' });
				else if (pieAlone ? item !== firstChart : isPieItem(item)) this.misfitMap.set(item, { reason: t('A pie is drawn in a plot of its own'), action: 'Split' });
			}
		} else {
			for (const item of drawnList) {
				if (chart(item)) this.misfitMap.set(item, { reason: t('A chart of a table: drawn in a plot of its own'), action: 'Split' });
				else if (!program.space && item.space) this.misfitMap.set(item, { reason: t('Drawn in 3D only'), action: 'Space' });
			}
		}
		this.drawn = { ...program, itemList: program.itemList.filter((item) => !this.misfitMap.has(item)), space: !isChart && program.space };
		this.plotKind = own === 'Chart' || own === 'Graph' || first ? (isChart ? 'Chart' : 'Graph') : undefined;
	}

	/** Takes a line out into a new Plot just below (with the same tables), where it is drawn. */
	private moveToNewPlot(lineIndex: number): void {
		const lineList = this.block.body.split('\n');
		const line = lineList[lineIndex];
		if (line === undefined) return;
		const property = new Map<string, PropertyValue>();
		const data = this.block.property.get('Data');
		if (data !== undefined) property.set('Data', data);
		const source = `Plot${property.size ? ` ${formatInline(property)}` : ''}:\n\t${line.trim()}`;
		const note = this.context.note;
		const place = note.placeOf(this.block.key);
		note.transact(() => {
			this.context.setBody(removeLine(this.block.body, lineIndex));
			let after = this.block.key;
			for (const node of note.parseFragment(source)) after = note.insert(place.parentKey, after, node);
		});
	}

	private render(): void {
		this.program = programOf(this.body(), this.dimension(), this.polar());
		this.loadTable();
		this.evaluated = evaluateProgram(this.program, this.override, this.snapshotMap, this.dataList());
		this.sortOut();
		const interactive = this.interactive();
		this.root.classList.toggle('oi-plot-fixed', !interactive);
		// a box of a shape (`Aspect: 4:3`, 2D): as wide as the page, as tall as that makes it; else its Height
		const ratio = this.dimension() !== 3 && !this.program.space ? aspectRatioOf(this.block.property.get('Aspect')) : undefined;
		if (ratio?.length === 2) {
			this.stageHost.style.height = '';
			this.stageHost.style.aspectRatio = `${ratio[0]} / ${ratio[1]}`;
		} else {
			this.stageHost.style.aspectRatio = '';
			this.stageHost.style.height = this.heightCss();
		}
		// the plot's own corners for its dots and bars (`DotRadius: 0`, `BarRadius: Card`), over the theme's
		for (const [name, variable] of [
			['DotRadius', '--oi-plot-dot-radius'],
			['BarRadius', '--oi-plot-bar-radius'],
		] as const) {
			const css = radiusCss(this.block.property.get(name));
			if (css) this.root.style.setProperty(variable, css);
			else this.root.style.removeProperty(variable);
		}
		if (interactive) this.stageHost.dataset.oiInteractive = '';
		else delete this.stageHost.dataset.oiInteractive;
		if (this.space !== this.drawn.space || !this.stage) {
			this.stage?.destroy();
			this.stage?.element.remove();
			this.stage = undefined;
			this.settledView = undefined;
			this.space = this.drawn.space;
			if (this.drawn.space) {
				const host = this.stageHostApi();
				stage3dLoad ??= import('./view3d');
				const space = this.space;
				void stage3dLoad.then((module) => {
					if (this.space !== space || this.stage) return;
					this.stage = module.createStage3D(host);
					this.stageHost.prepend(this.stage.element);
					this.drawStage();
					this.renderList();
				});
			} else {
				this.stage = new Stage2D(this.stageHostApi());
				this.stageHost.prepend(this.stage.element);
			}
		}
		this.drawStage();
		this.renderList();
		this.renderTool();
	}

	private colorOf = (item: PlotItem): string => {
		const own = textOf(item.style.get('Color'));
		if (own) return own;
		const drawn = this.program.itemList.filter((entry) => !['Define', 'Value'].includes(entry.kind) && !(entry.kind === 'Function' && entry.parameterList?.join() !== 'x'));
		const index = drawn.indexOf(item);
		return colorList[(index < 0 ? 0 : index) % colorList.length]!;
	};

	private drawStage(): void {
		if (!this.stage || this.holdDraw()) return;
		try {
			this.stage.draw(this.drawn, this.evaluated, this.colorOf, this.block, this.context);
		} catch (error) {
			this.stage.noteMap.clear();
			this.listElement.dataset.problem = error instanceof Error ? error.message : String(error);
		}
	}

	/** Reads the tables the plot names, and draws again when they change. */
	private loadTable(): void {
		const data = this.context.extension<TableData>(tableDataExtension);
		const wanted = new Set(this.dataList());
		for (const [reference, cleanup] of this.watchMap) {
			if (wanted.has(reference)) continue;
			cleanup();
			this.watchMap.delete(reference);
			this.snapshotMap.delete(reference);
		}
		if (!data) return;
		for (const reference of wanted) {
			if (this.watchMap.has(reference)) continue;
			const read = (): void => {
				void data.read(this.context, reference).then((snapshot) => {
					this.snapshotMap.set(reference, snapshot);
					this.evaluated = evaluateProgram(this.program, this.override, this.snapshotMap, this.dataList());
					// a column's type is known now: a line may be a chart's after all
					this.sortOut();
					if (this.stage && this.drawn.space !== this.space) {
						this.render();
						return;
					}
					this.drawStage();
					this.renderList();
					this.renderTool();
				});
			};
			this.watchMap.set(reference, data.watch(this.context, reference, read));
			read();
		}
	}

	// ------------------------------------------------------------ sliders

	private sliderList(): PlotItem[] {
		return this.program.itemList.filter((item) => item.kind === 'Define' && item.slider);
	}

	/** The sliders moved (a drag, a play): their rows just follow; anything else draws the list again. */
	private renderSlider(): void {
		if (this.sliderShapeOf() !== this.sliderShape) {
			this.renderList();
			return;
		}
		for (const item of this.sliderList()) {
			const row = this.sliderRow(item.name!);
			const value = this.evaluated.scope.variable[item.name!];
			if (!row || typeof value !== 'number') continue;
			const shown = row.querySelector<HTMLElement>('.oi-plot-slider-value');
			if (shown && shown.tagName !== 'INPUT') shown.textContent = valueText(value);
			const input = row.querySelector<HTMLInputElement>('input[type="range"]');
			if (input && document.activeElement !== input && Number(input.value) !== value) input.value = String(value);
		}
	}

	private sliderRow(name: string): HTMLElement | null {
		return this.listElement.querySelector<HTMLElement>(`.oi-plot-row-slider[data-name="${cssEscape(name)}"]`);
	}

	/** The slider whose number, or whose range, is being typed. */
	private valueEdit: string | undefined;
	private rangeEdit: string | undefined;
	private rangeSide = 'min';

	/** A typed value: written into the line (the range grows to hold it). */
	private commitValue(name: string, value: number): void {
		this.valueEdit = undefined;
		const item = this.sliderList().find((entry) => entry.name === name);
		if (!item?.valueSpan || !Number.isFinite(value)) {
			this.renderSlider();
			return;
		}
		let body = replaceSpan(this.block.body, [{ ...item.valueSpan, text: numberText(value) }]);
		const slider = item.slider!;
		if (value < slider.min || value > slider.max) body = setSliderRange(body, item.line, Math.min(slider.min, value), Math.max(slider.max, value), Array.isArray(item.style.get('Slider')) && (item.style.get('Slider') as unknown[]).length > 2 ? slider.step : undefined);
		this.override.delete(name);
		if (body !== this.block.body) this.context.setBody(body);
		else this.renderSlider();
	}

	private commitRange(name: string): void {
		const row = this.sliderRow(name);
		const read = (field: string): number => Number(row?.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)?.value ?? Number.NaN);
		this.rangeEdit = undefined;
		const item = this.sliderList().find((entry) => entry.name === name);
		const min = read('min');
		const max = read('max');
		const stepText = row?.querySelector<HTMLInputElement>('input[data-field="step"]')?.value.trim() ?? '';
		if (!item || !Number.isFinite(min) || !Number.isFinite(max) || min === max) {
			this.renderSlider();
			return;
		}
		const next = setSliderRange(this.block.body, item.line, min, max, stepText === '' ? undefined : Number(stepText));
		if (next !== this.block.body) this.context.setBody(next);
		else this.renderSlider();
	}

	private setSlider(name: string, value: number, write: boolean): void {
		this.override.set(name, value);
		this.evaluated = evaluateProgram(this.program, this.override, this.snapshotMap, this.dataList());
		this.drawStage();
		this.renderSlider();
		if (write) this.writeSlider(name, value);
	}

	/** Puts a slider's number into the text, as one undo step (only the number changes). */
	private writeSlider(name: string, value: number): void {
		if (this.context.readOnly()) return;
		const item = this.sliderList().find((entry) => entry.name === name);
		if (!item?.valueSpan) return;
		const next = replaceSpan(this.block.body, [{ ...item.valueSpan, text: numberText(value) }]);
		if (next !== this.block.body) this.context.setBody(next);
	}

	/** The sliders' own handlers, on the list (each slider sits in its line's row). */
	private bindSlider(): void {
		const element = this.listElement;
		element.addEventListener('input', (event) => {
			const input = event.target as HTMLInputElement;
			if (input.type !== 'range') return;
			const name = input.closest<HTMLElement>('[data-name]')?.dataset.name;
			if (name) this.setSlider(name, Number(input.value), false);
		});
		element.addEventListener('change', (event) => {
			const input = event.target as HTMLInputElement;
			if (input.type !== 'range') return;
			const name = input.closest<HTMLElement>('[data-name]')?.dataset.name;
			if (name) this.writeSlider(name, Number(input.value));
		});
		element.addEventListener('click', (event) => {
			const button = (event.target as Element).closest<HTMLElement>('[data-action]');
			const name = button?.closest<HTMLElement>('[data-name]')?.dataset.name;
			if (!button || !name) return;
			switch (button.dataset.action) {
				case 'Play':
					if (this.playMap.has(name)) this.stopPlay(name, true);
					else this.play(name);
					return;
				case 'EditValue':
					this.stopPlay(name, true);
					this.valueEdit = name;
					this.rangeEdit = undefined;
					this.renderSlider();
					return;
				case 'EditRange':
					this.rangeEdit = name;
					this.rangeSide = button.dataset.side ?? 'min';
					this.valueEdit = undefined;
					this.renderSlider();
					return;
				case 'RangeDone':
					this.commitRange(name);
			}
		});
		element.addEventListener('keydown', (event) => {
			const input = event.target as HTMLInputElement;
			const name = input.closest<HTMLElement>('[data-name]')?.dataset.name;
			if (!name || input.type !== 'number') return;
			event.stopPropagation();
			if (event.key === 'Enter') {
				event.preventDefault();
				if (input.dataset.field === 'value') this.commitValue(name, Number(input.value));
				else this.commitRange(name);
			} else if (event.key === 'Escape') {
				event.preventDefault();
				this.valueEdit = undefined;
				this.rangeEdit = undefined;
				this.renderSlider();
			}
		});
		element.addEventListener('focusout', (event) => {
			const input = event.target as HTMLInputElement;
			const row = input.closest<HTMLElement>('[data-name]');
			const name = row?.dataset.name;
			if (!name || input.type !== 'number') return;
			const next = event.relatedTarget as Node | null;
			if (next && row.contains(next)) return;
			setTimeout(() => {
				if (row.contains(document.activeElement)) return;
				if (this.valueEdit === name) this.commitValue(name, Number(input.value));
				else if (this.rangeEdit === name) this.commitRange(name);
			}, 0);
		});
	}

	/** Moves a slider back and forth on its own, about 4 seconds end to end; several can play at once. */
	private play(name: string): void {
		const item = this.sliderList().find((entry) => entry.name === name);
		if (!item?.slider) return;
		// where the slider is, unrounded: a frame moves it less than a step, so rounding each frame would stall it
		let position = toNumber(this.evaluated.scope.variable[name] ?? item.slider.min);
		if (!Number.isFinite(position)) position = item.slider.min;
		this.playMap.set(name, { direction: 1, position });
		if (!this.playFrame) {
			let last = performance.now();
			const tick = (now: number): void => {
				const elapsed = now - last;
				last = now;
				for (const [playName, state] of this.playMap) {
					const slider = this.sliderList().find((entry) => entry.name === playName)?.slider;
					if (!slider) {
						this.playMap.delete(playName);
						continue;
					}
					let next = state.position + (state.direction * ((slider.max - slider.min) * elapsed)) / 4000;
					if (next >= slider.max) {
						next = slider.max;
						state.direction = -1;
					} else if (next <= slider.min) {
						next = slider.min;
						state.direction = 1;
					}
					state.position = next;
					this.override.set(playName, Number((Math.round(next / slider.step) * slider.step).toPrecision(12)));
					const input = this.sliderRow(playName)?.querySelector<HTMLInputElement>('input[type="range"]');
					if (input) input.value = String(next);
				}
				if (this.playMap.size === 0) {
					this.playFrame = 0;
					this.renderSlider();
					return;
				}
				// all of them moved: worked out and drawn once
				this.evaluated = evaluateProgram(this.program, this.override, this.snapshotMap, this.dataList());
				this.drawStage();
				this.renderSlider();
				this.playFrame = requestAnimationFrame(tick);
			};
			this.playFrame = requestAnimationFrame(tick);
		}
		this.renderSlider();
	}

	/** Stops one slider (or all), writing where it stopped into the text when `write`. */
	private stopPlay(name?: string, write = false): void {
		for (const playName of name === undefined ? [...this.playMap.keys()] : [name]) {
			if (!this.playMap.delete(playName)) continue;
			const value = this.override.get(playName);
			if (write && value !== undefined) this.writeSlider(playName, value);
		}
		if (this.playMap.size === 0 && this.playFrame) {
			cancelAnimationFrame(this.playFrame);
			this.playFrame = 0;
		}
		this.renderSlider();
	}

	// ------------------------------------------------------------ the list of lines

	/** A line as the list shows it: its label, a data line by its columns, anything else as typeset math. */
	private rowHtml(item: PlotItem): string {
		const label = textOf(item.style.get('Label')) ?? (item.kind === 'Data' ? item.name : undefined);
		if (item.kind === 'Data') {
			const [x, y, z] = (item.partList ?? []).map((part) => this.evaluated.columnInfo(part)?.name);
			const kind = textOf(item.style.get('Kind'))?.toLowerCase() ?? 'points';
			const how = combineText(item, false);
			const name = label ?? (x && y ? `${y}${z ? `, ${z}` : ''} by ${x}` : item.text);
			return `<span class="oi-plot-name">${escapeHtml(name)}</span><span class="oi-plot-note">${escapeHtml([kind, how].filter(Boolean).join(', '))}</span>`;
		}
		const tex = this.texOf(item);
		const math = tex === undefined ? undefined : this.mathHtml(tex);
		const body = math ?? escapeHtml(item.text);
		return label ? `<span class="oi-plot-name">${escapeHtml(label)}</span> ${body}` : body;
	}

	/** A formula typeset as a row shows it, without source offsets (a click edits the line from its start); kept by its TeX. */
	private mathHtml(tex: string): string | undefined {
		let html = this.mathCache.get(tex);
		if (html === undefined) {
			html = this.context.renderInline('Math', tex, displayProperty, 0)?.replace(/\sdata-oi-[se]="[^"]*"/g, '') ?? '';
			if (this.mathCache.size > 400) this.mathCache.clear();
			this.mathCache.set(tex, html);
		}
		return html || undefined;
	}

	private readonly mathCache = new Map<string, string>();

	/** A line's formula in TeX, as its row shows it; undefined for data, a folder, or one that doesn't read. */
	private texOf(item: PlotItem): string | undefined {
		if (item.kind === 'Data' || item.kind === 'Folder') return undefined;
		try {
			const node: ExpressionNode = item.name && item.left && (item.kind === 'Point' || item.kind === 'Parametric') ? { kind: 'Binary', operator: '=', left: item.left, right: item.node, start: 0, end: 0 } : item.node;
			// a sequence shows as written: x_{n+1} = …
			return item.kind === 'Sequence' ? `${item.name}_{n+1} = ${toTex(item.right!)}` : toTex(node);
		} catch {
			return undefined;
		}
	}

	private renderList(): void {
		const readOnly = this.context.readOnly();
		const input = this.lineBox();
		if (this.editLine !== undefined && !this.focusLine && input && input.contains(document.activeElement) && input.dataset.line === String(this.editLine)) {
			// typing: the row keeps its input; only its mistake (or none) is shown again
			const problem = [...this.program.problemList, ...this.evaluated.problemList].find((entry) => entry.line === this.editLine);
			const live = this.listElement.querySelector<HTMLElement>('.oi-plot-live-problem');
			if (live) {
				live.textContent = problem?.message ?? '';
				// only a real mistake is marked (an empty mark would outline the block as broken)
				live.toggleAttribute('data-oi-problem', problem !== undefined);
			}
			return;
		}
		// Legend: False shows only the sliders, unless the block is being edited
		const full = this.block.property.get('Legend') !== false || this.frame.closest('[data-oi-editing]') !== null || this.editLine !== undefined;
		const problemMap = new Map<number, string>();
		for (const problem of [...this.program.problemList, ...this.evaluated.problemList]) if (!problemMap.has(problem.line)) problemMap.set(problem.line, problem.message);
		const lineList = this.body().split('\n');
		let offset = 0;
		const rowList: string[] = [];
		const itemByLine = new Map(this.program.itemList.map((item) => [item.line, item]));
		const picker = readOnly ? undefined : this.context.extension<ColorPicker>(colorPickerExtension);
		const more = (index: number): string => (readOnly ? '' : `<button type="button" class="oi-plot-more" data-more="${index}" title="${t('Color, line, label, hide, delete')}" aria-label="${t('Options')}">${moreMark}</button>`);
		/** A folder folded away hides its lines in the list (and the folders in it); `Open: False` says so. */
		const folded = (index: number): boolean => {
			for (let folder = this.program.folderMap.get(index); folder !== undefined; folder = this.program.folderMap.get(folder)) {
				if (itemByLine.get(folder)?.style.get('Open') === false) return true;
			}
			return false;
		};
		lineList.forEach((line, index) => {
			const start = offset;
			offset += line.length + 1;
			const editing = this.editLine === index;
			if (!editing && line.trim() === '') return;
			if (!editing && folded(index)) return;
			// a line in a folder sits in from its edge, one step for each folder it is in
			const depth = this.depthOf(index);
			const inset = depth ? ` style="--oi-plot-depth:${depth}"` : '';
			const folderItem = itemByLine.get(index);
			if (!editing && folderItem?.kind === 'Folder') {
				// a folder: ▸/▾ folds it, its dot hides or shows every line in it, a click on its name edits it
				const open = folderItem.style.get('Open') !== false;
				const hiddenFolder = folderItem.style.get('Hidden') === true;
				rowList.push(
					`<div class="oi-plot-row oi-plot-row-folder${hiddenFolder ? ' oi-plot-row-hidden' : ''}" data-line="${index}"${inset} data-oi-s="${start + (line.length - line.trimStart().length)}"${readOnly ? '' : ` title="${t('Click to edit')}" data-oi-alt-part="${t('Entry')}"`}>` +
						`<button type="button" class="oi-plot-fold" data-fold="${index}" aria-expanded="${open}" title="${open ? t('Fold') : t('Unfold')}">${open ? '▾' : '▸'}</button>` +
						(readOnly ? '' : `<button type="button" class="oi-plot-dot oi-plot-dot-folder" data-folder-dot="${index}"${hiddenFolder ? ' data-hidden' : ''} aria-pressed="${!hiddenFolder}" title="${hiddenFolder ? t('Show its lines') : t('Hide its lines')}"></button>`) +
						`<span class="oi-plot-folder-name">${escapeHtml(folderItem.name ?? '')}</span>${more(index)}</div>`,
				);
				return;
			}
			const comment = /^\s*(?:#|\/\/)/.exec(line);
			if (!editing && comment) {
				// a comment: a note to whoever reads the plot (# or //)
				const text = line.trim().replace(/^(?:#|\/\/)\s?/, '');
				if (full && text) rowList.push(`<div class="oi-plot-row oi-plot-row-comment" data-line="${index}"${inset} data-oi-s="${start + (line.length - line.trimStart().length)}"${readOnly ? '' : ` title="${t('Click to edit')}" data-oi-alt-part="${t('Entry')}"`}><span class="oi-plot-dot" data-empty></span><span class="oi-plot-comment">${escapeHtml(text)}</span>${more(index)}</div>`);
				return;
			}
			const item = itemByLine.get(index);
			const problem = problemMap.get(index);
			const hidden = item?.style.get('Hidden') === true;
			// in a hidden folder: drawn faint in the list, as a hidden line is
			const faint = item ? isHidden(this.program, item) : false;
			const drawn = item && !['Define', 'Value'].includes(item.kind) && !(item.kind === 'Function' && item.parameterList?.join() !== 'x');
			const color = drawn ? (this.context.resolveColor(this.colorOf(item)) ?? this.colorOf(item)) : undefined;
			// a field's dot is its gradient: the weakest arrows' color on the left, the strongest on the right; a
			// surface's, its colors by height (the theme's while it has none of its own)
			const field = drawn && this.gradientLine(item);
			const own = field ? gradientStopOf(item, (stop) => this.context.resolveColor(stop) ?? stop) : undefined;
			const gradient = field ? (own ? gradientCssText(own) : 'var(--oi-plot-gradient)') : undefined;
			// a line's own corner for its dot (`DotRadius: 0`), over the plot's and the theme's
			const ownCorner = item ? radiusCss(item.style.get('DotRadius')) : undefined;
			// a line of points: its dot is one of its points (round, square, a cross, a ring), so it says what it draws
			const pointLike = item !== undefined && (item.kind === 'Point' || (item.kind === 'Data' && ['Scatter', undefined].includes(textOf(item.style.get('Kind')))));
			const shape = pointLike ? this.pointShape(item) : undefined;
			const corner = ownCorner ?? (shape === 'Round' || shape === 'Open' ? '50%' : shape ? '1px' : undefined);
			// a complex line's dot is the color wheel its picture is painted with
			const wheel = item?.kind === 'Complex' ? 'conic-gradient(from 90deg, #e23, #ec2, #3c4, #2bd, #34e, #c3d, #e23)' : undefined;
			const dotStyle = `--oi-plot-dot:${wheel ?? gradient ?? color}` + (corner ? `;--oi-plot-dot-radius:${corner}` : '');
			const dot =
				drawn && (picker || (field && this.context.extension<GradientPicker>(gradientPickerExtension)))
					? `<button type="button" class="oi-plot-dot${field ? ' oi-plot-dot-field' : ''}" data-dot="${index}" style="${escapeHtml(dotStyle)}"${hidden ? ' data-hidden' : ''}${shape === 'Cross' || shape === 'Open' ? ` data-shape="${shape}"` : ''} aria-pressed="${!hidden}" title="${hidden ? t('Show (right-click for its color)') : t('Hide (right-click for its color)')}" aria-label="${hidden ? t('Show') : t('Hide')}"></button>`
					: `<span class="oi-plot-dot${field ? ' oi-plot-dot-field' : ''}"${color ? ` style="${escapeHtml(dotStyle)}"` : ' data-empty'}${hidden ? ' data-hidden' : ''}></span>`;
			if (editing) {
				rowList.push(
					`<div class="oi-plot-row oi-plot-row-editing" data-line="${index}"${inset}>${dot}` +
						`<input class="oi-plot-line" data-oi-typing="Plot" data-field="line" data-line="${index}" value="${escapeHtml(line.trim())}" spellcheck="false" autocomplete="off" aria-label="${escapeHtml(tr`Line ${index + 1}`)}" placeholder="${t('Type, or / for what you can add')}">` +
						`<span class="oi-plot-problem oi-plot-live-problem"${problem ? ' data-oi-problem' : ''}>${escapeHtml(problem ?? '')}</span></div>`,
				);
				return;
			}
			// a number with a slider: the slider on its own line
			if (item?.kind === 'Define' && item.slider && !problem) {
				rowList.push(this.sliderRowHtml(item, index));
				return;
			}
			if (!full && !problem) return;
			const note = item ? this.stage?.noteMap.get(item) : undefined;
			const value = item ? this.evaluated.valueMap.get(item) : undefined;
			const misfit = item ? this.misfitMap.get(item) : undefined;
			const fix = misfit && !readOnly ? `<button type="button" class="oi-plot-fix" data-fix="${misfit.action}" data-line="${index}">${misfit.action === 'Space' ? t('Make it 3D') : t('Move to a new plot')}</button>` : '';
			rowList.push(
				`<div class="oi-plot-row${problem ? ' oi-plot-row-problem' : ''}${faint ? ' oi-plot-row-hidden' : ''}${misfit ? ' oi-plot-row-misfit' : ''}" data-line="${index}"${inset} data-oi-s="${start + (line.length - line.trimStart().length)}"${readOnly ? '' : ` title="${t('Click to edit')}" data-oi-alt-part="${t('Entry')}"`}>` +
					dot +
					`<span class="oi-plot-expression">${item && !problem ? this.rowHtml(item) : escapeHtml(line.trim())}</span>` +
					(value !== undefined && item?.kind === 'Value' ? `<span class="oi-plot-value">= ${escapeHtml(valueText(value))}</span>` : '') +
					(note && !misfit ? `<span class="oi-plot-note">${escapeHtml(note)}</span>` : '') +
					(misfit ? `<span class="oi-plot-note oi-plot-misfit">${escapeHtml(misfit.reason)}</span>${fix}` : '') +
					(problem ? `<span class="oi-plot-problem" data-oi-problem>${escapeHtml(problem)}</span>` : '') +
					more(index) +
					`</div>`,
			);
		});
		if (this.listElement.dataset.problem) {
			rowList.push(`<div class="oi-plot-row oi-plot-row-problem"><span class="oi-plot-problem" data-oi-problem>${escapeHtml(this.listElement.dataset.problem)}</span></div>`);
			delete this.listElement.dataset.problem;
		}
		if (this.body().trim() === '' && this.editLine === undefined) rowList.push(`<div class="oi-plot-row oi-plot-empty">${t('An empty plot: add a function, a slider, a point, or a chart of a table.')}</div>`);
		if (!readOnly && full && this.editLine === undefined)
			rowList.push(
				`<div class="oi-plot-row oi-plot-row-new"><span class="oi-plot-dot" data-empty></span><input class="oi-plot-line" data-oi-typing="Plot" data-field="newLine" spellcheck="false" autocomplete="off" aria-label="${t('New line')}" placeholder="${t('Type a line, or / for what you can add')}"></div>`,
			);
		this.listElement.hidden = rowList.length === 0;
		this.lineField?.destroy();
		this.lineField = undefined;
		this.listElement.innerHTML = rowList.join('');
		this.mountLineField();
		this.sliderShape = this.sliderShapeOf();
		// the editing layer takes its own clicks (the block's source is a view away)
		if (readOnly) delete this.listElement.dataset.oiInteractive;
		else this.listElement.dataset.oiInteractive = '';
		const fresh = this.lineField ?? this.lineBox();
		if (fresh && this.focusLine) {
			this.focusLine = false;
			fresh.focus({ preventScroll: true });
			const at = Math.min(this.focusCaret ?? fresh.value.length, fresh.value.length);
			this.focusCaret = undefined;
			fresh.setSelectionRange(at, at);
		}
		const numberInput = this.listElement.querySelector<HTMLInputElement>(this.valueEdit ? 'input[data-field="value"]' : this.rangeEdit ? `input[data-field="${this.rangeSide}"]` : 'none');
		if (numberInput && document.activeElement !== numberInput) {
			numberInput.focus({ preventScroll: true });
			numberInput.select();
		}
	}

	/** A number with its slider in one line: `a = [2.5]  0 ━━●━━ 5  ▶`. */
	private sliderRowHtml(item: PlotItem, index: number): string {
		const readOnly = this.context.readOnly();
		const slider = item.slider!;
		const name = escapeHtml(item.name!);
		const value = toNumber(this.evaluated.scope.variable[item.name!] ?? Number.NaN);
		const playing = this.playMap.has(item.name!);
		const editable = !readOnly && item.valueSpan !== undefined;
		let nameHtml: string | undefined;
		try {
			nameHtml = this.context.renderInline('Math', `${toTex({ kind: 'Name', name: item.name!, start: 0, end: 0 })} =`, displayProperty, 0)?.replace(/\sdata-oi-[se]="[^"]*"/g, '');
		} catch {
			nameHtml = undefined;
		}
		const head = `<span class="oi-plot-dot" data-empty></span><span class="oi-plot-expression oi-plot-slider-name">${nameHtml ?? `${name} =`}</span>`;
		const valueHtml =
			this.valueEdit === item.name
				? `<input class="oi-plot-slider-value oi-plot-number" data-field="value" type="number" step="any" value="${Number.isFinite(value) ? value : ''}" aria-label="${name}">`
				: `<button type="button" class="oi-plot-slider-value" data-action="EditValue"${editable ? '' : ' disabled'} title="${t('Type a value')}">${escapeHtml(valueText(value))}</button>`;
		if (this.rangeEdit === item.name) {
			const own = item.style.get('Slider');
			const step = Array.isArray(own) && own.length > 2 ? slider.step : '';
			return (
				`<div class="oi-plot-row oi-plot-row-slider oi-plot-range" data-line="${index}" data-name="${name}">${head}` +
				`<input class="oi-plot-number" data-field="min" type="number" step="any" value="${slider.min}" aria-label="${t('Lowest')}">` +
				`<span class="oi-plot-range-name">≤ ${name} ≤</span>` +
				`<input class="oi-plot-number" data-field="max" type="number" step="any" value="${slider.max}" aria-label="${t('Highest')}">` +
				`<label class="oi-plot-step">${t('Step')} <input class="oi-plot-number" data-field="step" type="number" step="any" min="0" value="${step}" placeholder="any" aria-label="${t('Step')}"></label>` +
				`<button type="button" class="oi-plot-button" data-action="RangeDone">${t('Done')}</button></div>`
			);
		}
		const bound = (bound: number, side: string): string =>
			editable ? `<button type="button" class="oi-plot-slider-bound" data-action="EditRange" data-side="${side}" title="${t('Range and step')}">${escapeHtml(valueText(bound))}</button>` : `<span class="oi-plot-slider-bound">${escapeHtml(valueText(bound))}</span>`;
		return (
			`<div class="oi-plot-row oi-plot-row-slider" data-line="${index}" data-name="${name}"${readOnly ? '' : ` title="${t('Click the name to edit the line')}"`}>${head}${valueHtml}` +
			`<span class="oi-plot-slider-track">${bound(slider.min, 'min')}<input type="range" min="${slider.min}" max="${slider.max}" step="${slider.step}" value="${Number.isFinite(value) ? value : slider.min}" aria-label="${name}"${readOnly && !this.interactive() ? ' disabled' : ''}>${bound(slider.max, 'max')}</span>` +
			`<button type="button" class="oi-plot-play" data-action="Play" aria-label="${escapeHtml(playing ? tr`Pause ${name}` : tr`Play ${name}`)}">${playing ? pauseMark : playMark}</button>` +
			(readOnly ? '' : `<button type="button" class="oi-plot-more" data-more="${index}" title="${t('Range, delete')}" aria-label="${t('Options')}">${moreMark}</button>`) +
			`</div>`
		);
	}

	private sliderShapeOf(): string {
		return JSON.stringify([this.context.readOnly(), [...this.playMap.keys()], this.valueEdit, this.rangeEdit, this.sliderList().map((item) => [item.name, item.slider, item.line])]);
	}

	/** A name not used yet: `a`, `b`… for numbers, `P`, `Q`… for points. */
	private freeName(point: boolean): string {
		const taken = this.program.variableSet;
		return (point ? ['P', 'Q', 'R', 'S', 'U', 'V', 'W'] : ['a', 'b', 'c', 'd', 'k', 'm', 'n', 'p', 'q', 's', 'u', 'v', 'w']).find((name) => !taken.has(name)) ?? (point ? 'P_2' : 'a_2');
	}

	/** What can be added: kinds of lines, and charts of the plot's tables by their columns. */
	/** What can be added: what fits the plot's kind (a graph's lines, or a chart's), a comment, and the switch to 3D or 2D. */
	private addEntryList(pick: (text: string) => void): MenuEntry[] {
		const kind = this.plotKind;
		const space = this.drawn.space;
		const list: MenuEntry[] = [];
		if (kind !== 'Chart') {
			list.push(
				{ title: t('Function'), hint: 'y = x^2', keywordList: ['curve', 'graph'], run: () => pick('y = x^2') },
				{ title: t('Number with a slider'), hint: `${this.freeName(false)} = 1`, keywordList: ['slider', 'variable'], run: () => pick(`${this.freeName(false)} = 1`) },
				{ title: t('Point'), hint: space ? `${this.freeName(true)} = (1, 2, 1)` : `${this.freeName(true)} = (1, 2)`, run: () => pick(space ? `${this.freeName(true)} = (1, 2, 1)` : `${this.freeName(true)} = (1, 2)`) },
				{ title: t('Curve in x and y'), hint: 'x^2 + y^2 = 4', keywordList: ['implicit', 'circle'], run: () => pick('x^2 + y^2 = 4') },
				{ title: t('Region'), hint: 'y < x', keywordList: ['inequality', 'shade'], run: () => pick('y < x') },
				{ title: t('Polar curve'), hint: 'r = 1 + cos(θ)', run: () => pick('r = 1 + cos(θ)') },
				{ title: t('Parametric curve'), hint: space ? '(cos t, sin t, t/5)' : '(cos t, sin t)', run: () => pick(space ? '(cos t, sin t, t/5)' : '(cos t, sin t)') },
				{ title: t('Vector field'), hint: space ? 'F(x, y, z) = (-y, x, 0.3)' : 'F(x, y) = (-y, x)', keywordList: ['arrow', 'quiver', 'flow'], run: () => pick(space ? 'F(x, y, z) = (-y, x, 0.3)' : 'F(x, y) = (-y, x)') },
				{ title: t('Surface (3D)'), hint: 'z = sin(x) cos(y)', keywordList: ['3d'], run: () => pick('z = sin(x) cos(y)') },
			);
			// dynamical systems: a value that feeds the next, its cobweb and orbit diagram, a path through a field
			if (!space)
				list.push(
					{ title: t('Sequence'), hint: 'x_{n+1} = cos(x_n)', keywordList: ['recurrence', 'iterate', 'map'], explain: t('Each value made from the one before; x_0 = … is where it starts'), separatorBefore: true, run: () => pick('x_{n+1} = cos(x_n) {Steps: 30}\nx_0 = 0.2') },
					{ title: t('Cobweb'), hint: 'x_{n+1} = cos(x_n) {Cobweb}', keywordList: ['staircase', 'iterate', 'fixed point'], run: () => pick('x_{n+1} = cos(x_n) {Cobweb}\nx_0 = 0.2') },
					{ title: t('Orbit diagram'), hint: '{Orbit: r}', keywordList: ['bifurcation', 'logistic', 'chaos'], explain: t('Where a sequence settles, for each value of a number'), run: () => pick('x_{n+1} = r x_n (1 - x_n) {Orbit: r}\nx_0 = 0.2') },
					{ title: t('Solution curve'), hint: '(1, 0) {Flow: F}', keywordList: ['trajectory', 'phase', 'flow', 'ode', 'initial value'], explain: t('The path a point takes through a field F; drag the point'), run: () => pick(this.program.itemList.some((item) => item.kind === 'Field' && item.name) ? `(1, 0) {Flow: ${this.program.itemList.find((item) => item.kind === 'Field' && item.name)!.name}}` : 'F(x, y) = (y, -x - 0.5 y)\n(1, 0) {Flow: F}') },
					{ title: t('Sum'), hint: '∑_{k=1}^{n} k^2', keywordList: ['sigma', 'series', 'product'], run: () => pick('y = ∑_{k=1}^{10} sin(k x) / k') },
				);
		}
		list.push({ title: t('Folder'), hint: t('Folder: Name, its lines indented under it'), keywordList: ['group', 'hide'], run: () => pick('Folder: Lines\n\ty = x') });
		list.push({ title: t('Comment'), hint: t('# a note to the reader'), keywordList: ['note', 'text'], run: () => pick('# ') });
		if (kind !== 'Chart')
			list.push(
				space
					? { title: t('Make it 2D'), explain: t('Lines in space wait in the list'), separatorBefore: true, run: () => this.context.setProperty('Dimension', 2) }
					: { title: t('Make it 3D'), explain: t('Lines in x and y lie on the plane z = 0'), separatorBefore: true, run: () => this.context.setProperty('Dimension', 3) },
			);
		if (kind === 'Graph') return list;
		// charts from the tables the plot reads
		const columnList = this.dataList().flatMap((reference) => this.snapshotMap.get(reference)?.columnList ?? []);
		const dateColumn = columnList.find((column) => column.type === 'Date' || column.type === 'DateTime');
		const nameColumn = columnList.find((column) => column.type === 'Tag' || column.type === 'Text');
		const numberColumnList = columnList.filter((column) => column.type === 'Number').slice(0, 3);
		const variable = (name: string): string => name.trim().replace(/[^A-Za-z0-9Ͱ-Ͽ_]+/g, '_');
		const chartList: MenuEntry[] = [];
		for (const column of numberColumnList) {
			if (dateColumn) chartList.push({ title: tr`${column.name} by ${dateColumn.name}`, hint: t('line'), run: () => pick(`(${variable(dateColumn.name)}, ${variable(column.name)}) {Kind: Line}`) });
			if (dateColumn) chartList.push({ title: tr`${column.name} by month`, hint: t('bars'), run: () => pick(`(${variable(dateColumn.name)}, ${variable(column.name)}) {Kind: Bar, Group: Month, Combine: Sum}`) });
			if (nameColumn) chartList.push({ title: tr`${column.name} by ${nameColumn.name}`, hint: t('pie'), run: () => pick(`(${variable(nameColumn.name)}, ${variable(column.name)}) {Kind: Pie}`) });
		}
		if (chartList.length) list.push({ ...chartList[0]!, separatorBefore: true }, ...chartList.slice(1));
		else if (kind === 'Chart') return list;
		else
			list.push({
				title: t('Chart a table'),
				explain: t('Name a table by its title; its columns can then be added here'),
				separatorBefore: true,
				run: () =>
					void this.context
						.extension<PopupMenu>(menuExtension)
						?.prompt(t('Title of the table to chart'), '', 'Chart')
						.then((title) => {
							if (title?.trim()) this.context.setProperty('Data', title.trim());
						}),
			});
		return list;
	}

	/** A line's own menu: its color, line, thickness, label, kind of chart, visibility, removal. */
	private lineMenu(index: number, rect: DOMRect): void {
		const menu = this.context.extension<PopupMenu>(menuExtension);
		const item = this.program.itemList.find((entry) => entry.line === index);
		if (!menu) return;
		const set = (key: string, value: PropertyValue | undefined): void => {
			const next = setLineStyle(this.block.body, index, key, value);
			if (next !== this.block.body) this.context.setBody(next);
		};
		const style = (key: string): PropertyValue | undefined => item?.style.get(key);
		const choice = (key: string, valueList: readonly (string | undefined)[], titleOf: (value: string | undefined) => string, current = style(key)): MenuEntry[] =>
			valueList.map((value) => ({ title: t(titleOf(value)), checked: (current ?? undefined) === value, run: () => set(key, value) }));
		const itemList: MenuEntry[] = [{ title: t('Edit'), run: () => this.startEdit(index) }];
		if (item?.kind === 'Define' && item.slider) itemList.push({ title: t('Range and step'), run: () => ((this.rangeEdit = item.name), (this.rangeSide = 'min'), this.renderList()) });
		const drawn = item && !['Define', 'Value'].includes(item.kind);
		if (drawn) {
			const picker = this.context.extension<ColorPicker>(colorPickerExtension);
			if (picker) itemList.push({ title: t('Color'), separatorBefore: true, ...(this.gradientLine(item) ? {} : { hint: t('On') }), run: () => this.openLineColor(index, rect) });
			// along a gradient: a field's arrows by strength, a surface by height (the theme's until one of its own), bars by value
			const gradientPicker = this.context.extension<GradientPicker>(gradientPickerExtension);
			if (gradientPicker && this.gradientCapable(item)) {
				itemList.push({
					title: this.gradientTitle(item),
					...(gradientOf(item) ? { hint: t('Own') } : this.gradientLine(item) ? { hint: t('Theme') } : {}),
					explain: item.kind === 'Field' ? t('A gradient from the weakest arrow to the strongest; the theme’s while it has none of its own') : this.surfaceLine(item) ? t('A gradient from the lowest point to the highest; the theme’s while it has none of its own') : t('A gradient from the lowest bar to the highest'),
					run: () => this.openGradient(index, rect),
				});
			}
			if (item.kind === 'Data' && style('CategoryColor') instanceof Map) itemList.push({ title: t('Reset slice and bar colors'), run: () => set('CategoryColor', undefined) });
			if (item.kind === 'Field')
				// how many arrows: fewer for a calm picture, many for a field that turns quickly
				itemList.push({ title: t('Arrows'), childList: ([[0.5, 'Fewer'], [undefined, 'Normal'], [1.5, 'More'], [2, 'Many'], [3, 'Dense']] as const).map(([value, title]) => ({ title: t(title), checked: style('Density') === value || (value === undefined && style('Density') === undefined), run: () => set('Density', value) })) });
			const kind = textOf(style('Kind'));
			const lineLike = item.kind !== 'Point' && !(item.kind === 'Data' && ['Scatter', 'Bar', 'Pie', 'Donut', undefined].includes(kind));
			if (lineLike) {
				itemList.push(
					{ title: t('Line'), childList: choice('Style', [undefined, 'Dashed', 'Dotted'], (value) => value ?? 'Solid') },
					{ title: t('Thickness'), childList: [1.2, undefined, 3.5].map((value) => ({ title: value === undefined ? t('Normal') : value < 2 ? t('Thin') : t('Thick'), checked: style('Width') === value || (value === undefined && style('Width') === undefined), run: () => set('Width', value) })) },
				);
			}
			if (item.kind === 'Data') {
				itemList.push({ title: t('Kind'), childList: choice('Kind', ['Scatter', 'Line', 'Bar', 'Area', 'Pie', 'Donut'], (value) => value!, kind ?? 'Scatter') });
				const date = this.evaluated.columnType(item.partList![0]!);
				if (date === 'Date' || date === 'DateTime') itemList.push({ title: t('Group by'), childList: choice('Group', [undefined, 'Day', 'Week', 'Month', 'Year'], (value) => value ?? 'Nothing') });
				itemList.push(
					{ title: t('Combine'), childList: choice('Combine', [undefined, 'Average', 'Count', 'Min', 'Max'], (value) => value ?? 'Sum') },
					{ title: t('Trend line'), childList: choice('Trend', [undefined, 'Linear', 'Quadratic', 'Exponential'], (value) => value ?? 'None') },
				);
			}
			itemList.push({
				title: t('Label'),
				hint: textOf(style('Label')) ?? '',
				run: () =>
					void menu.prompt(t('Label'), textOf(style('Label')) ?? item.name ?? '', 'Set').then((label) => {
						if (label !== undefined) set('Label', label.trim() || undefined);
					}),
			});
			itemList.push({ title: style('Hidden') === true ? t('Show') : t('Hide'), run: () => set('Hidden', style('Hidden') === true ? undefined : true) });
		}
		itemList.push({ title: t('Delete'), danger: true, separatorBefore: true, run: () => this.context.setBody(removeLine(this.block.body, index)) });
		menu.open({ x: rect.left, y: rect.bottom + 2, itemList });
	}

	// ------------------------------------------------------------ the editing layer (lines, values, ranges, points)

	/** The line being edited in place, the text it started from, and whether its input should take the focus. */
	private editLine: number | undefined;
	private editBase = '';
	private focusLine = false;
	/** Where the caret goes in the line opened next (a click on its row); undefined: its end. */
	private focusCaret: number | undefined;
	/** The text drawn while something is edited (a line typed, a point dragged); written when done. */
	private draftBody: string | undefined;

	/** The text drawn: the block's, or the one being edited. */
	private body(): string {
		return this.draftBody ?? this.block.body;
	}

	/** Draws the draft again (the plot, its sliders, the list) without writing anything. */
	private refreshDraft(): void {
		this.program = programOf(this.body(), this.dimension(), this.polar());
		this.loadTable();
		this.evaluated = evaluateProgram(this.program, this.override, this.snapshotMap, this.dataList());
		this.sortOut();
		// a line typed that turns the plot 3D (or back) needs the other stage
		if (this.stage && this.drawn.space !== this.space) {
			this.render();
			return;
		}
		this.drawStage();
		this.renderList();
	}

	private startEdit(line: number, base = this.block.body): void {
		if (this.context.readOnly()) return;
		this.editLine = line;
		this.editBase = base;
		this.draftBody = base === this.block.body ? undefined : base;
		this.focusLine = true;
		this.refreshDraft();
	}

	/** Writes the line typed (an empty one goes); `then` edits the next line, a new one, or the one before. */
	private commitLine(then?: 'Next' | 'Previous' | 'New'): void {
		const line = this.editLine;
		const input = this.lineBox();
		if (line === undefined) return;
		const value = input ? input.value.trim() : (this.editBase.split('\n')[line] ?? '').trim();
		const empty = value === '';
		const written = empty ? removeLine(this.editBase, line) : setLine(this.editBase, line, value);
		const lineCount = written === '' ? 0 : written.split('\n').length;
		let next: { line: number; base: string } | undefined;
		if (then === 'New') next = { line: empty ? line : line + 1, base: insertLine(written, empty ? line - 1 : line, '') };
		else if (then === 'Next' && (empty ? line : line + 1) < lineCount) next = { line: empty ? line : line + 1, base: written };
		else if (then === 'Previous' && line > 0) next = { line: line - 1, base: written };
		// the editing state first: the write draws again at once
		this.editLine = next?.line;
		this.editBase = next?.base ?? '';
		this.draftBody = next && next.base !== written ? next.base : undefined;
		this.focusLine = next !== undefined;
		if (written !== this.block.body) this.context.setBody(written);
		else this.refreshDraft();
	}

	private cancelLine(): void {
		this.editLine = undefined;
		this.draftBody = undefined;
		this.refreshDraft();
	}

	/** Sets a line's Color in its style (undefined: its color from the list again). */
	/**
	 * A field's gradient, edited with the plot showing it as it changes: every change is written at
	 * once (one undo step while the picker is open), Esc puts back what was there.
	 */
	private openGradient(lineIndex: number, rect: DOMRect): void {
		const picker = this.context.extension<GradientPicker>(gradientPickerExtension);
		const item = this.program.itemList.find((entry) => entry.line === lineIndex);
		if (!picker || !item) return;
		// its own gradient, else the one it is drawn along now (the theme's), to start from
		const current = gradientOf(item) ?? (this.gradientLine(item) ? gradientListOfCss(getComputedStyle(this.root).getPropertyValue('--oi-plot-gradient')) : undefined);
		const coalesceKey = `Plot.Gradient:${this.block.key}:${Date.now()}`;
		const byDefault = this.gradientByDefault(item);
		const write = (stopList: string[] | undefined): void => {
			const note = this.context.note;
			const body = note.bodyOf(this.block.key);
			// a gradient of its own takes the place of its one color; for a field or a surface, none is the theme's again
			let next = setLineStyle(body, lineIndex, 'Gradient', stopList);
			if (byDefault) next = setLineStyle(next, lineIndex, 'Color', undefined);
			if (next !== body) note.setBody(this.block.key, next, { coalesceKey });
		};
		const field = item.kind === 'Field';
		picker.open({
			x: rect.left,
			y: rect.bottom + 6,
			...(current ? { current } : {}),
			title: this.gradientTitle(item),
			lowTitle: field ? t('Weak') : t('Low'),
			highTitle: field ? t('Strong') : t('High'),
			// One color: the color picker in its place, as its Gradient opens this one
			...(this.context.extension<ColorPicker>(colorPickerExtension) ? { color: { title: t('One color'), open: () => this.openLineColor(lineIndex, rect) } } : {}),
			...(byDefault ? { noneTitle: t('The theme’s gradient') } : {}),
			onChange: write,
			onPick: write,
		});
	}

	/** A line's one color, in the color picker; a line that can take a gradient has a way there (and back). */
	private openLineColor(lineIndex: number, rect: DOMRect): void {
		const picker = this.context.extension<ColorPicker>(colorPickerExtension);
		const item = this.program.itemList.find((entry) => entry.line === lineIndex);
		if (!picker) return;
		const capable = item !== undefined && this.context.extension<GradientPicker>(gradientPickerExtension) !== undefined && this.gradientCapable(item);
		picker.open({
			x: rect.left,
			y: rect.bottom + 4,
			current: item ? textOf(item.style.get('Color')) : undefined,
			title: t('Color'),
			...(capable ? { gradient: { title: this.gradientTitle(item!), open: () => this.openGradient(lineIndex, rect) } } : {}),
			onPick: (color) => this.setLineColor(lineIndex, color),
		});
	}

	/**
	 * A line's one color. A field or a surface in one color says so (a color, else `Gradient: None`: the
	 * theme's color for it); bars leave their gradient for it.
	 */
	private setLineColor(lineIndex: number, color: string | undefined): void {
		const item = this.program.itemList.find((entry) => entry.line === lineIndex);
		if (item && this.gradientByDefault(item)) this.setLineStyleList(lineIndex, [['Color', color], ['Gradient', color ? undefined : null]]);
		else if (item && this.gradientCapable(item)) this.setLineStyleList(lineIndex, [['Color', color], ['Gradient', undefined]]);
		else this.setLineStyleList(lineIndex, [['Color', color]]);
	}

	/** A menu is open over the list: its focus leaving the line doesn't write the line. */
	private menuOpen = false;
	private slashMenu: QueryMenu | undefined;

	/** The menu of what can be added, under the line being typed, filtered by what is typed after the /. */
	private openSlashMenu(input: HTMLElement, line: number, query: string): void {
		const rect = input.getBoundingClientRect();
		if (!this.slashMenu) {
			const menu = this.context.extension<PopupMenu>(menuExtension);
			const pick = (text: string): void => {
				if (this.editLine !== line) return;
				// more than one line (a field and the point in it, a sequence and where it starts): the others go
				// into the text being edited at once, and the first stays in the field (a commit writes it over them)
				if (text.includes('\n')) this.editBase = setLine(this.editBase, line, text);
				this.draftBody = setLine(this.editBase, line, text.split('\n')[0]!);
				this.focusLine = true;
				this.refreshDraft();
			};
			if (!menu?.openQuery) {
				this.openAddMenu(rect, pick);
				return;
			}
			this.menuOpen = true;
			this.slashMenu = menu.openQuery({
				x: rect.left,
				y: rect.bottom + 2,
				itemList: this.addEntryList(pick),
				emptyText: t('Nothing to add matches'),
				onClose: () => {
					this.slashMenu = undefined;
					this.menuOpen = false;
					// closed without a pick (Esc): the / goes, and the line is as it was
					const field = this.lineBox();
					if (field && /^\/\S*$/.test(field.value.trim())) {
						if (this.lineField) this.lineField.setValue('');
						else field.value = '';
						this.draftBody = setLine(this.editBase, line, '');
						this.refreshDraft();
					}
				},
			});
		}
		this.slashMenu.setQuery(query);
		this.slashMenu.place(rect.left, rect.bottom + 2, rect.top);
	}

	/** The Add menu at `rect`; `pick` gets the line chosen. */
	private openAddMenu(rect: DOMRect, pick: (text: string) => void): boolean {
		const menu = this.context.extension<PopupMenu>(menuExtension);
		if (!menu) return false;
		this.menuOpen = true;
		menu.open({
			x: rect.left,
			y: rect.bottom + 2,
			itemList: this.addEntryList(pick),
			search: true,
			onClose: () =>
				setTimeout(() => {
					this.menuOpen = false;
					const input = this.lineBox();
					if (input && !input.contains(document.activeElement) && this.editLine !== undefined) (this.lineField ?? input).focus({ preventScroll: true });
				}, 0),
		});
		return true;
	}

	/** A line's color: the gradient picker for a line drawn along one (its One color switches), else the color picker. */
	private openDotColor(dot: HTMLElement): void {
		const lineIndex = Number(dot.dataset.dot);
		const item = this.program.itemList.find((entry) => entry.line === lineIndex);
		const rect = dot.getBoundingClientRect();
		if (item && this.gradientLine(item) && this.context.extension<GradientPicker>(gradientPickerExtension)) this.openGradient(lineIndex, rect);
		else this.openLineColor(lineIndex, rect);
	}

	/** A long press on a dot opened its color (touch): the click after it is not a hide. */
	private dotHeld = false;
	private dragEnded = false;
	private lineDrag: { start: number; end: number; target: { at: number; indent: string; folder?: number } | undefined } | undefined;

	/** How many folders a line is in. */
	private depthOf(line: number): number {
		let depth = 0;
		for (let folder = this.program.folderMap.get(line); folder !== undefined; folder = this.program.folderMap.get(folder)) depth++;
		return depth;
	}

	/** A line and, for a folder, every line in it: what a drag moves (end not included). */
	private unitOf(line: number): [number, number] {
		const lineList = this.body().split('\n');
		let end = line + 1;
		for (let index = line + 1; index < lineList.length; index++) {
			let inside = false;
			for (let folder = this.program.folderMap.get(index); folder !== undefined && !inside; folder = this.program.folderMap.get(folder)) inside = folder === line;
			if (inside) end = index + 1;
			else if (lineList[index]!.trim() !== '') break;
		}
		return [line, end];
	}

	/**
	 * A line dragged by its row to another place in the list, as in Desmos: a move of the mouse (or a press
	 * held on a touch screen) starts it. Dropped between two rows it takes the indent of the row under it
	 * (into that row's folder, or out of one); dropped on a folder's name it goes in at its end. A folder
	 * moves with its lines. One step of Undo.
	 */
	private bindDrag(): void {
		const list = this.listElement;
		const marker = document.createElement('div');
		marker.className = 'oi-plot-drop-line';
		const indentOf = (line: number): string => /^\s*/.exec(this.body().split('\n')[line] ?? '')![0];
		const rowList = (): HTMLElement[] => [...list.querySelectorAll<HTMLElement>('.oi-plot-row[data-line]:not(.oi-plot-row-editing)')];
		let ghost: HTMLElement | undefined;
		const follow = (x: number, y: number): void => {
			if (ghost) ghost.style.transform = `translate(${x + 14}px, ${y + 10}px)`;
		};
		const clear = (): void => {
			marker.remove();
			ghost?.remove();
			ghost = undefined;
			// (the note outlines blocks again)
			document.body.classList.remove('oi-inner-dragging');
			list.classList.remove('oi-plot-dragging');
			for (const row of list.querySelectorAll('.oi-plot-row-dragged, .oi-plot-row-drop')) row.classList.remove('oi-plot-row-dragged', 'oi-plot-row-drop');
		};
		const begin = (line: number): boolean => {
			if (this.editLine !== undefined) this.commitLine();
			if (this.editLine !== undefined || !this.body().split('\n')[line]?.trim()) return false;
			const [start, end] = this.unitOf(line);
			this.lineDrag = { start, end, target: undefined };
			// what the press began to select goes
			window.getSelection()?.removeAllRanges();
			list.classList.add('oi-plot-dragging');
			// the note's outline of the whole plot steps aside: only the line is lit (oi-inner-dragging, as body.dragging for a block)
			document.body.classList.add('oi-inner-dragging');
			let first: HTMLElement | undefined;
			for (const row of rowList()) {
				const at = Number(row.dataset.line);
				if (at >= start && at < end) {
					row.classList.add('oi-plot-row-dragged');
					first ??= row;
				}
			}
			list.append(marker);
			if (first) {
				ghost = document.createElement('div');
				ghost.className = 'oi-plot-list oi-plot-ghost';
				ghost.setAttribute('aria-hidden', 'true');
				ghost.style.width = `${Math.min(first.getBoundingClientRect().width, 360)}px`;
				ghost.style.fontSize = getComputedStyle(list).fontSize;
				const copy = first.cloneNode(true) as HTMLElement;
				copy.classList.remove('oi-plot-row-dragged');
				copy.style.removeProperty('--oi-plot-depth');
				ghost.append(copy);
				document.body.append(ghost);
			}
			return true;
		};
		const aim = (clientY: number): void => {
			const drag = this.lineDrag;
			if (!drag) return;
			for (const row of list.querySelectorAll('.oi-plot-row-drop')) row.classList.remove('oi-plot-row-drop');
			const candidateList = rowList().filter((row) => {
				const at = Number(row.dataset.line);
				return at < drag.start || at >= drag.end;
			});
			let below: HTMLElement | undefined;
			for (const row of candidateList) {
				const rect = row.getBoundingClientRect();
				// over the middle of a folder's row: into the folder, at its end
				if (row.classList.contains('oi-plot-row-folder') && clientY > rect.top + rect.height * 0.25 && clientY < rect.bottom - rect.height * 0.25) {
					const line = Number(row.dataset.line);
					drag.target = { at: this.unitOf(line)[1], indent: `${indentOf(line)}\t`, folder: line };
					row.classList.add('oi-plot-row-drop');
					marker.hidden = true;
					return;
				}
				if (clientY < rect.top + rect.height / 2) {
					below = row;
					break;
				}
			}
			marker.hidden = false;
			if (below) {
				const line = Number(below.dataset.line);
				drag.target = { at: line, indent: indentOf(line) };
				marker.style.top = `${below.offsetTop - 1}px`;
				marker.style.setProperty('--oi-plot-depth', String(this.depthOf(line)));
			} else {
				const last = candidateList.at(-1);
				const lineCount = this.body().replace(/\s+$/, '').split('\n').length;
				drag.target = { at: Math.max(lineCount, drag.end), indent: '' };
				marker.style.top = `${last ? last.offsetTop + last.offsetHeight : 0}px`;
				marker.style.setProperty('--oi-plot-depth', '0');
			}
		};
		const drop = (): void => {
			const drag = this.lineDrag;
			this.lineDrag = undefined;
			clear();
			const target = drag?.target;
			if (!drag || !target) return;
			const body = this.body();
			let next = moveLines(body, drag.start, drag.end, target.at, target.indent);
			// into a folder folded away: it opens, so the line is seen to arrive
			const folder = target.folder;
			if (folder !== undefined && this.program.itemList.find((item) => item.line === folder)?.style.get('Open') === false) {
				next = setLineStyle(next, folder > drag.start ? folder - (drag.end - drag.start) : folder, 'Open', undefined);
			}
			if (next !== body) this.context.setBody(next);
		};
		// a line pulled out past the plot's edge goes on as a Math block, dropped where blocks go (the note's
		// block mover takes the drag); one undo step puts it there and takes it out of the list
		const handOff = (moveEvent: PointerEvent): boolean => {
			const drag = this.lineDrag;
			if (!drag || drag.end - drag.start !== 1 || !this.context.dragOut) return false;
			const rect = this.frame.getBoundingClientRect();
			const margin = 16;
			const { clientX: x, clientY: y } = moveEvent;
			if (x >= rect.left - margin && x <= rect.right + margin && y >= rect.top - margin && y <= rect.bottom + margin) return false;
			const item = this.program.itemList.find((entry) => entry.line === drag.start);
			const tex = item && this.texOf(item);
			if (!tex) return false;
			const ghost = document.createElement('div');
			ghost.innerHTML = this.mathHtml(tex) ?? escapeHtml(tex);
			const line = drag.start;
			const handed = this.context.dragOut({ source: `Math: ${tex}`, event: moveEvent, ghost, take: () => this.context.setBody(removeLine(this.body(), line)) });
			if (!handed) return false;
			this.lineDrag = undefined;
			clear();
			return true;
		};
		list.addEventListener('pointerdown', (event) => {
			// plain drag or Alt + drag on a row moves the line (the list keeps Alt: data-oi-own-alt); elsewhere
			// on the plot Alt + drag moves the whole block, as anywhere in a note
			if (event.button !== 0 || this.context.readOnly() || this.lineDrag) return;
			const target = event.target as Element;
			if (target.closest('button, input, label, .oi-plot-slider-track, .oi-plot-row-editing')) return;
			const row = target.closest<HTMLElement>('.oi-plot-row[data-line]');
			if (!row) return;
			const line = Number(row.dataset.line);
			const x = event.clientX;
			const y = event.clientY;
			const touch = event.pointerType === 'touch';
			let started = false;
			// on a touch screen a finger scrolls: a drag starts from a press held still a moment
			const timer = touch
				? setTimeout(() => {
						started = begin(line);
						if (started) {
							follow(x, y);
							aim(y);
						}
					}, 350)
				: undefined;
			const stop = (): void => {
				clearTimeout(timer);
				document.removeEventListener('pointermove', move);
				document.removeEventListener('pointerup', up);
				document.removeEventListener('pointercancel', cancel);
				list.removeEventListener('touchmove', hold);
			};
			const move = (moveEvent: PointerEvent): void => {
				if (moveEvent.pointerId !== event.pointerId) return;
				if (!started) {
					const far = Math.hypot(moveEvent.clientX - x, moveEvent.clientY - y);
					if (touch) {
						if (far > 8) stop();
						return;
					}
					if (far < 5) return;
					started = begin(line);
					if (!started) {
						stop();
						return;
					}
				}
				moveEvent.preventDefault();
				if (handOff(moveEvent)) {
					// the note has the drag now; a held finger still mustn't scroll the page (hold stays until it lifts)
					document.removeEventListener('pointermove', move);
					document.removeEventListener('pointerup', up);
					document.removeEventListener('pointercancel', cancel);
					clearTimeout(timer);
					const release = (): void => {
						list.removeEventListener('touchmove', hold);
						document.removeEventListener('pointerup', release);
						document.removeEventListener('pointercancel', release);
					};
					document.addEventListener('pointerup', release);
					document.addEventListener('pointercancel', release);
					return;
				}
				follow(moveEvent.clientX, moveEvent.clientY);
				aim(moveEvent.clientY);
			};
			const up = (upEvent: PointerEvent): void => {
				if (upEvent.pointerId !== event.pointerId) return;
				stop();
				if (!started) return;
				this.dragEnded = true;
				setTimeout(() => (this.dragEnded = false), 0);
				drop();
			};
			const cancel = (): void => {
				stop();
				this.lineDrag = undefined;
				clear();
			};
			// once a line is held, the finger moves it rather than the page
			const hold = (touchEvent: TouchEvent): void => {
				if (started) touchEvent.preventDefault();
			};
			document.addEventListener('pointermove', move);
			document.addEventListener('pointerup', up);
			document.addEventListener('pointercancel', cancel);
			list.addEventListener('touchmove', hold, { passive: false });
		});
	}

	private bindList(): void {
		const list = this.listElement;
		// a dot's color: a right-click, or a long press on a touch screen
		list.addEventListener('contextmenu', (event) => {
			const dot = (event.target as Element).closest<HTMLElement>('button[data-dot]');
			if (!dot) return;
			event.preventDefault();
			event.stopPropagation();
			this.openDotColor(dot);
		});
		list.addEventListener('pointerdown', (event) => {
			const dot = (event.target as Element).closest<HTMLElement>('button[data-dot]');
			if (!dot || event.pointerType === 'mouse') return;
			const timer = setTimeout(() => {
				this.dotHeld = true;
				this.openDotColor(dot);
			}, 450);
			const cancel = (): void => clearTimeout(timer);
			dot.addEventListener('pointerup', cancel, { once: true });
			dot.addEventListener('pointercancel', cancel, { once: true });
			dot.addEventListener('pointerleave', cancel, { once: true });
		});
		list.addEventListener('click', (event) => {
			// the click that ends a drag of a line edits nothing
			if (this.dragEnded) {
				this.dragEnded = false;
				return;
			}
			const target = event.target as Element;
			// a folder: fold it away or open it; its dot hides or shows every line in it
			const fold = target.closest<HTMLElement>('button[data-fold]');
			const folderDot = target.closest<HTMLElement>('button[data-folder-dot]');
			if (fold || folderDot) {
				event.stopPropagation();
				const lineIndex = Number((fold ?? folderDot)!.dataset.fold ?? folderDot!.dataset.folderDot);
				const folder = this.program.itemList.find((entry) => entry.line === lineIndex);
				const key = fold ? 'Open' : 'Hidden';
				const now = folder?.style.get(key);
				const next = setLineStyle(this.block.body, lineIndex, key, fold ? (now === false ? undefined : false) : now === true ? undefined : true);
				if (next !== this.block.body) this.context.setBody(next);
				return;
			}
			const dot = target.closest<HTMLElement>('button[data-dot]');
			if (dot) {
				event.stopPropagation();
				// a long press just opened its color: the click that ends it doesn't hide the line too
				if (this.dotHeld) {
					this.dotHeld = false;
					return;
				}
				// a click shows or hides the line, as in Desmos; its color is a right-click (or a long press) away
				const lineIndex = Number(dot.dataset.dot);
				const item = this.program.itemList.find((entry) => entry.line === lineIndex);
				const next = setLineStyle(this.block.body, lineIndex, 'Hidden', item?.style.get('Hidden') === true ? undefined : true);
				if (next !== this.block.body) this.context.setBody(next);
				return;
			}
			const more = target.closest<HTMLElement>('button[data-more]');
			if (more) {
				event.stopPropagation();
				let index = Number(more.dataset.more);
				const editing = this.editLine;
				if (editing !== undefined) {
					// the line being typed is written first (an empty one goes, and the lines after it move up)
					const typed = this.lineBox()?.value.trim();
					this.commitLine();
					if (typed === '' && editing < index) index -= 1;
				}
				this.lineMenu(index, more.getBoundingClientRect());
				return;
			}
			// a line not drawn in this plot: draw it in 3D, or in a plot of its own
			const fix = target.closest<HTMLElement>('button[data-fix]');
			if (fix) {
				event.stopPropagation();
				if (this.editLine !== undefined) this.commitLine();
				if (fix.dataset.fix === 'Space') this.context.setProperty('Dimension', 3);
				else this.moveToNewPlot(Number(fix.dataset.line));
				return;
			}
			// buttons and fields do their own thing; the rest of a row edits its line
			if (target.closest('button, input, label, .oi-plot-slider-track')) return;
			const row = target.closest<HTMLElement>('.oi-plot-row[data-line]');
			if (!row || this.context.readOnly()) return;
			const line = Number(row.dataset.line);
			if (this.editLine === line) return;
			if (this.editLine !== undefined) this.commitLine();
			// the caret where the row was clicked, as in a paragraph
			this.focusCaret = caretInRow(row, (this.block.body.split('\n')[line] ?? '').trim(), event.clientX, event.clientY);
			this.startEdit(line);
		});
		list.addEventListener('input', (event) => {
			const input = event.target as HTMLInputElement;
			if (input.dataset.field !== 'line' || this.editLine === undefined) return;
			const line = this.editLine;
			// a / at the start lists what can be added, filtered by what follows, as in a note
			const slash = /^\/(\S*)$/.exec(input.value.trim());
			if (slash) {
				this.openSlashMenu(input, line, slash[1]!);
				return;
			}
			this.slashMenu?.close();
			this.draftBody = setLine(this.editBase, line, input.value);
			this.refreshDraft();
		});
		list.addEventListener('keydown', (event) => this.onLineKey(event));
		// the blank line at the end: going into it starts a new line
		list.addEventListener('focusin', (event) => {
			const input = event.target as HTMLInputElement;
			if (input.dataset.field !== 'newLine' || this.context.readOnly()) return;
			if (this.editLine !== undefined) this.commitLine();
			const body = this.block.body;
			const count = body === '' ? 0 : body.split('\n').length;
			this.startEdit(count, insertLine(body, count - 1, ''));
		});
		list.addEventListener('focusout', (event) => {
			const input = event.target as HTMLElement;
			if (!input.closest?.('[data-field="line"]')) return;
			const next = event.relatedTarget as Node | null;
			if (next && list.contains(next)) return;
			setTimeout(() => {
				if (this.editLine !== undefined && !this.menuOpen && !list.contains(document.activeElement)) this.commitLine();
			}, 0);
		});
	}

	/** The line being typed: its input, or its text field's box (it reads as an input does). */
	private lineBox(): HTMLInputElement | null {
		return this.listElement.querySelector<HTMLInputElement>('[data-field="line"]');
	}

	/** The line being typed, in a text field from the app (the live editor: colored brackets, the math typing). */
	private lineField: TextField | undefined;

	/** The row being typed gets a text field from the app in place of its input, where the app gives one. */
	private mountLineField(): void {
		const input = this.listElement.querySelector<HTMLInputElement>('input[data-field="line"]');
		if (!input || !this.context.textField) return;
		const field = this.context.textField({
			text: input.value,
			className: 'oi-source oi-plot-line oi-plot-line-field',
			label: input.getAttribute('aria-label') ?? '',
			spellcheck: false,
			typing: 'Plot',
			highlight: 'Math',
			// what is typed is heard as an input's is: the list's input event (the field's box sends one)
			onChange: () => undefined,
			onKey: (event) => this.onLineKey(event),
			onBlur: () => undefined,
		});
		field.element.dataset.field = 'line';
		field.element.dataset.line = input.dataset.line ?? '';
		input.replaceWith(field.element);
		field.refresh();
		this.lineField = field;
	}

	/** Enter writes the line and starts a new one, the arrows go to the line above or below, Esc gives it up. */
	private onLineKey(event: KeyboardEvent): void {
		const input = (event.target as HTMLElement).closest?.<HTMLInputElement>('[data-field="line"]');
		if (!input || event.defaultPrevented || event.isComposing) return;
		event.stopPropagation();
		if (event.key === 'Enter') {
			event.preventDefault();
			this.commitLine('New');
		} else if (event.key === 'Escape') {
			event.preventDefault();
			this.cancelLine();
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			this.commitLine('Next');
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			this.commitLine('Previous');
		} else if (event.key === 'Backspace' && input.value === '') {
			event.preventDefault();
			this.commitLine('Previous');
		}
	}

	/** A point can be dragged when each part is a number written there, or a number with a slider. */
	private movable(item: PlotItem): boolean {
		if (item.kind !== 'Point' || item.space || item.node.kind !== 'Tuple' || this.context.readOnly()) return false;
		return item.node.itemList.every((part) => literalOf(part) !== undefined || (part.kind === 'Name' && this.sliderList().some((slider) => slider.name === part.name && slider.valueSpan)));
	}

	/** A point dragged to (x, y): its numbers (or sliders) follow, drawn at once and written when let go. */
	private dragPoint(item: PlotItem, x: number, y: number, done: boolean): void {
		const base = programOf(this.block.body, this.dimension(), this.polar()).itemList.find((entry) => entry.line === item.line);
		if (!base || base.node.kind !== 'Tuple') return;
		const changeList: { start: number; end: number; text: string }[] = [];
		base.node.itemList.forEach((part, index) => {
			const value = [x, y][index];
			if (value === undefined) return;
			if (literalOf(part) !== undefined) changeList.push({ start: base.offset + part.start, end: base.offset + part.end, text: numberText(value) });
			else if (part.kind === 'Name') {
				const slider = this.sliderList().find((entry) => entry.name === part.name);
				if (!slider?.valueSpan || !slider.slider) return;
				const stepped = Number((Math.round(value / slider.slider.step) * slider.slider.step).toPrecision(12));
				this.override.set(part.name, stepped);
				if (done) changeList.push({ ...slider.valueSpan, text: numberText(stepped) });
			}
		});
		if (!done) {
			this.draftBody = replaceSpan(this.block.body, changeList.filter((change) => !this.sliderList().some((slider) => slider.valueSpan?.start === change.start)));
			this.refreshDraft();
			return;
		}
		this.draftBody = undefined;
		const next = replaceSpan(this.block.body, changeList);
		if (next !== this.block.body) this.context.setBody(next);
		else this.refreshDraft();
	}

	// ------------------------------------------------------------ buttons on the plot

	private renderTool(): void {
		if (!this.interactive()) {
			this.toolElement.innerHTML = '';
			return;
		}
		const moved = this.stage?.moved() ?? false;
		const readOnly = this.context.readOnly();
		if (this.stage?.zoomable?.() === false) {
			this.toolElement.innerHTML = '';
			return;
		}
		this.toolElement.innerHTML =
			(moved && !readOnly ? `<button type="button" class="oi-plot-button oi-plot-keep" data-action="Keep" title="${t('Keep this view: write it into the block')}">${keepMark}<span>${t('Keep this view')}</span></button>` : '') +
			(moved ? `<button type="button" class="oi-plot-button" data-action="Reset" title="${t('Back to the block\'s view (double-click)')}" aria-label="${t('Reset the view')}">${resetMark}</button>` : '') +
			(readOnly ? '' : `<button type="button" class="oi-plot-button" data-action="View" title="${t('View: shape, units, grid, ranges')}" aria-label="${t('View')}">${viewMark}</button>`) +
			`<button type="button" class="oi-plot-button" data-action="ZoomIn" title="${t('Zoom in')}" aria-label="${t('Zoom in')}">${plusMark}</button>` +
			`<button type="button" class="oi-plot-button" data-action="ZoomOut" title="${t('Zoom out')}" aria-label="${t('Zoom out')}">${minusMark}</button>`;
	}

	private bindTool(): void {
		this.toolElement.addEventListener('pointerdown', (event) => event.stopPropagation());
		this.toolElement.addEventListener('click', (event) => {
			const action = (event.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action;
			if (!this.stage) return;
			if (action === 'Keep') {
				const kept = this.stage.keptView();
				this.context.note.transact(() => {
					for (const [name, value] of kept) this.context.setProperty(name, value);
				});
				// the block's view is now this one: nothing to step back to
				this.stage.resetView();
				this.settledView = undefined;
			} else if (action === 'Reset') {
				this.stage.resetView();
				this.viewSettled();
			} else if (action === 'View') this.viewMenu((event.target as Element).closest<HTMLElement>('[data-action]')!.getBoundingClientRect());
			else if (action === 'ZoomIn') this.stage.zoom(0.7);
			else if (action === 'ZoomOut') this.stage.zoom(1 / 0.7);
		});
	}
}

/** A part that is a number written there (`2`, `-1.5`): its value. */
function literalOf(node: import('@octaether/core-expression').ExpressionNode): number | undefined {
	if (node.kind === 'Number') return node.value;
	if (node.kind === 'Unary' && node.operator === '-' && node.operand.kind === 'Number') return -node.operand.value;
	return undefined;
}

/** An axis named after a column, with its unit and how it is combined: `Weight (kg)`, `Amount ($, sum by month)`. */
function axisName(info: { name: string; unit: string | undefined } | undefined, how: string | undefined): string | undefined {
	if (!info) return undefined;
	const unit = how?.startsWith('count') ? undefined : info.unit;
	const extra = [unit, how].filter(Boolean).join(', ');
	return extra ? `${info.name} (${extra})` : info.name;
}

/** How a data line is combined, in words: "sum by month", "average". */
function combineText(item: PlotItem, categorical: boolean): string | undefined {
	const group = textOf(item.style.get('Group'));
	const combine = textOf(item.style.get('Combine')) ?? (group || categorical ? 'Sum' : undefined);
	if (!combine) return undefined;
	return `${combine.toLowerCase()}${group ? ` by ${group.toLowerCase()}` : ''}`;
}

const shortMonth = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A value with its unit, to about four figures: `$12.50`, `72.4 kg`, `1,250`. */
export function withUnit(value: number, unit?: string): string {
	const currency = unit !== undefined && /^[$€£¥₹₩]$/.test(unit);
	const digit = Number.isInteger(value) ? 0 : currency ? 2 : Math.max(0, Math.min(4, 3 - Math.floor(Math.log10(Math.abs(value) || 1))));
	const text = Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: currency ? digit : 0, maximumFractionDigits: digit });
	const sign = value < 0 ? '−' : '';
	if (!unit) return sign + text;
	return currency ? `${sign}${unit}${text}` : `${sign}${text} ${unit}`;
}

/** Where a series' x is, in words: a category, a month (`Nov 2026`), a day, a number. */
function seriesXName(x: number, series: Series, group: string | undefined): string {
	if (series.categoryList) return series.categoryList[Math.round(x)] ?? '';
	if (!series.dateAxis) return numberLabel(x, 1e-9);
	const date = new Date(Math.round(x) * 86_400_000);
	if (group === 'Year') return String(date.getUTCFullYear());
	if (group === 'Month') return `${shortMonth[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
	if (group === 'Week') return tr`Week of ${dateLabel(x)}`;
	return dateLabel(x);
}

const shareText = (share: number): string => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;

export interface PieSlice {
	/** Name, value, and share, as the label shows them. */
	label: string;
	/** Where the label goes (just outside the slice), and on which side of it. */
	x: number;
	y: number;
	side: 'Above' | 'Below';
	color: string;
	/** The category (its color can be its own: `CategoryColor`). */
	name: string;
}

/**
 * A pie (or a donut, `Hole: 0.5`): a slice per category or period, with a legend of names, values, and
 * shares (beside it, or under it when narrow). Slices and legend rows carry `data-slice` to light up.
 */
export function pieSvg(item: PlotItem, series: Series, width: number, height: number, resolve: (color: string) => string, unit?: string, tagColor?: (name: string) => string | undefined, corner: { swatch: number; row: number } = { swatch: 4, row: 6 }): { svg: string; sliceList: PieSlice[] } {
	const group = textOf(item.style.get('Group'));
	const entryList = series.xList
		.map((x, index) => ({ name: seriesXName(x, series, group), value: series.yList[index]! }))
		.filter((entry) => Number.isFinite(entry.value) && entry.value > 0);
	const total = entryList.reduce((sum, entry) => sum + entry.value, 0);
	if (total <= 0) return { svg: `<svg class="oi-plot-svg" width="${width}" height="${height}"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" class="oi-plot-pie-empty">${t('Nothing to show')}</text></svg>`, sliceList: [] };
	const rowHeight = 20;
	const side = width > 420;
	const legendWidth = side ? Math.min(300, width * 0.45) : width;
	// under the pie when narrow: as many rows as fit in about a third of the height
	const bottomRow = side ? 0 : Math.min(entryList.length, Math.max(2, Math.floor((height * 0.38) / rowHeight)));
	const pieHeight = height - bottomRow * rowHeight - (bottomRow ? 8 : 0);
	const radius = Math.max(20, Math.min((side ? width - legendWidth : width) / 2, pieHeight / 2) - 14);
	const cx = side ? (width - legendWidth) / 2 : width / 2;
	const cy = pieHeight / 2;
	const holeValue = item.style.get('Hole');
	const hole = typeof holeValue === 'number' ? Math.max(0, Math.min(0.9, holeValue)) : textOf(item.style.get('Kind')) === 'Donut' ? 0.55 : 0;
	const point = (angle: number, r: number): string => `${(cx + r * Math.sin(angle)).toFixed(2)} ${(cy - r * Math.cos(angle)).toFixed(2)}`;
	const amount = (value: number): string => withUnit(value, unit);
	let angle = 0;
	let slice = '';
	let legend = '';
	const sliceList: PieSlice[] = [];
	const shownRow = side ? Math.min(entryList.length, Math.max(1, Math.floor((height - 16) / rowHeight))) : bottomRow;
	const legendTop = side ? Math.max(8, cy - (Math.min(shownRow, entryList.length) * rowHeight) / 2) : pieHeight + 8;
	const legendLeft = side ? width - legendWidth + 10 : 12;
	const legendRight = width - 10;
	entryList.forEach((entry, index) => {
		const share = entry.value / total;
		const next = angle + share * Math.PI * 2;
		const middle = (angle + next) / 2;
		// a slice's own color (the line's CategoryColor, then a tag's), else the next of the plot's colors
		const raw = resolve(categoryColorOf(item, entry.name) ?? tagColor?.(entry.name) ?? colorList[index % colorList.length]!);
		const color = escapeHtml(raw);
		const large = next - angle > Math.PI ? 1 : 0;
		// a lit slice moves out a little, along its middle
		const shift = `--oi-dx:${(5 * Math.sin(middle)).toFixed(1)}px;--oi-dy:${(-5 * Math.cos(middle)).toFixed(1)}px`;
		let shape: string;
		if (entryList.length === 1) shape = hole > 0 ? `<path d="M${point(0, radius)}A${radius} ${radius} 0 1 1 ${point(Math.PI, radius)}A${radius} ${radius} 0 1 1 ${point(0, radius)}ZM${point(0, radius * hole)}A${radius * hole} ${radius * hole} 0 1 0 ${point(Math.PI, radius * hole)}A${radius * hole} ${radius * hole} 0 1 0 ${point(0, radius * hole)}Z" fill-rule="evenodd" fill="${color}"/>` : `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${color}"/>`;
		else if (hole > 0) shape = `<path d="M${point(angle, radius)}A${radius} ${radius} 0 ${large} 1 ${point(next, radius)}L${point(next, radius * hole)}A${radius * hole} ${radius * hole} 0 ${large} 0 ${point(angle, radius * hole)}Z" fill="${color}" stroke="var(--oi-color-background)" stroke-width="1.5"/>`;
		else shape = `<path d="M${cx} ${cy}L${point(angle, radius)}A${radius} ${radius} 0 ${large} 1 ${point(next, radius)}Z" fill="${color}" stroke="var(--oi-color-background)" stroke-width="1.5"/>`;
		// the share on the slice when it is big enough (the legend always has it)
		let shareMark = '';
		if (share >= 0.06) {
			const at = radius * (hole > 0 ? (1 + hole) / 2 : 0.66);
			shareMark = `<text class="oi-plot-pie-share" x="${(cx + at * Math.sin(middle)).toFixed(1)}" y="${(cy - at * Math.cos(middle) + 4).toFixed(1)}" text-anchor="middle">${Math.round(share * 100)}%</text>`;
		}
		slice += `<g class="oi-plot-slice" data-slice="${index}" style="${shift}">${shape}${shareMark}</g>`;
		if (index < shownRow) {
			const y = legendTop + index * rowHeight + 14;
			const more = index === shownRow - 1 && entryList.length > shownRow;
			legend += more
				? `<text class="oi-plot-pie-value" x="${legendLeft}" y="${y}">and ${entryList.length - index} more</text>`
				: `<g class="oi-plot-pie-row" data-slice="${index}"><path class="oi-plot-pie-hit" d="${smoothRectPath(legendLeft - 4, y - 14, legendRight - legendLeft + 8, rowHeight, corner.row)}"/>` +
					`<path class="oi-plot-pie-swatch" data-swatch="${index}" d="${smoothRectPath(legendLeft, y - 10, 11, 11, corner.swatch)}" fill="${color}"><title>${t('Color')}</title></path>` +
					`<text class="oi-plot-pie-name" x="${legendLeft + 18}" y="${y}">${escapeHtml(entry.name)}</text>` +
					`<text class="oi-plot-pie-value" x="${legendRight - 48}" y="${y}" text-anchor="end">${escapeHtml(amount(entry.value))}</text>` +
					`<text class="oi-plot-pie-percent" x="${legendRight}" y="${y}" text-anchor="end">${shareText(share)}</text></g>`;
		}
		const lower = Math.cos(middle) < 0;
		sliceList.push({ label: `${entry.name} · ${amount(entry.value)} · ${shareText(share)}`, x: cx + (radius + 6) * Math.sin(middle), y: cy - (radius + 6) * Math.cos(middle), side: lower ? 'Below' : 'Above', color: raw, name: entry.name });
		angle = next;
	});
	if (hole > 0) slice += `<text class="oi-plot-pie-total" x="${cx}" y="${cy + 5}" text-anchor="middle">${escapeHtml(amount(total))}</text>`;
	return { svg: `<svg class="oi-plot-svg oi-plot-pie" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${t('Pie chart')}">${slice}${legend}</svg>`, sliceList };
}

function cssEscape(text: string): string {
	return text.replace(/["\\]/g, '\\$&');
}

/** The style map written back as text (for tests and the 3D view). */
export function styleText(style: PropertyMap): string {
	return style.size ? formatInline(style) : '';
}

export const plotRenderer: Renderer = {
	mount(frame, block, context): RenderHandle {
		installStyle('plot', plotStyle);
		const view = new PlotView(frame, block, context);
		return {
			update(next, nextContext) {
				view.update(next, nextContext);
				return 'Done';
			},
			anchor: (name, toward) => view.anchor(name, toward),
			theme: () => view.themeChanged(),
			destroy: () => view.destroy(),
		};
	},
};
