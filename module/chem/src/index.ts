import { type BlockTypeDefinition, type ModuleDefinition, type PageAccess, escapeHtml, lazyCode, lazyRenderer, pageExtension } from '@octaether/core-sdk';
import { openBoardTool, registerBoardKit } from '@octaether/module-board';
import { chooseDrawingTool, drawingCommandList } from './drawing-command';
import { formulaHtml } from './formula';

/** What draws (view.ts): loaded the first time a Chem block is drawn, or when the page is idle. */
const view = lazyCode(() => import('./view'));
/** Chem's drawing on Boards (view.ts has the same): its tools on the Board's bar, and chemfig schemes as Boards. It needs the Board module. */
const boardFeature = 'Chem.Board';

/** Waits for what draws (view.ts): for tests, and whatever needs a Chem block drawn at once. */
export function chemReady(): Promise<unknown> {
	return view.load();
}

/** A scheme's Board source for a template, once view.ts is here; until then, its chemfig (Convert to Board makes it one). */
function boardSource(chemfig: string): string {
	return view.now()?.boardSource(chemfig) ?? `Chem:\n\t${chemfig.split('\n').join('\n\t')}`;
}

export { chemfigToBoard } from './convert';
export {
	type BoardBlock,
	type BoardDrawing,
	type BoardMetric,
	type StructureDrawing,
	boardItemOf,
	boardScale,
	cloneBoard,
	isDrawnChem,
	isOneStructure,
	loadBoard,
	loadStructure,
	partGraph,
	readBoardText,
	syncBoard,
	syncStructure,
	writeBoard,
} from './drawing';
export type { StructureEditorOption } from './editor';
export { isStructureText, parseStructure, structureMolecule, writeStructure, type ParsedStructure } from './path';
export { characterWidth, formulaHtml, formulaWidth, parseFormula, type FormulaPiece } from './formula';
export { edgeDistance, labelPieceList, measureLabel, parseMolecule, splitLewis, type Atom, type Bond, type ElectronGroup, type Molecule, type Ring } from './molecule';
export * from './structure';
export { buildScene, defaultBondLength, sceneAnchor, structureScene, type Scene, type SceneLabel, type SceneOption } from './scene';
export { renderScene } from './svg';

const chemStyle = `
.oi-chem { position: relative; overflow-x: auto; overflow-y: hidden; padding: 0.2em 0; }
.oi-chem-scene { position: relative; margin: 0 auto; }
.oi-chem-svg { position: absolute; inset: 0; overflow: visible; }
.oi-chem-svg text { stroke: none; fill: currentColor; font-family: var(--oi-font-body); }
.oi-chem-bond { color: var(--oi-chem-bond, inherit); }
.oi-chem-plain { color: var(--oi-chem-atom, inherit); }
/* turned on a Board: the drawing turns while the letters stay upright, as it is written when let go */
.oi-frame[data-oi-turn] :is(text.oi-chem-atom, .oi-chem-label-text) { transform-box: fill-box; transform-origin: center; rotate: var(--oi-upright, 0deg); }
.oi-chem-plain[data-element="O"] { color: var(--oi-chem-oxygen, var(--oi-chem-atom, inherit)); }
.oi-chem-plain[data-element="N"] { color: var(--oi-chem-nitrogen, var(--oi-chem-atom, inherit)); }
.oi-chem-plain[data-element="S"] { color: var(--oi-chem-sulfur, var(--oi-chem-atom, inherit)); }
.oi-chem-plain[data-element="P"] { color: var(--oi-chem-phosphorus, var(--oi-chem-atom, inherit)); }
.oi-chem-plain:is([data-element="F"], [data-element="Cl"], [data-element="Br"], [data-element="I"]) { color: var(--oi-chem-halogen, var(--oi-chem-atom, inherit)); }
.oi-chem-plain[data-element="H"] { color: var(--oi-chem-hydrogen, var(--oi-chem-atom, inherit)); }
/* reaction arrows and curved (electron) arrows: an arrow of its own color keeps it */
.oi-chem-arrow, .oi-chem-curve { color: var(--oi-chem-arrow, inherit); }
.oi-chem-condition { font-size: 0.72px; }
.oi-chem-plus { font-size: 1px; }
.oi-chem-label { position: absolute; width: max-content; max-width: 14em; text-align: center; white-space: normal; }
.oi-chem-label-text { font-size: 0.85em; line-height: 1.35; }
.oi-chem-problem { font-size: 0.8em; color: var(--oi-color-danger); margin-top: 2px; }
.oi-chem-formula sub, .oi-chem-formula sup { font-size: 0.7em; line-height: 0; }
.oi-chem-inline { display: inline-block; vertical-align: middle; font-size: 0.8em; }
.oi-chem-inline .oi-chem-scene { display: inline-block; vertical-align: middle; }
.oi-frame:not([data-oi-editing]) .oi-chem-svg [data-oi-s]:hover { filter: drop-shadow(0 0 2.5px var(--oi-hover, color-mix(in srgb, var(--oi-color-accent) 45%, transparent))) drop-shadow(0 0 1px var(--oi-hover, transparent)); cursor: text; }
.oi-read-only .oi-chem-svg [data-oi-s]:hover { filter: none; cursor: auto; }
.oi-chem-edit, .oi-chem-draw-new { font: 500 12px/1 var(--oi-font-body); color: var(--oi-color-text-muted); background: var(--oi-color-background); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); cursor: pointer; }
.oi-chem-edit { position: absolute; top: 2px; inset-inline-end: 2px; height: 24px; padding: 0 8px; opacity: 0; transition: opacity 0.12s; }
.oi-frame:hover > .oi-content .oi-chem-edit { opacity: 1; }
.oi-chem-edit:hover, .oi-chem-draw-new:hover { color: var(--oi-color-accent); border-color: var(--oi-color-accent); }
.oi-frame[data-oi-editing] .oi-chem-edit, .oi-read-only .oi-chem-edit, .oi-board-area .oi-chem-edit { display: none; }
.oi-chem-empty { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; color: var(--oi-color-text-muted); }
.oi-chem-empty p { margin: 0; }
.oi-chem-draw-new { height: 30px; padding: 0 12px; color: var(--oi-color-accent); }
@media (hover: none) { .oi-chem-edit { pointer-events: none; } .oi-frame:is([data-oi-editing], [data-oi-selected]) > .oi-content .oi-chem-edit { opacity: 1; pointer-events: auto; } }
`;


