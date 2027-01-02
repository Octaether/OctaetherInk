import { type BlockTypeDefinition, type HostContext, type InlineContext, type ModuleDefinition, type RenderContext, type ResolvedBlock, type SettingDefinition, escapeHtml } from '@octaether/core-sdk';
import { type MacroScope, type MathProblem, defineMacro, expandMacro, tokenize } from './parse';
import { Parser } from './parser';
import { toMathML } from './mathml';
// LaTeX's own math font (GUST Font License, font/LICENSE-latin-modern-math.txt): its roots join their bars
// cleanly in every browser; fetched only when math is drawn, and a copy installed on the device comes first
import mathFontUrl from './font/latin-modern-math.woff2?url';

export * from './parse';
export { Parser } from './parser';
export { toMathML } from './mathml';
export { unicodeCommandMap } from './symbol';
// typing math (the \ list, shortcuts, Tab and Enter): `@octaether/module-math/typing`, loaded on first use

/** Built-in conveniences; a block or note can redefine them. */
export const builtInMacroScope: MacroScope = new Map();
defineMacro(builtInMacroScope, String.raw`\newcommand{\R}{\mathbb{R}}\newcommand{\N}{\mathbb{N}}\newcommand{\Z}{\mathbb{Z}}\newcommand{\Q}{\mathbb{Q}}\newcommand{\C}{\mathbb{C}}`);

export interface RenderMathOption {
	display: boolean;
	/** Added to every source span (inline math inside a paragraph). */
	offset?: number;
	macroScope?: MacroScope;
	/** Where ^ and _ go (the block's Limit): Auto, Above, or Side. */
	limit?: 'Auto' | 'Above' | 'Side';
	/** Where big operators' scripts go by default here (placeOf); not given: as TeX. */
	place?: { sum: 'Above' | 'Side'; integral: 'Above' | 'Side' };
	resolveColor(value: string): string | undefined;
}

/** The settings and theme tokens for where big operators' scripts go, by kind and place, and TeX's own choice. */
export const limitChoiceList = [
	{ id: 'Math.LimitBlock', title: '∑ ∏ lim in a block', fallback: 'Above' },
	{ id: 'Math.LimitInline', title: '∑ ∏ lim in a sentence', fallback: 'Side' },
	{ id: 'Math.IntegralBlock', title: '∫ ∮ in a block', fallback: 'Side' },
	{ id: 'Math.IntegralInline', title: '∫ ∮ in a sentence', fallback: 'Side' },
] as const;

/**
 * Where big operators' scripts go in a block (`display`) or a sentence: your setting when you chose one,
 * else the theme's (a note's own theme too), else TeX's. A block's Limit and `^^`/`__` come over this.
 */
export function placeOf(context: InlineContext, display: boolean): NonNullable<RenderMathOption['place']> {
	const pick = (id: string, fallback: 'Above' | 'Side'): 'Above' | 'Side' => {
		const own = context.setting(id);
		if (own === 'Above' || own === 'Side') return own;
		const themed = context.theme.token[id];
		return themed === 'Above' || themed === 'Side' ? themed : fallback;
	};
	return display ? { sum: pick('Math.LimitBlock', 'Above'), integral: pick('Math.IntegralBlock', 'Side') } : { sum: pick('Math.LimitInline', 'Side'), integral: pick('Math.IntegralInline', 'Side') };
}

export interface RenderMathResult {
	mathml: string;
	problemList: MathProblem[];
}

/** TeX → MathML. Block-level \newcommand stays local to this call. */
export function renderMath(source: string, option: RenderMathOption): RenderMathResult {
	const problemList: MathProblem[] = [];
	const scope: MacroScope = new Map(option.macroScope ?? builtInMacroScope);
	const tokenList = expandMacro(tokenize(source, option.offset ?? 0), scope, problemList);
	const root = new Parser(tokenList, problemList).parseDocument();
	return { mathml: toMathML(root, { display: option.display, limit: option.limit, ...(option.place ? { place: option.place } : {}), resolveColor: option.resolveColor }), problemList };
}

