// Plot module: functions and data, like Desmos, written one per line. Curves, implicit curves and
// regions, polar and parametric curves, points, sliders, data from tables (lines, points, bars,
// areas, by period, with trend lines), and 3D surfaces, implicit surfaces, curves, and points.
// Interactive (drag, zoom, turn) or fixed. The drawing code loads when a plot first shows.
//
//   Plot {X: [-5, 5]}:
//   	y = a sin(x)
//   	a = 1 {Slider: [0, 5]}
//   Plot {Data: Gym log}:   (a table by its title; its columns by name)
//   	(Date, Weight) {Kind: Line, Trend: Linear}

import { type BlockTypeDefinition, type ModuleDefinition, escapeHtml, lazyRenderer, smoothRectPath, t } from '@octaether/core-sdk';

export { parsePlot, splitStyle } from './parse';


/** A small plot in the plot tokens, for the theme editor: its background, grid, axis, and a bar in each of Color 1 to 8. */
function plotTokenSample(): string {
	// three lines (the first colors, in turn) and a donut (all eight, slice by slice)
	const lineList = [
		[95, 70, 78, 48, 40],
		[105, 92, 60, 70, 58],
		[80, 85, 96, 88, 72],
	];
	const lineHtml = lineList
		.map((yList, index) => {
			const d = yList.map((y, at) => `${at ? 'L' : 'M'}${44 + at * 30} ${y}`).join('');
			return `<g data-token="Plot.Color${index + 1}" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="var(--oi-plot-color${index + 1})" stroke-width="2.5"/><path d="${d}" stroke="transparent" stroke-width="9"/></g>`;
		})
		.join('');
	const shareList = [0.22, 0.16, 0.14, 0.12, 0.11, 0.1, 0.08, 0.07];
	const cx = 226;
	const cy = 66;
	const outer = 40;
	const inner = 23;
	const point = (radius: number, turn: number): string => `${(cx + radius * Math.sin(turn * 2 * Math.PI)).toFixed(1)} ${(cy - radius * Math.cos(turn * 2 * Math.PI)).toFixed(1)}`;
	let turn = 0;
	const donut = shareList
		.map((share, index) => {
			const from = turn;
			turn += share;
			const large = share > 0.5 ? 1 : 0;
			return `<path data-token="Plot.Color${index + 1}" d="M${point(outer, from)}A${outer} ${outer} 0 ${large} 1 ${point(outer, turn)}L${point(inner, turn)}A${inner} ${inner} 0 ${large} 0 ${point(inner, from)}Z" fill="var(--oi-plot-color${index + 1})" stroke="var(--oi-plot-background)" stroke-width="1.5"/>`;
		})
		.join('');
	const grid = 'M44 30H164M44 60H164M44 90H164';
	const axis = 'M44 18V114H170';
	return (
		'<svg viewBox="0 0 280 140" role="img">' +
		`<path data-token="Plot.Background" d="${smoothRectPath(0.5, 0.5, 279, 139, 9)}" fill="var(--oi-plot-background)" stroke="var(--oi-color-border)"/>` +
		`<g data-token="Plot.Grid" fill="none"><path d="${grid}" stroke="var(--oi-plot-grid)" opacity="0.7"/><path d="${grid}" stroke="transparent" stroke-width="8"/></g>` +
		lineHtml +
		`<g data-token="Plot.Axis" fill="var(--oi-plot-axis)" font-size="10" text-anchor="end"><path d="${axis}" fill="none" stroke="var(--oi-plot-axis)" stroke-width="1.3"/><path d="${axis}" fill="none" stroke="transparent" stroke-width="8"/>` +
		[3, 2, 1].map((value, index) => `<text x="38" y="${33 + index * 30}">${value}</text>`).join('') +
		'</g>' +
		`<text data-token="Plot.Label" x="104" y="132" font-size="10.5" font-style="italic" text-anchor="middle" fill="var(--oi-plot-label)">${escapeHtml(t('Month'))}</text>` +
		// the value under the pointer, on the first line
		`<g data-token="Plot.Tooltip"><path d="${smoothRectPath(110, 20, 40, 19, 6)}" fill="var(--oi-plot-tooltip)" stroke="var(--oi-color-border)"/><text x="130" y="33.5" font-size="10.5" text-anchor="middle" fill="var(--oi-color-text)">2.4</text></g>` +
		donut +
		'</svg>' +
		barSample() +
		`<p class="plain" style="margin:8px 0 0;font-size:11.5px;color:var(--oi-color-text-muted)">${escapeHtml(t('Colors 1 to 8 go to lines and slices in turn. A bar chart’s colors are its own: right-click a bar for that bar’s color; the line’s dot gives the line one color, or a gradient by value.'))}</p>`
	);
}

/**
 * Under the plot: bars colored by value along the gradient (their ends in the bar corner), a legend's
 * keys (the dot corner), and the gradient itself, each a part to point at.
 */