/** Ethanol and a few atoms in the chemistry tokens, for the theme editor. */
function chemTokenSample(): string {
	const atom = (token: string, variable: string, x: number, y: number, text: string): string => `<text data-token="${token}" x="${x}" y="${y}" font-size="16" text-anchor="middle" fill="var(${variable})">${text}</text>`;
	const bond = 'M40 82L80 58M80 58L120 82M120 82L160 58M160 58L200 82';
	return (
		'<svg viewBox="0 0 280 130" role="img">' +
		`<g data-token="Chem.Bond" fill="none" stroke-linecap="round"><path d="${bond}" stroke="var(--oi-chem-bond, var(--oi-color-text))" stroke-width="2"/><path d="M156.5 56V31M163.5 56V31" stroke="var(--oi-chem-bond, var(--oi-color-text))" stroke-width="2"/><path d="${bond}M160 56V31" stroke="transparent" stroke-width="10"/></g>` +
		atom('Chem.Oxygen', '--oi-chem-oxygen, var(--oi-color-text)', 160, 24, 'O') +
		atom('Chem.Nitrogen', '--oi-chem-nitrogen, var(--oi-color-text)', 216, 88, 'NH<tspan font-size="11" dy="4">2</tspan>') +
		atom('Chem.Atom', '--oi-chem-atom, var(--oi-color-text)', 28, 88, 'C') +
		atom('Chem.Sulfur', '--oi-chem-sulfur, var(--oi-color-text)', 40, 122, 'S') +
		atom('Chem.Phosphorus', '--oi-chem-phosphorus, var(--oi-color-text)', 96, 122, 'P') +
		atom('Chem.Halogen', '--oi-chem-halogen, var(--oi-color-text)', 140, 122, 'Cl') +
		atom('Chem.Hydrogen', '--oi-chem-hydrogen, var(--oi-color-text)', 184, 122, 'H') +
		// a reaction arrow
		`<g data-token="Chem.Arrow" fill="none" stroke="var(--oi-chem-arrow, var(--oi-color-text))" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M212 116H262M254 110L262 116L254 122"/><path d="M212 116H262" stroke="transparent" stroke-width="12"/></g>` +
		'</svg>'
	);
}

/**
 * Whether inline Chem may be a structure, before its parser is here: chemfig, or a bond at an angle (`-30`, `=90`,
 * `(<90`) or a ring mark (`&1`), which a formula never has. `Kind` decides when given. The drawing code reads it
 * through after (`isInlineStructure` in view.ts), so the parser loads only for text that may be one.
 */