const mathStyle = `
@font-face { font-family: "Latin Modern Math"; src: local("Latin Modern Math"), local("LatinModernMath-Regular"), url("${mathFontUrl}") format("woff2"); font-display: swap; }
.oi-note { counter-reset: oi-equation; }
.oi-math { font-family: var(--oi-font-math); color: var(--oi-math-text, inherit); }
/* math in a line: its letters as tall as the text's (a math font's small x-height read a size smaller beside Helvetica) */
math.oi-math:not([display="block"]) { font-size-adjust: ex-height 0.52; }
/* a root's bar a little higher over what is under it: nested roots in a sentence or a fraction (the font's tight gap)
   otherwise draw their bars a pixel apart at text size, and they run together into one thick bar */
.oi-math :is(msqrt, mroot) > :first-child { padding-top: 0.07em; }
/* a line over or under a group (overline, underline): a rule as wide as it */
.oi-overline { border-top: 0.06em solid currentColor; padding-top: 0.08em; }
.oi-underline { border-bottom: 0.06em solid currentColor; padding-bottom: 0.08em; }
/* the wrapper scrolls a wide equation: WebKit sizes <math display="block"> to its content */
.oi-math-display { overflow-x: auto; overflow-y: hidden; padding: 0.1em 0; }
.oi-math-display > math { margin: 0.2em 0; }
.oi-math :is(mi, mn, mo, mtext)[data-oi-s] { border-radius: var(--oi-radius-inline, 4px); }
.oi-frame:not([data-oi-editing]) .oi-math :is(mi, mn, mo, mtext)[data-oi-s]:hover { background: var(--oi-hover, color-mix(in srgb, var(--oi-color-accent) 30%, transparent)); border-radius: var(--oi-radius-inline, 4px); cursor: text; }
.oi-read-only .oi-frame .oi-math :is(mi, mn, mo, mtext)[data-oi-s]:hover { background: none; cursor: auto; }
/* a theme whose hover is a caret: the app draws a bar where a click lands, as in text, and nothing is lit */
:root[data-oi-hover="Caret"] .oi-frame .oi-math :is(mi, mn, mo, mtext)[data-oi-s]:hover { background: none; }
.oi-math-error { color: var(--oi-color-danger); }
.oi-math-problem { font-size: 0.8em; color: var(--oi-color-danger); margin-top: 2px; }
.oi-math-numbered { counter-increment: oi-equation; display: flex; align-items: center; gap: 1em; }
.oi-math-numbered > .oi-math-display { flex: 1; min-width: 0; }
.oi-math-numbered::after { content: "(" counter(oi-equation) ")"; color: var(--oi-color-text-muted); }
/* Setting → Math → Shortcut */
.oi-shortcut { position: relative; display: flex; flex-direction: column; gap: 8px; width: 100%; }
.oi-shortcut-bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.oi-shortcut-bar button, .oi-shortcut-import button, .oi-shortcut-reset { border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); color: var(--oi-color-text); padding: 4px 10px; font: inherit; font-size: 12.5px; cursor: pointer; }
.oi-shortcut-bar button:hover, .oi-shortcut-reset:hover { background: var(--oi-color-surface2); }
.oi-shortcut-search { flex: 1; min-width: 10em; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); color: var(--oi-color-text); padding: 5px 9px; font: inherit; font-size: 13px; outline: none; }
.oi-shortcut-explain { margin: 0; padding-inline-start: 1.2em; color: var(--oi-color-text-muted); font-size: 12px; line-height: 1.5; }
.oi-shortcut-import { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 10px; border-radius: var(--oi-radius-card, 8px); background: var(--oi-color-surface1); font-size: 13px; }
.oi-shortcut-group { border-top: 1px solid var(--oi-color-border); padding-top: 4px; }
.oi-shortcut-group > summary { display: flex; align-items: center; gap: 4px; cursor: pointer; font-weight: 600; font-size: 13px; padding: 4px 0; }
.oi-shortcut-group > summary::before { content: '▸'; order: 1; color: var(--oi-color-text-muted); font-size: 11px; width: 1em; text-align: center; }
/* the heading under the pointer lights its arrow (it opens and closes); the dots light only under the pointer themselves */
.oi-shortcut-group > summary:hover::before { color: var(--oi-color-text); }
.oi-shortcut-group > summary > * { order: 2; }
.oi-shortcut-group > summary > .oi-shortcut-grip { order: 0; }
.oi-shortcut-group[open] > summary::before { content: '▾'; }
.oi-shortcut-group > summary::-webkit-details-marker { display: none; }
.oi-shortcut-group > summary small { color: var(--oi-color-text-muted); font-weight: 400; margin-inline-start: 4px; }
/* a group's Rename and ×, shown while the pointer is on its heading */
.oi-shortcut-group-tool { display: flex; gap: 2px; margin-inline-start: auto; opacity: 0; }
.oi-shortcut-group > summary:hover .oi-shortcut-group-tool, .oi-shortcut-group > summary:focus-within .oi-shortcut-group-tool { opacity: 1; }
.oi-shortcut-group-tool button { border: none; background: none; color: var(--oi-color-text-muted); cursor: pointer; font: inherit; font-weight: 400; font-size: 12px; padding: 1px 6px; border-radius: var(--oi-radius-control, 6px); }
.oi-shortcut-group-tool button:hover { background: var(--oi-color-surface2); color: var(--oi-color-text); }
.oi-shortcut-group-rename { border: 1px solid var(--oi-color-accent); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); color: var(--oi-color-text); padding: 2px 6px; font: inherit; outline: none; }
/* ⋮⋮: drag a row into another group, or a group up or down */
.oi-shortcut-grip { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 18px; color: var(--oi-color-text-muted); cursor: grab; user-select: none; opacity: 0.45; touch-action: none; border-radius: var(--oi-radius-control, 6px); }
.oi-shortcut-row:hover .oi-shortcut-grip, .oi-shortcut-grip:hover { opacity: 1; }
.oi-shortcut-grip:hover { background: var(--oi-color-surface2); color: var(--oi-color-text); }
.oi-shortcut-row.dragging, .oi-shortcut-group.dragging { opacity: 0.45; }
.oi-shortcut-group.oi-shortcut-drop { border-radius: var(--oi-radius-card, 8px); background: color-mix(in srgb, var(--oi-color-accent) 10%, transparent); box-shadow: inset 0 0 0 1px var(--oi-color-accent); }
/* a copy of what is dragged follows the pointer */
.oi-shortcut-ghost { position: fixed; top: 0; left: 0; z-index: 1000; pointer-events: none; box-sizing: border-box; padding: 4px 10px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); background: var(--oi-color-background); color: var(--oi-color-text); box-shadow: 0 6px 20px rgb(0 0 0 / 0.14); opacity: 0.95; }
.oi-shortcut-ghost .oi-shortcut-group { border: none; padding: 0; }
.oi-shortcut-ghost .oi-shortcut-group-tool { display: none; }
.oi-shortcut-drop-line { position: absolute; left: 0; right: 0; height: 2px; border-radius: 1px; background: var(--oi-color-accent); pointer-events: none; }
.oi-shortcut-row { display: grid; grid-template-columns: auto auto minmax(6em, 13em) auto minmax(6em, 1fr) minmax(2.5em, 6em) auto auto auto; gap: 6px; align-items: center; padding: 2px 0; }
.oi-shortcut-row-removed { grid-template-columns: minmax(6em, 13em) auto minmax(2.5em, 1fr) auto; }
.oi-shortcut-row-removed code { font-family: var(--oi-font-code); font-size: 12.5px; color: var(--oi-color-text-muted); }
.oi-shortcut-row.off > :not(.oi-shortcut-on, .oi-shortcut-grip) { opacity: 0.5; }
.oi-shortcut-row input:not([type]), .oi-shortcut-row select { min-width: 0; border: 1px solid transparent; border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); color: var(--oi-color-text); padding: 3px 6px; font-family: var(--oi-font-code); font-size: 12.5px; outline: none; }
.oi-shortcut-row input:not([type]):focus, .oi-shortcut-row select:focus { border-color: var(--oi-color-accent); }
.oi-shortcut-row[data-own] .oi-shortcut-becomes { border-color: color-mix(in srgb, var(--oi-color-accent) 45%, transparent); }
.oi-shortcut-arrow { color: var(--oi-color-text-muted); }
.oi-shortcut-preview { font-family: var(--oi-font-math); font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
/* a row just added: under the bar, where Add was pressed, with its group to choose */
.oi-shortcut-fresh { padding: 6px 8px; border-radius: var(--oi-radius-card, 8px); background: color-mix(in srgb, var(--oi-color-accent) 8%, transparent); }
.oi-shortcut-fresh .oi-shortcut-row { grid-template-columns: auto auto minmax(5em, 11em) auto minmax(5em, 1fr) minmax(2em, 4em) auto auto auto auto; }
.oi-shortcut-fresh .oi-shortcut-row select { min-width: max-content; }
.oi-shortcut-add { display: block; margin: 2px 0 4px; border: none; background: none; color: var(--oi-color-text-muted); cursor: pointer; font: inherit; font-size: 12.5px; padding: 2px 6px; border-radius: var(--oi-radius-control, 6px); }
@media (max-width: 640px) {
	.oi-shortcut-bar button, .oi-shortcut-import button, .oi-shortcut-reset, .oi-shortcut-search { min-height: 36px; }
	.oi-shortcut-search { flex-basis: 100%; }
	.oi-shortcut-group > summary { min-height: 36px; }
	.oi-shortcut-group-tool { opacity: 1; }
	.oi-shortcut-group-tool button { min-width: 34px; min-height: 34px; }
	.oi-shortcut-row { padding: 4px 0; }
	.oi-shortcut-row :is(input:not([type]), select) { min-height: 34px; }
	.oi-shortcut-on { width: 20px; height: 20px; }
	.oi-shortcut-remove { min-width: 32px; min-height: 34px; }
	.oi-shortcut-add { min-height: 34px; padding-inline: 10px; }
}
.oi-shortcut-add:hover { background: var(--oi-color-surface2); color: var(--oi-color-text); }
.oi-shortcut-remove { border: none; background: none; color: var(--oi-color-text-muted); cursor: pointer; font-size: 15px; padding: 0 6px; border-radius: var(--oi-radius-control, 6px); }
.oi-shortcut-remove:hover { background: var(--oi-color-surface2); color: var(--oi-color-text); }
.oi-shortcut-empty { margin: 4px 0; color: var(--oi-color-text-muted); font-size: 12.5px; }
@media (max-width: 560px) { .oi-shortcut-row, .oi-shortcut-fresh .oi-shortcut-row { grid-template-columns: auto auto 1fr 1fr auto auto auto; } .oi-shortcut-row-removed { grid-template-columns: 1fr auto; } .oi-shortcut-preview, .oi-shortcut-arrow { display: none; } .oi-shortcut-group-tool { opacity: 1; } }
`;