function barSample(): string {
	const heightList = [0.42, 0.78, 0.58, 1, 0.66];
	const corner = 'min(var(--oi-plot-bar-radius, 6px), 8px)';
	const bar = heightList
		.map((height) => `<span style="width:15px;height:${Math.round(height * 46)}px;border-radius:${corner} ${corner} 0 0;background:var(--oi-plot-gradient) ${Math.round(height * 100)}% 0 / 2000% 100% no-repeat"></span>`)
		.join('');
	const key = [t('Rent'), t('Food'), t('Fun')]
		.map((name, index) => `<span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:min(var(--oi-plot-dot-radius, 4px), 50%);background:var(--oi-plot-color${index + 1})"></span>${escapeHtml(name)}</span>`)
		.join('');
	return (
		'<div style="display:flex;align-items:flex-end;gap:18px;margin-top:8px;padding:8px 10px;border:1px solid var(--oi-color-border);border-radius:var(--oi-radius-block, 8px);background:var(--oi-plot-background);font-size:11px;color:var(--oi-plot-label)">' +
		`<span data-token="Plot.BarRadius" style="display:flex;align-items:flex-end;gap:4px;height:46px;border-bottom:1.3px solid var(--oi-plot-axis)">${bar}</span>` +
		`<span data-token="Plot.DotRadius" style="display:flex;flex-direction:column;gap:3px">${key}</span>` +
		`<span data-token="Plot.Gradient" style="display:flex;flex-direction:column;gap:3px;margin-inline-start:auto"><span style="width:86px;height:10px;border-radius:min(var(--oi-plot-dot-radius, 4px), 5px);background:var(--oi-plot-gradient)"></span><span style="display:flex;justify-content:space-between"><span>${escapeHtml(t('Low'))}</span><span>${escapeHtml(t('High'))}</span></span></span>` +
		'</div>'
	);
}

const plotType: BlockTypeDefinition = {
	name: 'Plot',
	// a Math block let go on it (or a line dragged out of another plot): its equation is a line of this one
	join: (body, dropped) => {
		if (dropped.type !== 'Math') return undefined;
		const lineList = dropped.body.split('\n').map((line) => line.trim()).filter((line) => line !== '');
		return lineList.length === 0 ? undefined : [...(body.trim() === '' ? [] : [body.trimEnd()]), ...lineList].join('\n');
	},
	// its parts a theme's CSS may name (Hook 1)
	hookList: [
		{ selector: '.oi-plot-frame', explain: 'The plot’s drawing' },
		{ selector: '.oi-plot-grid', explain: 'The grid lines' },
		{ selector: '.oi-plot-axis', explain: 'An axis' },
		{ selector: '.oi-plot-label', explain: 'A label on the drawing' },
	],
	content: 'Raw',
	// a theme can redraw plots: their background, grid, axes, and the colors lines take in turn
	token: {
		'Plot.Background': { Light: 'var(--oi-color-background)', Dark: 'var(--oi-color-background)', title: 'Background' },
		'Plot.Grid': { Light: 'var(--oi-color-border)', Dark: 'var(--oi-color-border)', title: 'Grid' },
		'Plot.Axis': { Light: 'var(--oi-color-text-muted)', Dark: 'var(--oi-color-text-muted)', title: 'Axis and number' },
		'Plot.Label': { Light: 'var(--oi-color-text)', Dark: 'var(--oi-color-text)', title: 'Axis name' },
		'Plot.Tooltip': { Light: 'var(--oi-color-surface1)', Dark: 'var(--oi-color-surface1)', title: 'Value under the pointer' },
		'Plot.Color1': { Light: 'var(--oi-color-accent)', Dark: 'var(--oi-color-accent)', title: 'Color 1' },
		'Plot.Color2': { Light: '#c0643c', Dark: '#e08a63', title: 'Color 2' },
		'Plot.Color3': { Light: '#3d8a7a', Dark: '#5fb3a1', title: 'Color 3' },
		'Plot.Color4': { Light: '#7a8a35', Dark: '#a8b85a', title: 'Color 4' },
		'Plot.Color5': { Light: '#b5546a', Dark: '#d9798e', title: 'Color 5' },
		'Plot.Color6': { Light: '#8a5a3c', Dark: '#c08a66', title: 'Color 6' },
		'Plot.Color7': { Light: '#5f8a5f', Dark: '#86b486', title: 'Color 7' },
		'Plot.Color8': { Light: '#a08a5a', Dark: '#c9b383', title: 'Color 8' },
		// what a field's arrows (by strength) and a surface (by height) are colored along, until a line has its own:
		// the theme's gradient (Color part) until set here
		'Plot.Gradient': { Light: 'var(--oi-color-gradient)', Dark: 'var(--oi-color-gradient)', title: 'Gradient' },
		// corners: the dots of the list and the legend's keys, and a bar's end (each its kind of corner until set)
		'Plot.DotRadius': { Light: 'var(--oi-radius-inline)', Dark: 'var(--oi-radius-inline)', title: 'Dot and legend key' },
		'Plot.BarRadius': { Light: 'var(--oi-radius-control)', Dark: 'var(--oi-radius-control)', title: 'Bar end' },
	},
	tokenSample: plotTokenSample,
	guide: () => import('./guide').then((module) => module.plotGuide),
	render: lazyRenderer(() => import('./view').then((module) => module.plotRenderer)),
	edit: { kind: 'SourcePreview' },
	templateList: [
		{ title: 'Plot', icon: '∿', source: 'Plot:\n\ty = a sin(x)\n\ta = 1 {Slider: [0, 3]}', keywordList: ['plot', 'graph', 'function', 'desmos', 'curve', 'chart'], explain: 'Functions you can zoom and move, with sliders' },
		{
			title: 'Plot of a table',
			icon: '∿',
			source: 'Plot {Data: Gym log}:\n\t(Date, Weight) {Kind: Line, Trend: Linear}',
			keywordList: ['chart', 'data', 'table', 'line chart', 'trend', 'graph'],
			explain: 'A line through the columns of a table, found by its title (Gym log)',
		},
		{
			title: 'Bar chart',
			icon: '▮',
			source: 'Plot {Data: Spending}:\n\t(Category, Amount) {Kind: Bar, Combine: Sum}',
			keywordList: ['bar', 'chart', 'histogram', 'category', 'expense'],
			explain: 'Totals by category from a table titled Spending',
		},
		{ title: 'Pie chart', icon: '◔', source: 'Plot {Data: Spending}:\n\t(Category, Amount) {Kind: Pie}', keywordList: ['pie', 'donut', 'share', 'chart', 'category'], explain: 'Shares by category from a table titled Spending; Kind: Donut for a ring' },
		{ title: '3D surface', icon: '◬', source: 'Plot {X: [-3, 3], Y: [-3, 3]}:\n\tz = sin(x) cos(y)', keywordList: ['3d', 'surface', 'plot', 'graph', 'space'], explain: 'A surface you can turn' },
		{ title: 'Implicit curve', icon: '◯', source: 'Plot:\n\tx^2 + y^2 = 4\n\ty < x {Opacity: 0.15}', keywordList: ['implicit', 'circle', 'inequality', 'region'], explain: 'Equations and regions in x and y' },
	],
	plainText: (block) => block.body,
};

