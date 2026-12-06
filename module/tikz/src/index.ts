import { type BlockTypeDefinition, type ModuleDefinition, lazyCode, lazyRenderer } from '@octaether/core-sdk';

/** What draws (view.ts): loaded the first time a TikZ block is drawn, or when the page is idle. */
const view = lazyCode(() => import('./view'));

/** Waits for what draws (view.ts): for tests, and whatever needs a TikZ block drawn at once. */
export function tikzReady(): Promise<unknown> {
	return view.load();
}

export { evaluate } from './expression';
export { renderDiagram } from './render';
export { parseTikz, tikzColor, type Diagram, type DiagramNode, type DiagramPath } from './tikz';

const tikzStyle = `
.oi-tikz { overflow-x: auto; overflow-y: hidden; padding: 0.2em 0; }
.oi-tikz-scene { position: relative; margin: 0 auto; }
.oi-tikz-svg { position: absolute; inset: 0; overflow: visible; color: inherit; }
.oi-tikz-label { position: absolute; white-space: nowrap; }
.oi-tikz-label-text { font-size: 0.95em; line-height: 1.3; }
.oi-tikz-problem { font-size: 0.8em; color: var(--oi-color-danger); margin-top: 2px; }
.oi-frame:not([data-oi-editing]) .oi-tikz-svg [data-oi-s]:hover { filter: drop-shadow(0 0 2.5px var(--oi-hover, color-mix(in srgb, var(--oi-color-accent) 45%, transparent))); cursor: text; }
.oi-read-only .oi-tikz-svg [data-oi-s]:hover { filter: none; cursor: auto; }
`;

const tikzBlockType: BlockTypeDefinition = {
	name: 'TikZ',
	textBody: true,
	emptyName: true,
	content: 'Raw',
	guide: () => import('./guide').then((module) => module.tikzGuide),
	render: lazyRenderer(
		() => view.load().then((module) => ({ mount: module.mountTikz })),
		'',
		() => {
			const module = view.now();
			return module && { mount: module.mountTikz };
		},
	),
	edit: { kind: 'SourcePreview' },
	templateList: [
		{
			title: 'Graph of a function (TikZ)',
			explain: 'Drawn from TikZ code. For a graph you can zoom and move, with sliders, use Plot',
			icon: '∿',
			source: 'TikZ:\n\t\\draw[->] (-3.2,0) -- (3.4,0) node[right] {$x$};\n\t\\draw[->] (0,-1.4) -- (0,1.6) node[above] {$y$};\n\t\\draw[thick, Accent, domain=-3:3, samples=80] plot (\\x, {sin(\\x r)});\n\t\\node[Accent] at (2,1.2) {$\\sin x$};',
			keywordList: ['tikz', 'plot', 'function', 'graph', 'axis'],
		},
		{
			title: 'Diagram (TikZ)',
			explain: 'Nodes and arrows, drawn from TikZ code',
			icon: '◇',
			source: 'TikZ:\n\t\\node[draw, circle] (a) at (0,0) {A};\n\t\\node[draw, circle] (b) at (2.5,0) {B};\n\t\\draw[->, thick] (a) -- (b) node[midway, above] {$f$};',
			keywordList: ['tikz', 'graph', 'node', 'arrow', 'commutative'],
		},
		{
			title: 'Geometry (TikZ)',
			explain: 'A triangle with an angle, drawn from TikZ code',
			icon: '△',
			source: 'TikZ:\n\t\\draw[thick] (0,0) coordinate (A) -- (4,0) coordinate (B) -- (1,2.5) coordinate (C) -- cycle;\n\t\\node[below left] at (A) {$A$};\n\t\\node[below right] at (B) {$B$};\n\t\\node[above] at (C) {$C$};\n\t\\draw (0.6,0) arc (0:68:0.6);',
			keywordList: ['tikz', 'triangle', 'geometry', 'angle'],
		},
	],
	style: tikzStyle,
	plainText: (block) => block.body,
};

/** Notes from before the module was named TikZ say `Diagram:`; those blocks still draw, the same way. */
const legacyBlockType: BlockTypeDefinition = { ...tikzBlockType, name: 'Diagram', templateList: [], guide: undefined, style: undefined };

export const tikzModule: ModuleDefinition = {
	kind: 'Module',
	name: 'TikZ',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.2.0',
	title: 'TikZ',
	explain:
		'Drawings in a TikZ subset: \\draw, \\fill, \\node, \\coordinate, \\foreach, plots of functions, arrows, arcs, circles, grids, and to[out,in] curves. Our own parser and renderer; labels can hold $math$.',
	settingList: [
		{ id: 'TikZ.Scale', title: 'Size', type: 'Choice', choiceList: ['75%', '100%', '125%', '150%'], default: '100%', explain: 'How big 1 cm of a drawing is on screen. Labels keep the text size.' },
		{ id: 'TikZ.ShowProblem', title: 'Show mistakes', type: 'Toggle', default: true, explain: 'Explains unknown commands under the drawing (the block is outlined either way).' },
	],
	blockTypeList: [tikzBlockType, legacyBlockType],
	activate() {
		// fetched when the page is idle, so a drawing never waits for it
		view.soon();
	},
};