const fontMap: Readonly<Record<string, string>> = {
	'STIX Two Math': "'STIX Two Math', math",
	'Latin Modern Math': "'Latin Modern Math', math",
	'Cambria Math': "'Cambria Math', math",
	'Noto Sans Math': "'Noto Sans Math', math",
};

/** A block's `Limit` (Above, Side), Auto otherwise. */
function limitOf(value: unknown): RenderMathOption['limit'] {
	return value === 'Above' || value === 'Side' ? value : 'Auto';
}

function draw(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): void {
	const { mathml, problemList } = renderMath(block.body, { display: true, limit: limitOf(block.property.get('Limit')), place: placeOf(context, true), resolveColor: context.resolveColor });
	const showError = context.setting('Math.ShowError') !== false;
	const problemText =
		problemList.length && showError
			? `<div class="oi-math-problem" data-oi-problem>${escapeHtml(problemList.map((problem) => problem.message).join(' · '))}</div>`
			: problemList.length
				? '<span data-oi-problem hidden></span>'
				: '';
	frame.innerHTML = `<div class="oi-math-display">${mathml}</div>${problemText}`;
	const numbering = context.setting('Math.Numbering') ?? 'Numbered';
	frame.classList.toggle('oi-math-numbered', numbering === 'All' || (numbering === 'Numbered' && block.property.get('Numbered') === true));
	const font = context.setting('Math.Font');
	if (typeof font === 'string' && fontMap[font]) frame.style.setProperty('--oi-font-math', fontMap[font]);
	else frame.style.removeProperty('--oi-font-math');
	// Latin Modern sets an accent into a short letter's top: lifted; the others place it themselves
	if (typeof font === 'string' && fontMap[font] && font !== 'Latin Modern Math') frame.style.setProperty('--oi-math-accent-lift', '0');
	else frame.style.removeProperty('--oi-math-accent-lift');
}