/** What keys do on a plot you clicked (Plot.* in Setting → Hotkey). */
const plotCommandList = [
	{ id: 'Plot.PanLeft', title: 'Plot: move the view left', key: ['ArrowLeft'] },
	{ id: 'Plot.PanRight', title: 'Plot: move the view right', key: ['ArrowRight'] },
	{ id: 'Plot.PanUp', title: 'Plot: move the view up', key: ['ArrowUp'] },
	{ id: 'Plot.PanDown', title: 'Plot: move the view down', key: ['ArrowDown'] },
	{ id: 'Plot.ZoomIn', title: 'Plot: zoom in', key: ['=', 'Shift+='] },
	{ id: 'Plot.ZoomOut', title: 'Plot: zoom out', key: ['-'] },
	{ id: 'Plot.ResetView', title: 'Plot: back to its own view', key: ['0'] },
	{ id: 'Plot.EqualScale', title: 'Plot: equal units on both axes, or each its own', key: ['E'] },
];

export const plotModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Plot',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.4.0',
	title: 'Plot',
	explain:
		'Graphs like Desmos, one line each: y = f(x), x² + y² = 4, y < x, r = 1 + cos(θ), (cos t, sin t), points, sliders for numbers, and data from tables (lines, points, bars, areas, totals by month, trend lines). In 3D: z = f(x, y), implicit surfaces, curves, and points. Drag, zoom, and turn them, or fix the view.',
	use: ['TableData'],
	activate(host) {
		// keys for the plot you clicked, yours to change in Setting → Hotkey (they act only on a plot)
		const cleanupList = plotCommandList.map((command) =>
			host.registerCommand({
				id: command.id,
				title: command.title,
				key: command.key,
				when: 'Plot',
				run: () => void import('./view').then((module) => module.focusedPlot?.runCommand(command.id)),
			}),
		);
		return () => {
			for (const cleanup of cleanupList) cleanup();
		};
	},
	settingList: [
		{ id: 'Plot.Interactive', title: 'Interactive plots', type: 'Toggle', default: true, explain: 'Plots can be dragged, zoomed, and turned unless they say Interactive: False. Off: every plot shows exactly its X and Y.' },
		{ id: 'Plot.Height', title: 'Height', type: 'Choice', choiceList: ['14em', '20em', '26em', '32em'], default: '20em', explain: 'How tall a plot is, unless it says Height.' },
	],
	blockTypeList: [plotType],
};