export function mayBeStructure(content: string, kind: unknown): boolean {
	if (kind === 'Structure') return true;
	if (kind === 'Formula') return false;
	return content.includes('\\chemfig') || /(?:^|[\s(])(?:[-=#~]|<:?|>:?)\d{1,3}(?!\d)|&\d/.test(content);
}

const chemBlockType: BlockTypeDefinition = {
	name: 'Chem',
	textBody: true,
	emptyName: true,
	// a theme can color bonds and atoms, and give some elements their usual colors (oxygen red, nitrogen blue)
	token: {
		'Chem.Bond': { Light: 'inherit', Dark: 'inherit', title: 'Bond' },
		'Chem.Atom': { Light: 'inherit', Dark: 'inherit', title: 'Atom' },
		'Chem.Oxygen': { Light: 'var(--oi-chem-atom)', Dark: 'var(--oi-chem-atom)', title: 'Oxygen' },
		'Chem.Nitrogen': { Light: 'var(--oi-chem-atom)', Dark: 'var(--oi-chem-atom)', title: 'Nitrogen' },
		'Chem.Sulfur': { Light: 'var(--oi-chem-atom)', Dark: 'var(--oi-chem-atom)', title: 'Sulfur' },
		'Chem.Phosphorus': { Light: 'var(--oi-chem-atom)', Dark: 'var(--oi-chem-atom)', title: 'Phosphorus' },
		'Chem.Halogen': { Light: 'var(--oi-chem-atom)', Dark: 'var(--oi-chem-atom)', title: 'Fluorine, chlorine, bromine, iodine' },
		'Chem.Hydrogen': { Light: 'var(--oi-chem-atom)', Dark: 'var(--oi-chem-atom)', title: 'Hydrogen' },
		'Chem.Arrow': { Light: 'inherit', Dark: 'inherit', title: 'Arrow' },
	},
	tokenSample: chemTokenSample,
	content: 'Raw',
	guide: () => import('./guide').then((module) => module.chemGuide),
	render: lazyRenderer(
		() => view.load().then((module) => ({ mount: module.mountChem })),
		'',
		() => {
			const module = view.now();
			return module && { mount: module.mountChem };
		},
	),
	edit: { kind: 'SourcePreview' },
	inline: {
		render(content, property, context, offset) {
			// a structure when it reads as one ({Chem: -30 (<90 O) -330 -30}) or is chemfig; a formula otherwise ({Chem: H_2O});
			// Kind: Structure or Kind: Formula when the text could be either
			const kind = property.get('Kind');
			if (!mayBeStructure(content, kind)) return formulaHtml(content, offset);
			// a drawing in line: its text until view.ts is here (then every block draws again); read through there
			const loaded = view.now();
			if (!loaded) return `<span class="oi-chem-inline oi-loading" data-oi-s="${offset}">${escapeHtml(content)}</span>`;
			return loaded.isInlineStructure(content, kind) ? loaded.inlineChemfig(content, context, offset) : formulaHtml(content, offset);
		},
	},
	templateList: [
		{ title: 'Draw a structure', icon: '✎', source: 'Chem:', keywordList: ['draw', 'molecule', 'structure', 'chemdraw', 'aleks', 'chemistry'], explain: 'Opens an empty chemistry block with the drawing tool' },
		{ title: 'Chemical structure', icon: '⌬', source: 'Chem: &1 =30 -330 =270 -210 =150 -&1', keywordList: ['molecule', 'benzene', 'structure', 'ring'], explain: 'Benzene; draw on it or edit its text' },
		{
			title: 'Reaction scheme',
			icon: '⇌',
			get source() {
				return boardSource('\\schemestart \\chemfig{*6(=-=-=-)} \\+ Br_2 \\arrow{->[FeBr_3][heat]} \\chemfig{*6(=-=(-Br)-=-)} \\+ HBr \\schemestop');
			},
			keywordList: ['reaction', 'scheme', 'arrow', 'board'],
			explain: 'A Board: reactants, an arrow with conditions, products; move anything',
			feature: boardFeature,
		},
		{
			title: 'Mechanism',
			icon: '↷',
			get source() {
				return boardSource('\\chemfig{@{nu}\\lewis{0:2:6:,HO}^{-}} \\qquad \\chemfig{@{c}C(-[:100]H)(>[:215]H)(>:[:250]H)@{cb}-@{lg}Br}\nArrow nu.lp -> c\nArrow cb -> lg\nLabel c {Side: Below}: backside attack');
			},
			keywordList: ['mechanism', 'curved arrow', 'electron', 'pushing', 'sn2', 'lone pair', 'board'],
			explain: 'A Board: electron-pushing arrows from lone pairs and bonds',
			feature: boardFeature,
		},
		{
			title: 'Chemfig',
			icon: '∮',
			source: 'Chem:\n\t\\chemfig{*6(=-=-=-)}',
			keywordList: ['chemfig', 'latex', 'paste'],
			explain: 'chemfig as in LaTeX, for pasting; Convert to Board makes a scheme a Board',
		},
	],
	style: chemStyle,
	plainText: (block) => block.body,
};

export const chemModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Chem',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.2.1',
	title: 'Chemistry',
	explain:
		'Structures in our own short syntax (bonds, angles, branches, rings, wedges, charges, lone pairs) drawn with a drawing tool like ChemDraw, and chemfig as well: reaction schemes, electron-pushing arrows from lone pairs and bonds, and text labels anywhere in the drawing. Our own parser and renderer; inline formulas as {Chem: 2H_2 + O_2 -> 2H_2O}.',
	settingList: [
		{ id: 'Chem.BondLength', title: 'Bond length', type: 'Choice', choiceList: ['Short', 'Normal', 'Long'], default: 'Normal', explain: 'How long bonds are drawn. Short fits big mechanisms on a phone; Long is easier to read in lectures.' },
		{ id: 'Chem.Charge', title: 'Charges', type: 'Choice', choiceList: ['Plain', 'Circled'], default: 'Plain', explain: 'Plain + and − beside the atom, as IUPAC recommends, or circled ⊕ and ⊖, as many textbooks draw them in mechanisms. The drawing tool’s charge buttons show the same.' },
		{ id: 'Chem.LabelAvoid', title: 'Keep labels clear', type: 'Toggle', default: true, explain: 'Labels step away from atoms, bonds, and arrows. Off: labels sit exactly at their target (a label’s own Avoid wins).' },
		{ id: 'Chem.ShowProblem', title: 'Show mistakes', type: 'Toggle', default: true, explain: 'Explains unknown names and syntax mistakes under the drawing (the block is outlined either way).' },
	],
	blockTypeList: [chemBlockType],
	featureList: [
		{
			id: boardFeature,
			title: 'Drawing on Boards',
			explain:
				'Mechanisms and reaction schemes on Boards: chemistry tools on the bar of every Board (structures and electron-pushing arrows, drawn right where they are), and Convert to Board makes a chemfig scheme a Board. Off: structures, formulas, and chemfig still draw, and Boards still show.',
			default: true,
			use: ['Board'],
		},
	],
	provide: ['Anchor'],
	// the Palette plugin's picker for colors of your own, when it is on
	use: ['ColorPicker'],
	activate(host) {
		// a key per tool of the drawing tool, yours to change in Setting → Hotkey (they act only in the tool)
		const commandCleanupList = drawingCommandList.map((command) =>
			host.registerCommand({ id: `Drawing.${command.tool}`, title: `Drawing tool: ${command.title}`, key: command.key, when: 'Drawing', run: () => chooseDrawingTool(command.tool) }),
		);
		// one button on the Board's bar; while it is picked, the tools are the bar's second row
		const icon = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M9 2.2l5.9 3.4v6.8L9 15.8l-5.9-3.4V5.6z"/><path d="M5.4 7v4M9 13.2l3.4-2M9 4.8l3.4 2"/></svg>';
		const removeKit = registerBoardKit({ name: 'Chem', order: 30, when: () => host.feature(boardFeature), editList: ['Chem'], toolList: [{ name: 'Chem', title: 'Chemistry', command: 'Chem.Tool.Chem', icon }],
			// any Board with chemistry on it (a mechanism, a scheme): its chemistry in the drawing tool's window
			window: {
				title: 'Chemistry',
				explain: 'Draw this board’s chemistry in a window of its own, its text beside it',
				when: (childList) => childList.some((child) => child.type === 'Chem'),
				open: (host, key) => {
					const page = host.extension<PageAccess>(pageExtension)?.current();
					if (page) void import('./kit').then((module) => module.openBoardWindow(host, page, key));
				},
			}, load: () => import('./kit').then((module) => module.chemKit) });
		commandCleanupList.push(host.registerCommand({ id: 'Chem.Tool.Chem', title: 'Board: chemistry', key: ['C'], when: 'Board', run: () => openBoardTool('Chem') }));
		// fetched when the page is idle, so a template or a drawing never waits for it
		view.soon();
		return () => {
			removeKit();
			for (const cleanup of commandCleanupList) cleanup();
		};
	},
};