const mathBlockType: BlockTypeDefinition = {
	name: 'Math',
	textBody: true,
	emptyName: true,
	// a theme can color equations apart from the text around them
	token: { 'Math.Text': { Light: 'inherit', Dark: 'inherit', title: 'Equation' } },
	tokenSample: () => `<div data-token="Math.Text" style="font:italic 22px var(--oi-font-math);text-align:center;padding:14px;color:var(--oi-math-text, var(--oi-color-text))">e<sup style="font-size:0.6em">iπ</sup> + 1 = 0</div>`,
	content: 'Raw',
	guide: () => import('./guide').then((module) => module.mathGuide),
	// $$x^2$$ on one line, or $$ … $$ around several, as in Obsidian
	aliasList: [{ marker: '$$', opening: 'Body' }],
	render: {
		mount(frame, block, context) {
			draw(frame, block, context);
			let shown = { block, context };
			return {
				update(next, nextContext) {
					shown = { block: next, context: nextContext };
					draw(frame, next, nextContext);
					return 'Done';
				},
				// another theme may place big operators' scripts elsewhere
				theme(theme) {
					shown = { ...shown, context: { ...shown.context, theme } };
					draw(frame, shown.block, shown.context);
				},
			};
		},
	},
	edit: { kind: 'SourcePreview' },
	inline: {
		render(content, property, context, offset) {
			// `Display: True` (a plot's lines): drawn as a block draws it (full-size fractions, limits as a block's), in the line
			if (property.get('Display') === true) {
				const { mathml } = renderMath(content, { display: true, offset, limit: limitOf(property.get('Limit')), place: placeOf(context, true), resolveColor: context.resolveColor });
				return mathml.replace(/^<math class="oi-math" display="block">/, '<math class="oi-math" displaystyle="true">');
			}
			return renderMath(content, { display: false, offset, limit: limitOf(property.get('Limit')), place: placeOf(context, false), resolveColor: context.resolveColor }).mathml;
		},
	},
	templateList: [{ title: 'Math', icon: '∑', source: 'Math:', keywordList: ['equation', 'latex', 'tex', 'formula'], explain: 'Display math in TeX; in a sentence write {Math: …}' }],
	style: mathStyle,
	plainText: (block) => block.body,
};

/** The app, while the module is on: its Shortcut page reads and changes its settings through it. */
let hostContext: HostContext | undefined;
/** The shortcut page's code, once loaded (it loads when the page first opens). */
let shortcutSettingModule: typeof import('./shortcut-setting') | undefined;

export const mathModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Math',
	publisher: 'Octaether',
	activate(context) {
		hostContext = context;
		return () => {
			if (hostContext === context) hostContext = undefined;
		};
	},
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	// the \ list, symbols, and shortcuts in every field math is typed in (loaded when one first takes the focus)
	typing: { kindList: ['Math', 'Plot', 'Text', 'Note'], load: (context) => import('./typing-add-on').then((module) => module.mathTyping(context)) },
	version: '1.4.0',
	title: 'Math',
	explain:
		'Math blocks ("Math:", or $$ … $$ as in Obsidian) and inline math ({Math: …}), written in TeX. Our own parser and macro engine turn it into MathML that the browser lays out, so colors, fonts, and themes follow the rest of the note, and clicking any rendered piece jumps to that exact spot in the source.',
	settingList: [
		{
			id: 'Math.Font',
			title: 'Math font',
			type: 'Choice',
			choiceList: ['Default', 'STIX Two Math', 'Latin Modern Math', 'Cambria Math', 'Noto Sans Math'],
			default: 'Default',
			explain: 'The font for equations. Default is Latin Modern Math, the font of LaTeX, which comes with the app.',
		},
		{
			id: 'Math.Numbering',
			title: 'Equation numbers',
			type: 'Choice',
			choiceList: ['Numbered', 'All', 'None'],
			default: 'Numbered',
			explain: 'Numbered: only blocks with {Numbered: True} get a number. All: every math block is numbered. None: no numbers.',
		},
		{ id: 'Math.ShowError', title: 'Show mistakes', type: 'Toggle', default: true, explain: 'Explains what’s wrong under an equation that has a mistake (the block is outlined either way).' },
		{
			id: 'Math.SymbolMenu',
			title: 'Symbol list',
			type: 'Toggle',
			default: true,
			explain: 'Typing \\ in math (a Math block, {Math: …}, a plot’s line) shows the symbols and structures to pick from, narrowed as you type its name.',
		},
		{
			id: 'Math.Shortcut',
			title: 'Shortcut',
			type: 'Custom',
			default: [],
			explain: 'Words that become math as you type them: symbols by their names, derivatives, accents, matrices, and words of your own.',
			mount(element) {
				let dispose: (() => void) | undefined;
				let gone = false;
				// once loaded, the page is drawn at once: drawn again after Ctrl+Z, it never stands empty for a moment
				if (shortcutSettingModule && hostContext) {
					dispose = shortcutSettingModule.mountShortcutSetting(element, hostContext);
					return () => dispose?.();
				}
				void import('./shortcut-setting').then((module) => {
					shortcutSettingModule = module;
					if (!gone && hostContext) dispose = module.mountShortcutSetting(element, hostContext);
				});
				return () => {
					gone = true;
					dispose?.();
				};
			},
		},
		// where big operators' scripts go: Theme follows the theme (Type part), Above or Side is yours over it
		...limitChoiceList.map(
			(choice): SettingDefinition => ({
				id: choice.id,
				title: choice.title,
				type: 'Choice',
				choiceList: ['Theme', 'Above', 'Side'],
				default: 'Theme',
				explain: 'Where the limits go: Above stacks them over and under the symbol, Side puts them beside it. Theme follows the theme. A block’s Limit and ^^ or __ on one symbol come first.',
			}),
		),
	],
	blockTypeList: [mathBlockType],
};
