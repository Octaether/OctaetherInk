// The theme editor (Setting → Appearance, under the theme cards): the theme in use, changed while you
// watch. A built-in theme shows as it is; the first change makes it a theme of yours (MyClassic).
// Every change is drawn at once (the theme being edited is the one in use) and written a moment
// later where the theme lives: this device, or the vault's `.oi/Theme/`. Ctrl+Z and the arrows at
// the top take changes back. Six parts: Layout, Color (light and dark), Type, Shape, Backdrop (a
// wallpaper, and glass over it), and Block
// (each kind of block's own tokens, on a small picture of it: point at a part to see its color, click
// it to change it). Loaded only when it opens.

import { type ColorPicker, type DragGhost, type GradientPicker, type HostContext, type PaletteAccess, type ThemeDefinition, type ThemeEditOption, type ThemeMode, type ThemeOption, type VaultFile, colorPickerExtension, escapeHtml, gradientCssText, gradientListOfCss, gradientPickerExtension, installStyle, barPaletteKey, lastingVault, normalizeHex, paintOn, paletteChangeEvent, paletteExtension, readGradient, readStoredJson, startDragGhost, storageOf, t, tr, themeLayoutChoice, themePaletteMark, themeRadiusList, vaultFileExtension } from '@octaether/core-sdk';
import { accentToken, backgroundToken } from '@octaether/core-sdk/color';
import { tokenVariable } from '@octaether/core-render';
import { type Library, wallpaperGradient } from './index';

/** How a date can show (the Date.Format token), each by an example. */
const dateExampleList = [
	{ value: 'Short', title: 'Nov 4, 2026' },
	{ value: 'Long', title: 'November 4, 2026' },
	{ value: 'DayMonth', title: '4 Nov 2026' },
	{ value: 'ISO', title: '2026-11-04' },
	{ value: 'US', title: '11/04/2026' },
	{ value: 'DayFirst', title: '04/11/2026' },
	{ value: 'Chinese', title: '2026年11月4日' },
] as const;

export interface ThemeEditorOption extends ThemeEditOption {
	library: Library;
	context: HostContext;
	name: string;
	onChange(): void;
}

/** Font choices: a name for the menu, the CSS it writes. */
const fontList: readonly { title: string; css: string }[] = [
	{ title: 'System', css: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', 'Helvetica Neue', Arial, sans-serif" },
	{ title: 'Grotesque', css: "'Helvetica Neue', Helvetica, 'Arial Nova', Arial, 'Nimbus Sans', system-ui, sans-serif" },
	{ title: 'Humanist', css: "'Segoe UI', 'Gill Sans', 'Gill Sans MT', Seravek, Candara, 'Noto Sans', sans-serif" },
	{ title: 'Rounded', css: "ui-rounded, 'SF Pro Rounded', 'Varela Round', Nunito, 'Segoe UI', system-ui, sans-serif" },
	{ title: 'Office', css: "Calibri, Carlito, 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif" },
	{ title: 'Serif', css: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif" },
	{ title: 'Book', css: "Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif" },
	{ title: 'Monospace', css: "ui-monospace, 'Cascadia Code', 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace" },
];

/**
 * Chinese fonts by their own names: no Latin font has Chinese characters, so every role's Chinese comes
 * from one of these (Font.Chinese), each with a font of its kind after it where the first is missing.
 * Auto (none) picks a Song face after a serif font, a Hei face after the rest.
 */
const chineseFontList: readonly { name: string; family: string; css: string }[] = [
	{ name: '苹方', family: 'PingFang SC', css: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC'" },
	{ name: '微软雅黑', family: 'Microsoft YaHei', css: "'Microsoft YaHei', 'Microsoft YaHei UI', 'PingFang SC', 'Noto Sans SC'" },
	{ name: '等线', family: 'DengXian', css: "'DengXian', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC'" },
	{ name: '思源黑体', family: 'Source Han Sans SC', css: "'Source Han Sans SC', 'Noto Sans SC', 'Noto Sans CJK SC', 'PingFang SC', 'Microsoft YaHei'" },
	{ name: '圆体', family: 'Yuanti SC', css: "'Yuanti SC', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC'" },
	{ name: '宋体', family: 'Songti SC · SimSun', css: "'Songti SC', 'STSong', 'SimSun', 'Noto Serif SC'" },
	{ name: '思源宋体', family: 'Source Han Serif SC', css: "'Source Han Serif SC', 'Noto Serif SC', 'Noto Serif CJK SC', 'Songti SC', 'SimSun'" },
	{ name: '楷体', family: 'Kaiti SC · KaiTi', css: "'Kaiti SC', 'STKaiti', 'KaiTi', 'BiauKai'" },
	{ name: '仿宋', family: 'FangSong', css: "'STFangsong', 'FangSong', 'FangSong_GB2312'" },
	{ name: '霞鹜文楷', family: 'LXGW WenKai', css: "'LXGW WenKai', 'LXGW WenKai Screen', 'Kaiti SC', 'KaiTi'" },
];

/** A Chinese family's own name (`Microsoft YaHei`: 微软雅黑), for a cell that names the face it is drawn in. */
const chineseNameMap: Readonly<Record<string, string>> = {
	'PingFang SC': '苹方',
	'Hiragino Sans GB': '冬青黑体',
	'Microsoft YaHei': '微软雅黑',
	'Microsoft YaHei UI': '微软雅黑',
	DengXian: '等线',
	'Source Han Sans SC': '思源黑体',
	'Noto Sans SC': '思源黑体',
	'Noto Sans CJK SC': '思源黑体',
	'Yuanti SC': '圆体',
	'Songti SC': '宋体',
	STSong: '宋体',
	SimSun: '宋体',
	SimHei: '黑体',
	'Source Han Serif SC': '思源宋体',
	'Noto Serif SC': '思源宋体',
	'Noto Serif CJK SC': '思源宋体',
	'Kaiti SC': '楷体',
	STKaiti: '楷体',
	KaiTi: '楷体',
	BiauKai: '楷体',
	STFangsong: '仿宋',
	FangSong: '仿宋',
	FangSong_GB2312: '仿宋',
	'LXGW WenKai': '霞鹜文楷',
	'LXGW WenKai Screen': '霞鹜文楷',
};

/** The kinds of text with fonts of their own: the rows of the Type part. */
const typeRoleList: readonly { role: string; title: string }[] = [
	{ role: 'Body', title: 'Text' },
	{ role: 'Heading', title: 'Headings' },
	{ role: 'UI', title: 'Interface' },
	{ role: 'Code', title: 'Code' },
];

/**
 * The scripts, the Type part's columns: Latin (`Font.Body`), then each with fonts of its own
 * (`Font.Chinese.Body`), as the app lays them after the Latin one (core's `fontScriptList`). A new one is a
 * column here, with its fonts by name.
 */
const typeScriptList: readonly { script: string; title: string; sample: string }[] = [
	{ script: 'Latin', title: 'Latin', sample: 'Aa' },
	{ script: 'Chinese', title: 'Chinese', sample: '永' },
];

/** A cell's token: a kind of text's font for a script. */
function fontTokenOf(role: string, script: string): string {
	return script === 'Latin' ? `Font.${role}` : `Font.${script}.${role}`;
}

/** The script a font token is for (`Font.Chinese.Body`: Chinese), Latin for a kind of text's own. */
function scriptOfToken(token: string): string {
	// a code language's fonts: Code.Python.Font (Latin), Code.Python.Font.Chinese
	if (token.startsWith('Code.')) return token.endsWith('.Chinese') ? 'Chinese' : 'Latin';
	const part = token.split('.');
	return part.length === 3 ? part[1]! : 'Latin';
}

/** A Chinese font's family name, as the app adds them after a theme's own (see `withChineseFont`). */
const chineseFamilyPattern = /PingFang|YaHei|Hiragino Sans GB|CJK|Source Han|Noto (?:Sans|Serif) [ST]C|Songti|STSong|SimSun|SimHei|KaiTi|FangSong|DengXian|LXGW|BiauKai/i;

/** A font stack as a theme writes it: without the Chinese fonts the app adds after it. */
function latinOf(css: string): string {
	return css
		.split(',')
		.map((item) => item.trim())
		.filter((item) => item && !chineseFamilyPattern.test(item))
		.join(', ');
}

/** The colors you can set, by what they are for: each with its name and where it shows. */
const colorGroupList: readonly { title: string; explain?: string; list: readonly { key: string; title: string; explain: string }[] }[] = [
	{
		title: 'Control',
		list: [
			{ key: 'Background', title: 'Panel', explain: 'Menus, dialogs, Setting' },
			{ key: 'Surface1', title: 'Field', explain: 'Inputs, keys, quiet buttons' },
			{ key: 'Surface2', title: 'Hover', explain: 'Under the pointer' },
			{ key: 'Surface3', title: 'Selected item', explain: 'The open file, the active tab' },
		],
	},
	{
		title: 'Text',
		list: [
			{ key: 'Text', title: 'Text', explain: 'What you write' },
			{ key: 'TextMuted', title: 'Quiet text', explain: 'Hints, labels, dates' },
			{ key: 'Border', title: 'Border', explain: 'Edges and dividers' },
		],
	},
	{
		title: 'Accent',
		list: [
			{ key: 'Accent', title: 'Accent', explain: 'Buttons, links, the focus ring' },
			{ key: 'AccentSoft', title: 'Soft accent', explain: 'Behind tags and what is on' },
			{ key: 'Highlight', title: 'Highlight', explain: 'Marked text, search matches' },
			{ key: 'Selection', title: 'Selection', explain: 'Selected text' },
		],
	},
	{
		title: 'Signal',
		explain: 'Also the Red, Green, and Orange of the color menu’s Theme row: text, tags, and plots colored with them follow the theme.',
		list: [
			{ key: 'Danger', title: 'Red', explain: 'Errors, Delete' },
			{ key: 'Success', title: 'Green', explain: 'Done, saved' },
			{ key: 'Warning', title: 'Orange', explain: 'Warnings' },
		],
	},
	{
		title: 'Link and cursor',
		explain: 'Each the accent’s when the theme gives none.',
		list: [
			{ key: 'Link', title: 'Link', explain: 'Links and [[links to notes]]' },
			{ key: 'Caret', title: 'Text cursor', explain: 'Where you type' },
			{ key: 'Focus', title: 'Focus ring', explain: 'Around what the keyboard is on' },
		],
	},
];

const layoutTitle: Readonly<Record<string, string>> = { Ribbon: 'Ribbon', Sidebar: 'Sidebar', Tab: 'Tabs', Tree: 'File tree', Page: 'Page', Start: 'Start screen', Bar: 'Board tools', DockSide: 'Dock side', NewPaper: 'New paper' };

const shadowList: readonly { title: string; css: string }[] = [
	{ title: 'None', css: 'none' },
	{ title: 'Soft', css: '0 1px 2px rgba(0, 0, 0, 0.05), 0 10px 32px rgba(0, 0, 0, 0.07)' },
	{ title: 'Deep', css: '0 2px 4px rgba(0, 0, 0, 0.08), 0 22px 60px rgba(0, 0, 0, 0.16)' },
];

type RadiusKind = (typeof themeRadiusList)[number];

/** Each kind of corner: where it shows, how far its slider goes (Tag's last step is round), a small picture of it. */
const cornerMap: Readonly<Record<RadiusKind, { explain: string; max: number; picture: string }>> = {
	Inline: { explain: 'Inline code, marked words, keys, and small labels such as a calendar’s events', max: 10, picture: '<span class="tc-text"><i></i><span class="tc-inline"><i></i></span><i></i></span>' },
	Control: { explain: 'Buttons, fields, tabs, and the icon buttons of bars', max: 16, picture: '<span class="tc-control"><i></i></span>' },
	Highlight: { explain: 'The outline around the block you point at or edit, and the row you point at or picked: in the sidebar, menus, search, and lists', max: 16, picture: '<span class="tc-stack"><i></i><span class="tc-highlight"><i></i></span><i></i></span>' },
	Block: { explain: 'Code, callouts, tables, plots, calendars, pictures, and other boxes on a page or in a panel', max: 24, picture: '<span class="tc-block"><i></i><i></i></span>' },
	Card: { explain: 'Each block on a Masonry or Board page, table cards, theme cards, the start screen’s tiles, chat messages, and the chat box', max: 28, picture: '<span class="tc-card"></span><span class="tc-card"></span>' },
	Menu: { explain: 'Menus, pop-ups, the color picker, the format bar, the find bar, and notices', max: 24, picture: '<span class="tc-menu"><i></i><i></i><i></i></span>' },
	Window: { explain: 'Setting, dialogs, the AI’s Ask window, a floating sidebar, and the page on Desk', max: 32, picture: '<span class="tc-window"><b></b><i></i><i></i></span>' },
	Tag: { explain: 'Tags, chips, counts, badges, and switches', max: 17, picture: '<span class="tc-tag"><i></i></span><span class="tc-tag"><i></i></span>' },
};

/** Every corner at once, as a starting point: square, Classic's, or round (in the order of themeRadiusList). */
const cornerPresetList: readonly { title: string; list: readonly number[] }[] = [
	{ title: 'Square', list: [0, 0, 0, 0, 0, 0, 0, 0] },
	{ title: 'Soft', list: [4, 6, 6, 8, 10, 8, 12, 999] },
	{ title: 'Round', list: [6, 10, 10, 14, 18, 14, 20, 999] },
];

/** The theme's own token groups (the rest are blocks' tokens: `Plot.Grid`). */
const themeGroupSet = new Set(['Color', 'Font', 'Size', 'Radius', 'Heading', 'Shadow', 'Space', 'Glass', 'Wallpaper', 'Hover']);

type Part = 'Layout' | 'Surface' | 'Color' | 'Type' | 'Shape' | 'Block' | 'ThisTheme';
/** The rows of chips in the Layout part, and Ink's two palettes in the Block part. */
type BarKind = 'Status' | 'Ribbon' | 'Header';
type PaletteKind = 'Pen' | 'Highlighter';
type ListKind = BarKind | PaletteKind;
const isPalette = (kind: ListKind): kind is PaletteKind => kind === 'Pen' || kind === 'Highlighter';
/** The Code colors a language can have of its own (`Code.Python.Keyword`). */
const codeLookSet = new Set(['Keyword', 'String', 'Comment', 'Number', 'Function', 'Type', 'Operator', 'Punctuation', 'Text', 'Background', 'Border', 'Label']);
/** A Code rule's other parts: the names it covers, its fonts. */
const codeRulePartSet = new Set(['Language', 'Font', 'Font.Chinese']);
/** One name a code block may write after Code: (Python, c++, C#, objective-c). */
const codeNamePattern = /^[A-Za-z0-9+#._-]{1,40}$/;

/** A rule's names, as its `Code.<id>.Language` lists them (`Python, python, py`; commas or spaces between). */
function codeNameListOf(text: string | undefined): string[] {
	return (text ?? '').split(/[\s,]+/).filter(Boolean);
}

/** A rule's id from its first name, as a token's part is written: c++ → Cpp, C# → CSharp, py → Py. */
function codeRuleIdOf(name: string): string {
	const word = name.replace(/\+/g, 'p').replace(/#/g, 'Sharp').replace(/[^A-Za-z0-9]/g, '');
	const id = word.charAt(0).toUpperCase() + word.slice(1);
	return /^[A-Z]/.test(id) ? id : `Language${id}`;
}
const listKindOf = (value: string | undefined): ListKind => (value === 'Ribbon' || value === 'Header' || value === 'Pen' || value === 'Highlighter' ? value : 'Status');
const partList: readonly Part[] = ['Layout', 'Surface', 'Color', 'Type', 'Shape', 'Block', 'ThisTheme'];
/** A part's name on its tab. */
const partTitle = (item: Part): string => (item === 'ThisTheme' ? t('This theme') : t(item));

/** A part as it was asked for, or kept from before (Backdrop is the Surface part now). */
function partOf(value: string | undefined): Part | undefined {
	return partList.find((item) => item === (value === 'Backdrop' ? 'Surface' : value));
}

/**
 * What you see as a layer, a row each in the Surface part: its color (each block kind's own, in the Block
 * part), how see-through it is, and how much it frosts what is behind it. `glass` names its Glass tokens
 * (`Glass.Frame`, `Glass.FrameBlur`).
 */
const surfaceList: readonly { glass: string; title: string; explain: string; color?: string }[] = [
	{ glass: 'Frame', title: 'Window', explain: 'Ribbon, tab row, status bar', color: 'Color.Chrome' },
	{ glass: 'Sidebar', title: 'Sidebar', explain: 'Files and search', color: 'Color.Sidebar' },
	{ glass: 'Page', title: 'Page', explain: 'The note’s paper, the open tab', color: 'Color.Page' },
	{ glass: 'Card', title: 'Card', explain: 'Masonry, Board, and table cards', color: 'Color.Card' },
	{ glass: 'Block', title: 'Block', explain: 'Callouts, code, plots, lanes' },
];

/** A wallpaper's own tokens and a theme's glass: what Take the backdrop from copies. */
const backdropTokenPattern = /^Glass\./;
const backdropModeList = ['Wallpaper.Gradient', 'Color.TextShadow'];

/**
 * Every glass slider. A part's transparency (0% solid, 100% clear; the token keeps how opaque, its other
 * side) and its blur; the wallpaper's own blur; the shadow under text.
 */
const glassSliderList: readonly { token: string; through?: true; min?: number; max: number; unit: string; start?: number }[] = [
	...surfaceList.flatMap(({ glass }) => [
		{ token: `Glass.${glass}`, through: true as const, max: 100, unit: '%' },
		{ token: `Glass.${glass}Blur`, max: 40, unit: 'px' },
	]),
	{ token: 'Glass.Blur', max: 40, unit: 'px' },
	{ token: 'Glass.Depth', max: 100, unit: '%', start: 50 },
	{ token: 'Glass.Lift', max: 100, unit: '%', start: 40 },
	{ token: 'Glass.TextShadow', max: 16, unit: 'px' },
	// the note's text (math, chemistry, and diagrams grow with it)
	{ token: 'Size.Body', min: 13, max: 22, unit: 'px', start: 16 },
];

/** A wallpaper picture is made at most this wide or tall, and read from a file up to this size. */
const wallpaperSide = 2560;
const wallpaperFileLimit = 25 * 1024 * 1024;

const editorStyle = `
.theme-code-rule-list { display: grid; gap: 2px; padding: 4px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); }
.theme-code-rule { display: flex; align-items: center; gap: 4px; min-width: 0; border-radius: calc(var(--oi-radius-control, 6px) - 2px); }
.theme-code-rule:not(.active):hover { background: var(--oi-color-surface1); }
.theme-code-rule.active { background: color-mix(in srgb, var(--oi-color-accent) 13%, transparent); }
.theme-code-rule-pick { flex: 1; display: flex; align-items: center; gap: 10px; min-width: 0; padding: 6px 8px; border: 0; background: transparent; color: var(--oi-color-text); font: inherit; font-size: 13px; text-align: start; cursor: pointer; }
.theme-code-rule-pick b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.theme-code-rule-pick small { margin-inline-start: auto; color: var(--oi-color-text-muted); font-size: 11.5px; white-space: nowrap; }
.theme-code-rule-sample { flex: none; min-width: 2.6em; padding: 1px 6px; border: 1px solid var(--oi-color-border); border-radius: 4px; font-size: 12px; line-height: 1.5; text-align: center; }
.theme-code-rule-remove { flex: none; display: grid; place-items: center; width: 24px; height: 24px; margin-inline-end: 4px; padding: 0; border: 0; border-radius: 50%; corner-shape: round; background: transparent; color: var(--oi-color-text-muted); cursor: pointer; }
.theme-code-rule-remove:hover { color: var(--oi-color-text); background: color-mix(in srgb, currentColor 14%, transparent); }
.theme-code-rule-add { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border: 0; border-radius: calc(var(--oi-radius-control, 6px) - 2px); background: transparent; color: var(--oi-color-text-muted); font: inherit; font-size: 13px; text-align: start; cursor: pointer; }
.theme-code-rule-add svg { width: 2.6em; }
.theme-code-rule-add:hover { color: var(--oi-color-text); background: var(--oi-color-surface1); }
.theme-code-rule-new { display: grid; gap: 4px; padding: 2px 4px 4px; }
.theme-code-rule-new input, .theme-code-rule-name input { width: 100%; box-sizing: border-box; }
.theme-code-rule-name { flex: 1; min-width: 0; display: grid; gap: 4px; }
.theme-code-rule-hint, .theme-code-rule-problem { margin: 0; font-size: 11.5px; line-height: 1.4; color: var(--oi-color-text-muted); }
.theme-code-rule-problem { color: var(--oi-color-danger); }
.theme-code-font { margin-top: 10px; }
.theme-code-font-auto { margin-top: 8px; }

.theme-editor-select { font: inherit; font-size: 0.92em; padding: 3px 6px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: inherit; max-width: 100%; }
.theme-editor-heading-table { width: 100%; border-collapse: collapse; margin: 6px 0 4px; font-size: 0.92em; }
.theme-editor-heading-table th, .theme-editor-heading-table td { padding: 3px 6px 3px 0; text-align: start; font-weight: 400; }
.theme-editor-heading-table thead th { color: var(--oi-color-text-muted); font-size: 0.9em; }
.theme-editor-heading-table tbody th { font-weight: 600; width: 2.5em; }

.theme-editor { display: flex; flex-direction: column; gap: 14px; margin-top: 12px; padding: 16px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); background: var(--oi-color-surface1); color: var(--oi-color-text); font-family: var(--oi-font-ui, var(--oi-font-body)); }
.theme-editor-head { display: grid; grid-template-columns: 168px minmax(0, 1fr); gap: 16px; align-items: center; }
.theme-editor-head .theme-thumb { height: 100px; }
.theme-editor-title { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.theme-editor-name { width: 100%; padding: 6px 10px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); font: 650 17px/1.2 var(--oi-font-heading, var(--oi-font-body)); letter-spacing: var(--oi-heading-spacing, normal); outline: none; }
.theme-editor-name:disabled { opacity: 1; border-color: transparent; background: none; padding-inline: 0; color: var(--oi-color-text); }
.theme-editor-built-in { flex: 1 1 14em; min-width: 0; color: var(--oi-color-text-muted); font-size: 12px; line-height: 1.4; }
.theme-editor-slot:empty { display: none; }
.theme-status-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.theme-status-chip { box-sizing: border-box; display: inline-flex; align-items: center; gap: 2px; height: 26px; padding: 0 4px 0 11px; border-radius: var(--oi-radius-tag, 999px); background: var(--oi-color-accent-soft); color: var(--oi-color-accent); font-size: 12.5px; font-weight: 550; white-space: nowrap; cursor: grab; user-select: none; -webkit-user-select: none; touch-action: none; transition: opacity 0.15s; }
.theme-status-chip[data-dragging] { opacity: 0.4; cursor: grabbing; }
.theme-status-remove { flex: none; width: 18px; height: 18px; display: grid; place-items: center; padding: 0; border: none; border-radius: 50%; corner-shape: round; background: none; color: inherit; opacity: 0.6; cursor: pointer; }
.theme-status-remove:hover { opacity: 1; background: color-mix(in srgb, currentColor 16%, transparent); }
.theme-status-remove svg { display: block; }
/* a palette's color: what it draws, its code, and × well apart from it */
.theme-palette-chip { height: 34px; padding: 0 6px 0 4px; gap: 8px; background: var(--oi-color-background); color: var(--oi-color-text); box-shadow: inset 0 0 0 1px var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); }
.theme-palette-color { display: inline-flex; align-items: center; gap: 7px; height: 26px; padding: 0 4px; border: 0; border-radius: max(0px, var(--oi-radius-control, 6px) - 2px); background: none; color: inherit; font: 12px var(--oi-font-code); cursor: pointer; }
.theme-palette-color:hover { background: var(--oi-color-surface2); }
.theme-palette-color svg { display: block; }
.theme-palette-chip .theme-status-remove { width: 22px; height: 22px; }
.theme-palette-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-top: 8px; font-size: 12.5px; }
.theme-palette-add { width: auto; padding: 0 10px; border-radius: var(--oi-radius-control, 6px); font: 12px var(--oi-font-code); }
.theme-status-drop { display: inline-block; width: 2px; height: 22px; border-radius: 1px; background: var(--oi-color-accent); }
.theme-status-empty { color: var(--oi-color-text-muted); font-size: 12.5px; }
.theme-status-add-holder { position: relative; display: inline-flex; }
.theme-status-add { width: 26px; height: 26px; display: grid; place-items: center; padding: 0; border: 1px dashed var(--oi-color-border); border-radius: 50%; corner-shape: round; background: none; color: var(--oi-color-text-muted); cursor: pointer; transition: border-color 0.15s, color 0.15s; }
.theme-status-add:hover, .theme-status-add[aria-expanded='true'] { border-color: var(--oi-color-accent); border-style: solid; color: var(--oi-color-accent); }
.theme-status-add svg { display: block; }
.theme-status-menu { position: absolute; z-index: 5; top: calc(100% + 4px); inset-inline-start: 0; display: flex; flex-direction: column; min-width: 180px; padding: 4px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 8px); background: var(--oi-color-background); box-shadow: 0 6px 20px rgba(0, 0, 0, 0.14); animation: theme-font-open 0.15s var(--oi-ease-spring, ease); }
.theme-status-menu.end { inset-inline-start: auto; inset-inline-end: 0; }
.theme-status-menu button { padding: 6px 10px; border: none; border-radius: var(--oi-radius-highlight, 6px); background: none; color: var(--oi-color-text); font: inherit; font-size: 13px; text-align: start; white-space: nowrap; cursor: pointer; }
.theme-status-menu button:hover, .theme-status-menu button:focus-visible { background: var(--oi-color-surface2); outline: none; }
.theme-editor-name:focus { border-color: var(--oi-color-accent); box-shadow: 0 0 0 2px var(--oi-color-accent-soft); }
.theme-editor-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.theme-editor-path { font-size: 12px; color: var(--oi-color-text-muted); }
.theme-editor-icon { width: 30px; height: 30px; display: grid; place-items: center; padding: 0; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); font-size: 15px; cursor: pointer; }
.theme-editor-icon:disabled { opacity: 0.4; cursor: default; }
.theme-editor-nav { display: flex; gap: 2px; padding: 3px; border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface2); }
.theme-editor-nav button { flex: 1; padding: 6px 4px; border: none; border-radius: max(0px, var(--oi-radius-control, 6px) - 1px); background: none; color: var(--oi-color-text-muted); font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: background-color 0.15s, color 0.15s; }
.theme-editor-nav button[aria-pressed='true'] { background: var(--oi-color-background); color: var(--oi-color-text); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1); }
.theme-editor-part { display: flex; flex-direction: column; gap: 10px; }
.theme-editor-line { display: grid; grid-template-columns: 112px minmax(0, 1fr); align-items: center; gap: 10px; font-size: 13px; }
.theme-editor-line > span { color: var(--oi-color-text-muted); }
.theme-editor-chip-row { display: flex; flex-wrap: wrap; gap: 4px; }
.theme-editor-chip { padding: 4px 10px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-tag, 999px); background: var(--oi-color-background); color: var(--oi-color-text); font: inherit; font-size: 12.5px; cursor: pointer; transition: border-color 0.15s, background-color 0.15s; }
.theme-editor-chip:hover { border-color: var(--oi-color-accent); }
.theme-editor-chip[aria-pressed='true'] { border-color: var(--oi-color-accent); background: var(--oi-color-accent); color: var(--oi-color-background); }
.theme-editor-swatch-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 8px; }
.theme-editor-swatch { position: relative; display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; grid-template-areas: 'chip name hex' 'chip note note'; align-items: center; column-gap: 9px; row-gap: 1px; padding: 7px 9px 7px 7px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); font: inherit; text-align: start; cursor: pointer; transition: border-color 0.15s, translate 0.2s var(--oi-ease-spring, ease); }
.theme-editor-swatch:hover { border-color: var(--oi-color-accent); translate: 0 -1px; }
.theme-editor-swatch i { grid-area: chip; width: 34px; height: 34px; border-radius: max(0px, var(--oi-radius-control, 6px) - 1px); box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12); }
.theme-editor-swatch i.none, .theme-block-token i.none, .theme-block-caption i.none { background: repeating-conic-gradient(var(--oi-color-surface2) 0 25%, var(--oi-color-background) 0 50%) 0 0 / 10px 10px; }
.theme-editor-swatch b { grid-area: name; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; font-weight: 600; }
.theme-editor-swatch small { grid-area: hex; color: var(--oi-color-text-muted); font: 11px/1.3 var(--oi-font-code); }
.theme-editor-swatch span { grid-area: note; color: var(--oi-color-text-muted); font-size: 11.5px; line-height: 1.35; }
.theme-editor-swatch.small { grid-template-columns: 22px minmax(0, 1fr); grid-template-areas: 'chip name'; justify-self: start; min-width: 0; padding: 3px 10px 3px 3px; }
.theme-editor-swatch.small i { width: 22px; height: 22px; }
.theme-editor-gone { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; padding: 12px 16px; border: 1px dashed var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); color: var(--oi-color-text-muted); font-size: 13px; }
.theme-editor-swatch.small[data-own] b::after { content: none; }
.theme-editor-swatch.small[data-own]::after { content: ''; position: absolute; top: 2px; left: 21px; width: 6px; height: 6px; border-radius: 50%; corner-shape: round; background: var(--oi-color-accent); box-shadow: 0 0 0 1.5px var(--oi-color-background); }
.theme-type-grid { display: grid; grid-template-columns: 112px minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 8px 12px; font-size: 13px; }
.theme-type-grid > b { color: var(--oi-color-text-muted); font-size: 11.5px; font-weight: 600; }
.theme-type-grid > span { color: var(--oi-color-text-muted); }
.theme-type-grid .theme-font-current { min-width: 0; }
.theme-font-grid.script { margin-top: 10px; }
.theme-font-grid.script .theme-font-card { position: relative; }
.theme-font-card.script small { display: block; margin-top: -2px; color: var(--oi-color-text-muted); font: 10.5px/1.3 var(--oi-font-ui, system-ui); }
.theme-font-card.script.missing { opacity: 0.5; }
.theme-font-card.script em { position: absolute; top: 8px; right: 10px; color: var(--oi-color-text-muted); font: 10.5px var(--oi-font-ui, system-ui); font-style: normal; }
@media (max-width: 600px) { .theme-type-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .theme-type-grid > span:first-child { display: none; } .theme-type-grid > span { grid-column: 1 / -1; } }
.theme-editor-swatch.small b { font: 11.5px/1.3 var(--oi-font-code); font-weight: 400; color: var(--oi-color-text-muted); }
.theme-editor-swatch[data-own] b::after, .theme-block-token[data-own] b::after { content: ''; display: inline-block; width: 6px; height: 6px; margin-inline-start: 6px; border-radius: 50%; corner-shape: round; background: var(--oi-color-accent); vertical-align: 0.15em; }
.theme-editor-explain { margin: -4px 0 2px; color: var(--oi-color-text-muted); font-size: 12px; }
.theme-block { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(190px, 1fr); gap: 14px; align-items: start; }
.theme-block.plain { grid-template-columns: minmax(0, 1fr); }
.theme-block-stage { display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); background: var(--oi-color-page, var(--oi-color-background)); color: var(--oi-color-text); }
.theme-block-sample > svg { display: block; width: 100%; height: auto; }
.theme-block-sample text { font-family: var(--oi-font-ui, var(--oi-font-body)); }
.theme-block-sample [data-token] { cursor: pointer; }
.theme-block-sample [data-token], .theme-block-sample .plain { transition: opacity 0.18s ease; }
.theme-block-sample[data-lit] [data-token]:not(.lit):not(:has([data-token])), .theme-block-sample[data-lit] .plain { opacity: 0.14; }
.theme-block-caption { display: flex; align-items: center; gap: 7px; min-height: 18px; color: var(--oi-color-text-muted); font-size: 12px; }
.theme-block-caption i { flex: none; width: 12px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.14); }
.theme-block-caption b { color: var(--oi-color-text); font-weight: 600; }
.theme-block-caption small { font: 11px var(--oi-font-code); }
.theme-block-token-list { display: flex; flex-direction: column; gap: 1px; }
.theme-block-token { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 5px 8px; border: 1px solid transparent; border-radius: var(--oi-radius-highlight, 6px); background: none; color: var(--oi-color-text); font: inherit; font-size: 12.5px; text-align: start; cursor: pointer; transition: background-color 0.15s, border-color 0.15s; }
.theme-block-token:hover, .theme-block-token.lit { border-color: var(--oi-color-border); background: var(--oi-color-background); }
.theme-block-token i { width: 18px; height: 18px; border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.14); }
.theme-block-token b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.theme-block-token small { color: var(--oi-color-text-muted); font: 11px var(--oi-font-code); }
.theme-editor-mode { display: inline-flex; align-self: flex-start; padding: 2px; border-radius: var(--oi-radius-tag, 999px); background: var(--oi-color-surface2); }
.theme-editor-mode button { padding: 3px 14px; border: none; border-radius: var(--oi-radius-tag, 999px); background: none; color: var(--oi-color-text-muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.theme-editor-mode button[aria-pressed='true'] { background: var(--oi-color-background); color: var(--oi-color-text); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1); }
.theme-editor-font { display: grid; grid-template-columns: 112px minmax(0, 1fr); align-items: center; gap: 10px; font-size: 13px; }
.theme-editor-font > span { color: var(--oi-color-text-muted); }
.theme-font-current { display: flex; align-items: center; gap: 10px; width: 100%; min-width: 0; padding: 6px 10px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); text-align: start; cursor: pointer; transition: border-color 0.15s; }
.theme-font-current:hover, .theme-font-current[aria-expanded='true'] { border-color: var(--oi-color-accent); }
.theme-font-current b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 500; }
.theme-font-current i { font-style: normal; font-size: 19px; line-height: 1; color: var(--oi-color-text-muted); }
.theme-font-current svg { flex: none; width: 12px; height: 12px; color: var(--oi-color-text-muted); transition: rotate 0.18s; }
.theme-font-current[aria-expanded='true'] svg { rotate: 180deg; }
.theme-font-panel { display: flex; flex-direction: column; gap: 10px; margin: -2px 0 4px; padding: 12px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); background: var(--oi-color-background); animation: theme-font-open 0.18s var(--oi-ease-spring, ease); }
@keyframes theme-font-open { from { opacity: 0; translate: 0 -4px; } }
.theme-font-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 6px; }
.theme-font-grid.device { max-height: 260px; overflow: auto; padding: 2px; }
.theme-font-item { position: relative; display: flex; min-width: 0; }
.theme-font-item[hidden] { display: none; }
.theme-font-card { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 8px 10px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); color: var(--oi-color-text); text-align: start; cursor: pointer; transition: border-color 0.15s, translate 0.2s var(--oi-ease-spring, ease); }
.theme-font-card:hover { border-color: var(--oi-color-accent); translate: 0 -1px; }
.theme-font-card[aria-pressed='true'] { border-color: var(--oi-color-accent); box-shadow: inset 0 0 0 1px var(--oi-color-accent); }
.theme-font-card b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; }
.theme-font-card span { overflow: hidden; white-space: nowrap; font-size: 20px; line-height: 1.3; color: var(--oi-color-text-muted); }
.theme-font-remove { position: absolute; top: 5px; inset-inline-end: 5px; width: 20px; height: 20px; display: grid; place-items: center; padding: 0; border: none; border-radius: 50%; corner-shape: round; background: var(--oi-color-surface3); color: var(--oi-color-text-muted); font: 13px/1 var(--oi-font-ui, var(--oi-font-body)); cursor: pointer; }
.theme-font-remove:hover { background: var(--oi-color-danger); color: var(--oi-color-background); }
.theme-font-head { margin: 2px 0 0; font-size: 11.5px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--oi-color-text-muted); }
.theme-font-device { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.theme-font-device input { flex: 1; min-width: 12em; padding: 5px 9px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); font: inherit; font-size: 13px; outline: none; }
.theme-font-device input:focus { border-color: var(--oi-color-accent); }
.theme-editor-text { min-width: 0; padding: 5px 9px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); font: inherit; font-size: 13px; outline: none; }
.theme-editor-text:focus { border-color: var(--oi-color-accent); box-shadow: 0 0 0 2px var(--oi-color-accent-soft); }
.theme-editor-text[aria-invalid='true'] { border-color: var(--oi-color-danger); }
.theme-font-device output { min-width: 2.6em; font-size: 20px; line-height: 1; text-align: center; color: var(--oi-color-text); }
.theme-font-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.theme-editor select { padding: 5px 8px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); font: inherit; font-size: 13px; }
.theme-editor input[type='range'] { width: 100%; accent-color: var(--oi-color-accent); }
.theme-editor-range { display: grid; grid-template-columns: minmax(0, 1fr) 3.5em; align-items: center; gap: 10px; }
.theme-editor-range output { color: var(--oi-color-text-muted); font: 12px var(--oi-font-code); text-align: end; }
.theme-glass-grid { display: grid; grid-template-columns: 112px 104px minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 10px 16px; font-size: 13px; }
.theme-glass-grid.off .theme-editor-range { opacity: 0.38; }
.theme-editor-link { justify-self: start; padding: 0; border: 0; background: none; color: var(--oi-color-accent); font: inherit; font-size: 12px; cursor: pointer; }
.theme-editor-link:hover { text-decoration: underline; }
.theme-backdrop-from { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--oi-color-text-muted); font-size: 12.5px; }
.theme-backdrop-from select { min-width: 0; height: 26px; padding: 0 26px 0 8px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23888' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m4.5 6.5 3.5 3.5 3.5-3.5'/%3E%3C/svg%3E") no-repeat right 7px center / 11px; color: var(--oi-color-text); font: inherit; line-height: 24px; appearance: none; cursor: pointer; }
@supports (appearance: base-select) { .theme-backdrop-from select { appearance: base-select; display: inline-flex; align-items: center; } .theme-backdrop-from select::picker-icon { display: none; } }
.theme-glass-grid > b { color: var(--oi-color-text-muted); font-size: 11.5px; font-weight: 600; }
.theme-glass-part { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.theme-glass-part b { font-weight: 550; }
.theme-glass-part small { color: var(--oi-color-text-muted); font-size: 11px; line-height: 1.3; }
.theme-glass-empty { color: var(--oi-color-text-muted); }
@media (max-width: 600px) { .theme-glass-grid { grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr); } .theme-glass-grid > span:first-child { display: none; } .theme-glass-part { grid-column: 1 / -1; flex-direction: row; gap: 8px; align-items: baseline; } }
.theme-wallpaper { display: grid; grid-template-columns: 168px minmax(0, 1fr); gap: 14px; align-items: start; }
.theme-wallpaper-preview { position: relative; height: 104px; overflow: hidden; border-radius: var(--oi-radius-block, 8px); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--oi-color-border) 70%, transparent); background: var(--oi-color-chrome, var(--oi-color-surface1)); }
.theme-wallpaper-preview > * { position: absolute; display: block; box-sizing: border-box; }
.theme-wallpaper-preview i { font-style: normal; }
.tw-side > i, .tw-tabs > i, .tw-page > i { display: block; }
.tw-ribbon { inset: 0 auto 0 0; width: 12px; background: color-mix(in srgb, var(--oi-color-chrome, var(--oi-color-surface1)) var(--oi-glass-frame, 100%), transparent); box-shadow: inset -1px 0 0 color-mix(in srgb, var(--oi-color-border) 70%, transparent); }
.tw-side { top: 0; bottom: 0; left: 12px; width: 44px; display: flex; flex-direction: column; gap: 5px; padding: 10px 6px; background: color-mix(in srgb, var(--oi-color-sidebar, var(--oi-color-chrome)) var(--oi-glass-sidebar, 100%), transparent); box-shadow: inset -1px 0 0 color-mix(in srgb, var(--oi-color-border) 70%, transparent); }
.tw-side i { height: 3px; border-radius: 2px; background: var(--oi-color-text-muted); opacity: 0.45; }
.tw-side i:first-child { width: 70%; background: var(--oi-color-accent); opacity: 0.85; }
.tw-tabs { top: 0; left: 56px; right: 0; height: 15px; padding: 4px 6px 0; background: color-mix(in srgb, var(--oi-color-chrome, var(--oi-color-surface1)) var(--oi-glass-frame, 100%), transparent); }
.tw-tabs i { width: 30px; height: 11px; border-radius: 3px 3px 0 0; background: color-mix(in srgb, var(--oi-color-page, var(--oi-color-background)) var(--oi-glass-page, 100%), transparent); }
.tw-page { top: 15px; left: 56px; right: 0; bottom: 0; display: grid; grid-template-columns: 1fr 1fr; align-content: start; gap: 5px; padding: 8px; background: color-mix(in srgb, var(--oi-color-page, var(--oi-color-background)) var(--oi-glass-page, 100%), transparent); }
.tw-page .tw-title { grid-column: 1 / -1; width: 55%; height: 5px; border-radius: 2px; background: var(--oi-color-text); }
.tw-page .tw-card { height: 30px; border-radius: max(0px, min(6px, var(--oi-radius-card, 10px) - 4px)); background: color-mix(in srgb, var(--oi-color-card, var(--oi-color-surface1)) var(--oi-glass-card, 100%), transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--oi-color-border) 80%, transparent); }
.tw-page .tw-block { grid-column: 1 / -1; height: 12px; border-radius: max(0px, min(5px, var(--oi-radius-block, 8px) - 3px)); background: color-mix(in srgb, var(--oi-color-surface2) var(--oi-glass-block, 100%), transparent); }
.theme-wallpaper-side { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.theme-wallpaper-side .theme-editor-note { flex: none; }
@media (max-width: 560px) { .theme-wallpaper { grid-template-columns: minmax(0, 1fr); } }
.theme-corner-list { display: flex; flex-direction: column; gap: 6px; }
.theme-corner { display: grid; grid-template-columns: 78px minmax(0, 1fr) minmax(130px, 34%); grid-template-areas: 'picture name range' 'picture note range'; align-items: center; column-gap: 12px; row-gap: 1px; padding: 7px 10px 7px 7px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); }
.theme-corner > b { grid-area: name; align-self: end; font-size: 13px; font-weight: 600; }
.theme-corner > small { grid-area: note; align-self: start; color: var(--oi-color-text-muted); font-size: 11.5px; line-height: 1.35; }
.theme-corner > .theme-editor-range { grid-area: range; }
.theme-corner-picture { grid-area: picture; height: 52px; display: flex; align-items: center; justify-content: center; gap: 4px; overflow: hidden; border-radius: max(0px, var(--oi-radius-control, 6px) - 2px); background: var(--oi-color-page, var(--oi-color-surface1)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--oi-color-border) 70%, transparent); }
.theme-corner-picture i { display: block; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--oi-color-text-muted) 45%, transparent); }
/* a block's gradient and corners: rows beside its colors */
.theme-block-token.gradient i { background-color: transparent; }
.theme-block-token.corner { cursor: default; }
.theme-block-token.corner i { background: var(--oi-color-accent); box-shadow: none; }
/* its slider on a line of its own under its name, so the name stays whole */
.theme-block-token.corner { row-gap: 2px; }
.theme-block-token.corner input { grid-column: 2 / -1; width: 100%; height: 14px; margin: 0; accent-color: var(--oi-color-accent); }
.theme-editor-swatch.gradient i { background-color: transparent; }
.theme-corner-picture .tc-text { display: flex; align-items: center; gap: 3px; }
.theme-corner-picture .tc-text i { width: 10px; }
.tc-inline { padding: 5px 4px; border-radius: var(--oi-radius-inline, 4px); background: var(--oi-color-surface3, var(--oi-color-surface2)); }
.theme-corner-picture .tc-inline i { width: 16px; background: var(--oi-color-text-muted); }
.tc-control { padding: 8px 12px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); }
.theme-corner-picture .tc-control i { width: 22px; background: var(--oi-color-text-muted); }
.tc-stack { display: flex; flex-direction: column; gap: 4px; width: 58px; }
.tc-highlight { display: block; padding: 4px; border: 1.5px solid var(--oi-color-accent); border-radius: var(--oi-radius-highlight, 6px); }
.tc-block { display: flex; flex-direction: column; justify-content: center; gap: 5px; width: 56px; height: 34px; padding: 0 8px; box-sizing: border-box; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); background: var(--oi-color-surface2); }
.tc-block i:last-child { width: 60%; }
.tc-card { width: 28px; height: 38px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-card, 10px); background: var(--oi-color-surface1); }
.tc-card + .tc-card { height: 28px; align-self: center; }
.tc-menu { display: flex; flex-direction: column; gap: 5px; width: 46px; padding: 7px; box-sizing: border-box; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 8px); background: var(--oi-color-background); box-shadow: 0 3px 10px rgba(0, 0, 0, 0.1); }
.tc-window { display: flex; flex-direction: column; gap: 5px; width: 64px; height: 42px; padding: 0 0 6px; box-sizing: border-box; overflow: hidden; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-window, 12px); background: var(--oi-color-background); box-shadow: 0 3px 10px rgba(0, 0, 0, 0.1); }
.tc-window b { height: 10px; background: var(--oi-color-chrome, var(--oi-color-surface2)); border-bottom: 1px solid var(--oi-color-border); }
.tc-window i { margin: 0 9px; }
.tc-tag { padding: 6px 8px; border-radius: var(--oi-radius-tag, 999px); background: var(--oi-color-accent-soft); }
.theme-corner-picture .tc-tag i { width: 14px; height: 3px; background: var(--oi-color-accent); }
@media (max-width: 560px) {
	.theme-corner { grid-template-columns: 64px minmax(0, 1fr); grid-template-areas: 'picture name' 'picture note' 'range range'; row-gap: 4px; }
	.theme-corner-picture { width: 64px; }
}
.theme-editor-group { margin: 4px 0 0; font-size: 11.5px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--oi-color-text-muted); }
.theme-editor-foot { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding-top: 10px; border-top: 1px solid var(--oi-color-border); }
.theme-editor-note { flex: 1; min-width: 12em; margin: 0; color: var(--oi-color-text-muted); font-size: 12px; }
.theme-editor-button { padding: 5px 12px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); font: inherit; font-size: 13px; cursor: pointer; }
.theme-editor-button.danger { color: var(--oi-color-danger); }
.theme-editor-button.danger.sure { border-color: var(--oi-color-danger); background: var(--oi-color-danger); color: var(--oi-color-background); }
/* a phone: what is pressed is a finger's size */
@media (max-width: 640px) {
	.theme-editor-nav button { min-height: 36px; }
	.theme-editor-chip-row { gap: 6px; }
	.theme-editor-chip, .theme-editor-button, .theme-editor-select, .theme-editor select { min-height: 34px; }
	.theme-editor select { align-items: center; }
	.theme-editor-chip { min-width: 34px; }
	.theme-editor-mode button { min-height: 32px; }
	.theme-editor-link { min-height: 30px; font-size: 13px; }
	.theme-status-remove, .theme-palette-chip .theme-status-remove { width: 30px; height: 30px; margin-block: -2px; }
	.theme-status-add { min-width: 34px; height: 34px; }
	.theme-glass-grid { gap: 6px 12px; }
}
.theme-editor-problem { color: var(--oi-color-danger); font-size: 12.5px; }
.theme-editor-problem:empty { display: none; }
@media (max-width: 640px) { .theme-editor-head, .theme-block { grid-template-columns: 1fr; } .theme-editor-line, .theme-editor-font { grid-template-columns: 1fr; gap: 4px; } }
`;

/** `Color.TextMuted` → `--oi-color-text-muted` (as the app names theme variables). */
/** A gradient a theme keeps (Color.Gradient, Plot.Gradient): edited with the gradient picker, not a color. */
function isGradientToken(token: string): boolean {
	return token !== 'Wallpaper.Gradient' && /\.Gradient$/.test(token);
}

/** A block's corner token (Plot.DotRadius): a slider in its Block part, not a color. */
function isCornerToken(token: string): boolean {
	return /^[A-Z][A-Za-z0-9]*\.[A-Z][A-Za-z0-9]*Radius$/.test(token);
}

/** Any CSS color as `#rrggbb` (what the page draws it as), for the swatches. */
function hexOf(css: string): string | undefined {
	const hex = normalizeHex(css);
	if (hex) return hex;
	if (!css) return undefined;
	const probe = document.createElement('span');
	probe.style.color = css;
	document.body.append(probe);
	const value = getComputedStyle(probe).color;
	probe.remove();
	// see-through (a table's stripe left off) has no hex: shown as none
	if (/rgba\([^)]*,\s*0\)$|transparent/.test(value)) return undefined;
	const match = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(value);
	if (match) return `#${match.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
	// a mix of colors comes back as color(srgb 0.6 0.3 0.2), each part from 0 to 1
	const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?/.exec(value);
	if (!srgb || srgb[4] === '0') return undefined;
	return `#${srgb.slice(1, 4).map((part) => Math.round(Math.min(1, Math.max(0, Number(part))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** What takes an editor's keys away again, by the element it was opened in. */
const stopMap = new WeakMap<HTMLElement, () => void>();

/** A step of the editor's history: the theme, and the mode being edited, as they were. */
interface Step {
	theme: ThemeDefinition;
	mode: ThemeMode;
	key: string;
	time: number;
}

/** The editor open on a theme, by its name: a step of the app's history taken back shows there (false: none open). */
const liveMap = new Map<string, (theme: ThemeDefinition, mode: ThemeMode) => boolean>();

/** Where an editor was, by theme: opened again (Setting drawn again after its own undo), it comes back as it was. */
/**
 * Where the editor was last, whatever the theme: switching themes (Ctrl+Shift+L, a card) keeps it on the
 * same part, kind of block, rule, and open font, as if only the theme under it changed.
 */
/** The focus-out listener of the editor mounted in a container (focusout has no on-property to replace). */
const focusOutMap = new WeakMap<HTMLElement, (event: FocusEvent) => void>();
let lastView: { part?: Part; blockModule?: string; codeRule?: string; fontOpen?: string } = {};
/** Forgets where the editor was (a test's fresh start). */
export function forgetEditorView(): void {
	lastView = {};
}
const sessionMap = new Map<string, { undoList: Step[]; redoList: Step[]; part: Part; blockModule: string | undefined; codeRule: string | undefined; fontOpen: string | undefined; deviceFontList: string[] | undefined }>();

/** A font file's name as a family name: `inter-var.woff2` → `InterVar`. */
function familyOf(fileName: string): string {
	const name = fileName
		.replace(/\.[^.]+$/, '')
		.split(/[^A-Za-z0-9]+/)
		.filter(Boolean)
		.map((part) => part[0]!.toUpperCase() + part.slice(1))
		.join('');
	return /^[A-Z]/.test(name) ? name : `Font${name}`;
}

/** The first family a font token names (`'Inter', system-ui` → `Inter`). */
function firstFamily(css: string): string {
	return (css.split(',')[0] ?? '').trim().replace(/^['"]|['"]$/g, '');
}

/** Whether a font of that name is on this device: text drawn in it is not as wide as in the fallback. */
function onDevice(family: string): boolean {
	const canvas = document.createElement('canvas').getContext?.('2d');
	if (!canvas) return true;
	const sample = 'mmmmmmmmmmlliWW@#0';
	return ['monospace', 'serif', 'sans-serif'].some((generic) => {
		canvas.font = `32px ${generic}`;
		const plain = canvas.measureText(sample).width;
		canvas.font = `32px "${family}", ${generic}`;
		return canvas.measureText(sample).width !== plain;
	});
}

const deviceFamilyPattern = /^[\p{L}\p{N} ._-]{1,60}$/u;
const fontFileLimit = 2 * 1024 * 1024;
const crossMark = '<svg viewBox="0 0 16 16" width="8" height="8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
const plusMark = '<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';
const chevron = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** Lays the editor of a theme of yours into `container`. */
export function mountThemeEditor(container: HTMLElement, option: ThemeEditorOption): void {
	installStyle('oi-theme-editor', editorStyle);
	const { library, context } = option;
	const start = library.ownTheme(option.name);
	const builtIn = start ? undefined : context.themeList().find((item) => item.name === option.name);
	if (!start && !builtIn) {
		container.innerHTML = `<p class="theme-editor-problem">${escapeHtml(t('There is no theme “{name}”.', { name: option.name }))}</p>`;
		return;
	}
	/**
	 * A built-in theme shows as it is, so you can look through its choices; the first change makes it a
	 * theme of yours (`MyClassic`, built on it, on this device) and goes on there. Its name while it is built in.
	 */
	let draft: string | undefined = start ? undefined : option.name;
	let theme: ThemeDefinition = start ? structuredClone(start) : { name: builtIn!.name, mode: builtIn!.mode, base: builtIn!.name, token: {}, ...(builtIn!.color ? { color: { Light: {}, Dark: {} } } : {}) };
	let where = library.whereOf(theme.name) ?? 'Device';
	let mode: ThemeMode = context.theme().mode;
	const session = sessionMap.get(theme.name);
	let part: Part = partOf(option.part) ?? partOf(lastView.part) ?? partOf(session?.part) ?? 'Layout';
	/** The kind of block the Block part shows. */
	let blockModule = option.block ?? lastView.blockModule ?? session?.blockModule;
	/** The Code rule being edited (its id, `Code.<id>.*`), undefined for every language (a theme without it: every language). */
	let codeRule: string | undefined = option.part ? undefined : (lastView.codeRule ?? session?.codeRule);
	/** The field to name a new rule is showing. */
	let codeRuleAdding = false;
	/** Names that didn't go in: as typed, and why, said under their field ('' the new rule's). */
	let codeRuleError: { rule: string; text: string; message: string } | undefined;
	/** The font being chosen (its list open under it), and the fonts of this device once asked for. */
	let fontOpen = option.part ? undefined : (lastView.fontOpen ?? session?.fontOpen);
	let deviceFontList = session?.deviceFontList;
	/** The list of status bar items to add is open (under its +). */
	/** Which chip row's + list is open (the status bar's, the ribbon's, the view header's). */
	let addOpen: ListKind | undefined;
	/** Ctrl+Z is the editor's: the last press was in it, or the last change came from it (a color picked in the Palette's menu, outside it). */
	let workingHere = true;
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	/** Earlier versions of the theme and mode, for Undo (and Redo); a change within a moment of the last of its kind joins it. */
	const undoList: Step[] = session?.undoList ?? [];
	const redoList: Step[] = session?.redoList ?? [];
	const keepSession = (): void => {
		sessionMap.set(theme.name, { undoList, redoList, part, blockModule, codeRule, fontOpen, deviceFontList });
		lastView = { part, blockModule, codeRule, fontOpen };
	};
	// the theme being edited is the one in use, so every change shows at once (Setting picked it already)
	context.applyTheme(theme.name, { history: false });

	const problem = (text: string): void => {
		const element = container.querySelector<HTMLElement>('.theme-editor-problem');
		if (element) element.textContent = text;
	};
	/** Shows the theme at once and writes it where it lives a moment after the last change. */
	const persist = (): void => {
		library.preview(theme);
		option.onChange();
		clearTimeout(saveTimer);
		const snapshot = theme;
		saveTimer = setTimeout(() => {
			// taken away since (its making undone): not written back
			if (!library.isOwn(snapshot.name)) return;
			void library.save(snapshot, where).then(option.onChange, (error: unknown) => problem(error instanceof Error ? error.message : String(error)));
		}, 400);
	};
	/** A name for a copy of a built-in theme: `MyClassic`, else with a number. */
	const freeName = (builtInName: string): string => {
		const taken = new Set(context.themeList().map((item) => item.name));
		let name = `My${builtInName}`;
		for (let index = 2; taken.has(name); index++) name = `My${builtInName}${index}`;
		return name;
	};
	/** Setting drawn again (its page, the gallery, this editor on the theme in use), after a theme came or went. */
	const redrawSetting = (): void => {
		option.onChange();
		document.dispatchEvent(new Event('oi-setting-redraw'));
	};
	/** The theme and mode as they are go on the undo list (a change of the same kind within a moment joins the last). */
	const remember = (key: string): void => {
		const now = Date.now();
		const last = undoList[undoList.length - 1];
		if (!last || last.key !== key || now - last.time > 700) undoList.push({ theme, mode, key, time: now });
		else last.time = now;
		redoList.length = 0;
		workingHere = true;
	};
	/** Shows a mode (the app follows, so the mode being edited is the one you see), not as a step of Setting's undo. */
	const showMode = (next: ThemeMode): void => {
		mode = next;
		context.applyTheme(next, { history: false });
	};
	/**
	 * The app's history, when there is one: each change is a step of the page's Ctrl+Z too (in order with
	 * note edits and settings), and the editor's arrows and Ctrl+Z take back the same steps.
	 */
	const shared = context.history;
	/** A theme and mode as they were: in this editor if it is open on it, else written where the theme lives. */
	const live = (next: ThemeDefinition, nextMode: ThemeMode): boolean => {
		if (!container.isConnected || !container.firstChild) return false;
		theme = next;
		persist();
		if (nextMode !== mode) showMode(nextMode);
		render();
		return true;
	};
	liveMap.set(theme.name, live);
	const restore = (next: ThemeDefinition, nextMode: ThemeMode): void => {
		// a theme renamed or deleted since: nothing to go back to
		if (!library.ownTheme(next.name)) return;
		if (liveMap.get(next.name)?.(next, nextMode)) return;
		library.preview(next);
		void library.save(next, library.whereOf(next.name) ?? 'Device').then(option.onChange, () => undefined);
		if (context.theme().name === next.name && context.theme().mode !== nextMode) context.applyTheme(nextMode, { history: false });
	};
	/**
	 * The first change to a built-in theme: a theme of yours made with it, built on the built-in one, and
	 * put in use, as one step (Ctrl+Z takes the copy away and goes back to the built-in theme).
	 */
	const makeCopy = (key: string, next: ThemeDefinition, redraw: boolean): void => {
		const builtInName = draft!;
		const name = freeName(builtInName);
		const copy: ThemeDefinition = { ...next, name, base: builtInName };
		delete (copy as { explain?: string }).explain;
		delete (copy as { origin?: string }).origin;
		draft = undefined;
		theme = copy;
		where = 'Device';
		undoList.length = 0;
		redoList.length = 0;
		liveMap.set(name, live);
		// shown at once (so it can be the theme in use), written a moment later
		persist();
		context.applyTheme(name, { history: false });
		shared?.record(
			`Theme:${name}:${key}`,
			() => {
				if (!library.isOwn(name)) return;
				void library.remove(name).then(() => {
					context.applyTheme(builtInName, { history: false });
					redrawSetting();
				});
			},
			() =>
				void library.save(copy, 'Device').then(() => {
					context.applyTheme(name, { history: false });
					redrawSetting();
				}),
		);
		option.onChange();
		if (redraw) render();
		else drawFrame();
	};
	/** A change: the theme before it goes on the undo list, the new one shows and is kept. */
	const change = (key: string, next: ThemeDefinition, redraw = true): void => {
		if (draft) return makeCopy(key, next, redraw);
		const before = theme;
		const beforeMode = mode;
		remember(key);
		theme = next;
		const nowMode = mode;
		shared?.record(`Theme:${next.name}:${key}`, () => restore(before, beforeMode), () => restore(next, nowMode));
		persist();
		if (redraw) render();
		else drawHead();
	};
	/** Whether the arrows have a step to take: the app's history, else the editor's own. */
	const canStep = (kind: 'Undo' | 'Redo'): boolean => (shared ? shared.can(kind) : (kind === 'Undo' ? undoList : redoList).length > 0);
	const history = (kind: 'Undo' | 'Redo'): void => {
		if (shared) {
			shared.step(kind);
			return;
		}
		const step = (kind === 'Undo' ? undoList : redoList).pop();
		if (!step) return;
		(kind === 'Undo' ? redoList : undoList).push({ theme, mode, key: kind, time: 0 });
		const themeChanged = step.theme !== theme;
		theme = step.theme;
		if (themeChanged) persist();
		// a step back over Light and Dark goes back to the mode it was in
		if (step.mode !== mode) showMode(step.mode);
		render();
	};

	/** What a token is now on screen (the theme in use is this one). */
	const shown = (token: string): string => {
		const style = getComputedStyle(document.documentElement);
		const value = style.getPropertyValue(tokenVariable(token)).trim();
		// a token that follows another (Color.TextShadow: the page's): that one's value
		const follow = /^var\((--oi-[a-z0-9-]+)\)$/.exec(value);
		return follow ? style.getPropertyValue(follow[1]!).trim() : value;
	};
	const ownColor = (token: string): string | undefined => theme.color?.[mode]?.[token] ?? theme.token[token];
	const withToken = (token: string, value: string | undefined, perMode: boolean): ThemeDefinition => {
		if (perMode && theme.color) {
			const set = { ...(theme.color[mode] ?? {}) };
			if (value) set[token] = value;
			else delete set[token];
			return { ...theme, color: { ...theme.color, [mode]: set } };
		}
		const next = { ...theme.token };
		if (value) next[token] = value;
		else delete next[token];
		return { ...theme, token: next };
	};
	const layoutNow = (key: string): string => theme.layout?.[key] ?? context.themeList().find((item) => item.name === theme.base)?.layout?.[key] ?? themeLayoutChoice[key]![0]!;
	const tokenNow = (token: string): string => theme.token[token] ?? shown(token);
	/** The items each chip row can hold: the status bar's, the ribbon's buttons, the view header's. */
	const itemListOf = (kind: BarKind): readonly { id: string; title: string; on: boolean }[] =>
		(kind === 'Status' ? option.statusItemList : kind === 'Ribbon' ? option.ribbonItemList : option.headerItemList) ?? [];
	const fieldOf = (kind: BarKind): 'status' | 'ribbon' | 'header' => (kind === 'Status' ? 'status' : kind === 'Ribbon' ? 'ribbon' : 'header');
	/** A row's items in this theme, in order: its list (or a theme's it builds on), else the app's own. */
	const listNow = (kind: ListKind): string[] => {
		if (isPalette(kind)) return [...new Set((theme.token[`Ink.${kind}`] ?? shown(`Ink.${kind}`)).split(',').map((item) => item.trim()).filter(Boolean))];
		const field = fieldOf(kind);
		const themeMap = new Map(context.themeList().map((each) => [each.name, each]));
		const seen = new Set<ThemeDefinition>();
		for (let at: ThemeDefinition | undefined = theme; at && !seen.has(at); at = at.base ? themeMap.get(at.base) : undefined) {
			seen.add(at);
			if (at[field]) return [...at[field]!];
		}
		return itemListOf(kind)
			.filter((item) => item.on)
			.map((item) => item.id);
	};
	/** A row's list changed: one step of Ctrl+Z. */
	const setList = (kind: ListKind, key: string, list: readonly string[]): void =>
		// (the last color taken away: the base theme's are back)
		isPalette(kind) ? change(`${kind}:${key}`, withToken(`Ink.${kind}`, [...new Set(list)].join(', ') || undefined, false)) : change(`${fieldOf(kind)}:${key}`, { ...theme, [fieldOf(kind)]: [...list] });
	/** The words of each row. */
	const listWord = (kind: BarKind, name = ''): { title: string; explain: string; empty: string; add: string; remove: string } =>
		kind === 'Status'
			? {
					title: t('Status bar'),
					explain: t('What the bar at the bottom shows in this theme, left to right. Drag one to move it; + adds one of the others, as modules and plugins add their own.'),
					empty: t('Nothing: the bar is hidden.'),
					add: t('Add to the bar'),
					remove: t('Take {name} off the bar', { name }),
				}
			: kind === 'Ribbon'
				? {
						title: t('Ribbon buttons'),
						explain: t('The ribbon’s buttons in this theme, in order. Drag one to move it; + adds one of the others, a plugin’s too. Setting and the guide always stay.'),
						empty: t('Only Setting and the guide.'),
						add: t('Add to the ribbon'),
						remove: t('Take {name} off the ribbon', { name }),
					}
				: {
						title: t('Header buttons'),
						explain: t('The buttons above the note in this theme.'),
						empty: t('None: the title alone.'),
						add: t('Add to the header'),
						remove: t('Take {name} off the header', { name }),
					};
	/**
	 * A row of chips, as tags are added: what it shows, a chip each (× takes one off; drag one to move it),
	 * then + for the rest. An item whose module is off stays in the list, unseen.
	 */
	const listHtml = (kind: BarKind): string => {
		const list = itemListOf(kind);
		if (list.length === 0) return '';
		const word = listWord(kind);
		const byId = new Map(list.map((item) => [item.id, item]));
		const shownList = listNow(kind).filter((id) => byId.has(id));
		const restList = list.filter((item) => !shownList.includes(item.id));
		return (
			`<h5 class="theme-editor-group">${escapeHtml(word.title)}</h5>` +
			`<p class="theme-editor-explain">${escapeHtml(word.explain)}</p>` +
			`<div class="theme-status-row" role="list" data-list="${kind}">` +
			shownList
				.map((id) => {
					const title = byId.get(id)!.title;
					return `<span class="theme-status-chip" role="listitem" data-list="${kind}" data-status-id="${escapeHtml(id)}" title="${escapeHtml(t('Drag to move'))}"><span>${escapeHtml(title)}</span><button type="button" class="theme-status-remove" data-list="${kind}" data-status-remove="${escapeHtml(id)}" aria-label="${escapeHtml(listWord(kind, title).remove)}">${crossMark}</button></span>`;
				})
				.join('') +
			(shownList.length === 0 ? `<span class="theme-status-empty">${escapeHtml(word.empty)}</span>` : '') +
			(restList.length
				? `<span class="theme-status-add-holder"><button type="button" class="theme-status-add" data-list="${kind}" data-status-add aria-haspopup="menu" aria-expanded="${addOpen === kind}" title="${escapeHtml(word.add)}" aria-label="${escapeHtml(word.add)}">${plusMark}</button>` +
					(addOpen === kind ? `<span class="theme-status-menu" role="menu">${restList.map((item) => `<button type="button" role="menuitem" data-list="${kind}" data-status-pick="${escapeHtml(item.id)}">${escapeHtml(item.title)}</button>`).join('')}</span>` : '') +
					'</span>'
				: '') +
			'</div>'
		);
	};
	/** The palettes of yours the bar has in this theme instead of its own colors. */
	const barUsed = (): Partial<Record<PaletteKind, string>> => {
		const each = readStoredJson<Record<string, Partial<Record<PaletteKind, string>> | undefined>>(storageOf(context), barPaletteKey, {})[theme.name];
		return each && typeof each === 'object' ? each : {};
	};
	/** Ink's palettes in the Palette's own panel, in place: one element each, kept from one drawing to the next (what is picked stays). */
	const panelMap = new Map<PaletteKind, { element: HTMLElement; panel: { refresh(): void; destroy(): void } }>();
	/** (each change made there its own step of Ctrl+Z: a key of its own, never joined to the one before) */
	let panelStep = 0;
	const placePanel = (): void => {
		for (const slot of container.querySelectorAll<HTMLElement>('[data-palette-panel]')) {
			const kind = slot.dataset.palettePanel === 'Highlighter' ? 'Highlighter' : 'Pen';
			let held = panelMap.get(kind);
			const mount = context.extension<ColorPicker>(colorPickerExtension)?.mount;
			if (held) held.panel.refresh();
			else if (mount) {
				const element = document.createElement('div');
				element.dataset.paletteFor = kind;
				held = { element, panel: mount(element, { get name() { return kind === 'Pen' ? theme.name : tr`${theme.name} highlighter`; }, token: `Ink.${kind}`, colorList: () => listNow(kind), write: (list) => setList(kind, `panel:${++panelStep}`, list) }) };
				panelMap.set(kind, held);
			}
			if (held) slot.replaceWith(held.element);
		}
	};
	/**
	 * One of Ink's palettes: the Palette's panel (a click has the field change a color, Edit takes them away, a palette of yours
	 * gives its colors); without it, each color as it draws (click to change it, × to take it away), then + for another.
	 */
	const paletteHtml = (kind: PaletteKind, title: string, explain: string): string => {
		const list = listNow(kind);
		const inPanel = context.extension<ColorPicker>(colorPickerExtension)?.mount !== undefined;
		const picture = (color: string): string => {
			const css = paintOn(color) ?? `var(${tokenVariable(`Color.${color}`)})`;
			return kind === 'Pen'
				? `<svg width="30" height="20" viewBox="0 0 30 20" fill="none" stroke="${escapeHtml(css)}" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M3 14C7 3 11 3 11 9s4 6 7 0 6-5 9-2"/></svg>`
				: `<svg width="30" height="20" viewBox="0 0 30 20" aria-hidden="true"><path d="M5 10h20" stroke="${escapeHtml(css)}" stroke-width="13" stroke-linecap="round"/><text x="15" y="14.500" text-anchor="middle" style="font:600 12px var(--oi-font-body)" fill="#1f1d1a">${'Aa'}</text></svg>`;
		};
		const own = theme.token[`Ink.${kind}`] !== undefined;
		// whether the bar has a palette of yours instead of these, in this theme
		const used = barUsed()[kind];
		// (another theme's, `Theme:Desk`, or one of yours)
		const barHas = used === undefined ? undefined : used.startsWith(themePaletteMark) ? (context.themeList().some((item) => themePaletteMark + item.name === used) ? used.slice(themePaletteMark.length) : undefined) : context.extension<PaletteAccess>(paletteExtension)?.list().some((item) => item.name === used) ? used : undefined;
		return (
			`<h5 class="theme-editor-group">${escapeHtml(title)}</h5><p class="theme-editor-explain">${escapeHtml(explain)}</p>` +
			(inPanel ? `<div data-palette-panel="${kind}"></div><div class="theme-palette-row">` : `<div class="theme-status-row" role="list" data-list="${kind}">`) +
			(inPanel ? '' : list
				.map(
					(color) =>
						`<span class="theme-status-chip theme-palette-chip" role="listitem" data-list="${kind}" data-status-id="${escapeHtml(color)}">` +
						`<button type="button" class="theme-palette-color" data-list="${kind}" data-palette="${escapeHtml(color)}" title="${escapeHtml(t('Click to change it, drag to move it'))}">${picture(color)}<span data-oi-literal>${escapeHtml(color)}</span></button>` +
						`<button type="button" class="theme-status-remove" data-list="${kind}" data-status-remove="${escapeHtml(color)}" title="${escapeHtml(t('Take this color away'))}" aria-label="${escapeHtml(t('Take this color away'))}">${crossMark}</button></span>`,
				)
				.join('') +
				`<button type="button" class="theme-status-add" data-list="${kind}" data-palette-add title="${escapeHtml(t('Add a color'))}" aria-label="${escapeHtml(t('Add a color'))}">${plusMark}</button>`) +
			// the text's own color, when it was taken away (it is no hex code to pick)
			(kind === 'Pen' && !list.includes('Text') ? `<button type="button" class="theme-status-add theme-palette-add" data-palette-text title="${escapeHtml(t('The text’s own color'))}" data-oi-literal>${'Text'}</button>` : '') +
			(inPanel ? '' : '</div><div class="theme-palette-row">') +
			(own ? `<button type="button" class="theme-editor-link" data-palette-reset="${kind}">${escapeHtml(t('Back to the base theme’s'))}</button>` : '') +
			'</div>' +
			(barHas ? `<p class="theme-editor-explain">${escapeHtml(tr`In this theme the bar has “${barHas}” instead of these.`)} <button type="button" class="theme-editor-link" data-palette-bar="${kind}">${escapeHtml(t('Use the theme’s'))}</button></p>` : '')
		);
	};
	const statusHtml = (): string => listHtml('Status') + listHtml('Ribbon') + listHtml('Header');
	/** The list of items to add, closed (a press elsewhere, Escape). */
	const closeStatusMenu = (): void => {
		addOpen = undefined;
		container.querySelector('.theme-status-menu')?.remove();
		container.querySelector('[data-status-add]')?.setAttribute('aria-expanded', 'false');
	};
	/** A status chip being dragged: where it would go (before that item; null: last). */
	let statusDrag: { kind: ListKind; id: string; pointerId: number; startX: number; startY: number; moving: boolean; before: string | null; chip: HTMLElement; ghost?: DragGhost } | undefined;
	const statusChipList = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>(`.theme-status-chip[data-list="${statusDrag?.kind ?? 'Status'}"]`)];
	const onStatusMove = (event: PointerEvent): void => {
		const drag = statusDrag;
		if (!drag || event.pointerId !== drag.pointerId) return;
		if (!drag.moving) {
			if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
			drag.moving = true;
			drag.ghost = startDragGhost(drag.chip, drag.startX, drag.startY);
			drag.chip.setAttribute('data-dragging', '');
			closeStatusMenu();
		}
		event.preventDefault();
		drag.ghost?.move(event.clientX, event.clientY);
		container.querySelector('.theme-status-drop')?.remove();
		// the first chip whose middle is right of (or below) the pointer
		const chipList = statusChipList();
		let target: HTMLElement | undefined;
		for (const chip of chipList) {
			const rect = chip.getBoundingClientRect();
			if (event.clientY < rect.top || (event.clientY <= rect.bottom && event.clientX < rect.left + rect.width / 2)) {
				target = chip;
				break;
			}
		}
		drag.before = target?.dataset.statusId ?? null;
		const marker = Object.assign(document.createElement('span'), { className: 'theme-status-drop' });
		if (target) target.before(marker);
		else (chipList.at(-1) ?? container.querySelector(`.theme-status-row[data-list="${drag.kind}"]`))?.after(marker);
	};
	const onStatusUp = (event: PointerEvent): void => {
		const drag = statusDrag;
		if (!drag || event.pointerId !== drag.pointerId) return;
		statusDrag = undefined;
		window.removeEventListener('pointermove', onStatusMove);
		window.removeEventListener('pointerup', onStatusUp);
		window.removeEventListener('pointercancel', onStatusUp);
		drag.ghost?.end(event.type === 'pointercancel' ? null : container.querySelector('.theme-status-drop'));
		drag.chip.removeAttribute('data-dragging');
		container.querySelector('.theme-status-drop')?.remove();
		if (!drag.moving || event.type === 'pointercancel') return;
		// (let go on itself: the press was a drag, not a click on the color in it)
		const stopClick = (click: Event): void => click.stopPropagation();
		container.addEventListener('click', stopClick, true);
		setTimeout(() => container.removeEventListener('click', stopClick, true));
		const list = listNow(drag.kind).filter((id) => id !== drag.id);
		const at = drag.before === null ? -1 : list.indexOf(drag.before);
		list.splice(at < 0 ? list.length : at, 0, drag.id);
		if (list.join() !== listNow(drag.kind).join()) setList(drag.kind, 'move', list);
	};

	const chipRow = (data: string, list: readonly { value: string; title: string }[], current: string): string =>
		`<div class="theme-editor-chip-row" role="radiogroup">${list.map((item) => `<button type="button" class="theme-editor-chip" ${data} data-value="${escapeHtml(item.value)}" aria-pressed="${item.value === current}">${escapeHtml(item.title)}</button>`).join('')}</div>`;
	const line = (title: string, controlHtml: string): string => `<div class="theme-editor-line"><span>${escapeHtml(t(title))}</span>${controlHtml}</div>`;
	const chipOf = (hex: string | undefined): string => `<i${hex ? ` style="background:${escapeHtml(hex)}"` : ' class="none"'}></i>`;
	const ownTip = (own: string | undefined): string => escapeHtml(own ? t('Yours; right-click to take it back') : t('From the base theme'));
	const swatch = (token: string, title: string, explain: string): string => {
		const own = ownColor(token);
		const hex = hexOf(own ?? shown(token));
		return `<button type="button" class="theme-editor-swatch" data-color="${escapeHtml(token)}"${own ? ' data-own' : ''} title="${ownTip(own)}">${chipOf(hex)}<b>${escapeHtml(title)}</b><small>${escapeHtml(hex ?? t('None'))}</small><span>${escapeHtml(explain)}</span></button>`;
	};
	/** A color to start from (Background or Accent): the color it is now, the rest made from it. */
	const seedSwatch = (seed: 'Background' | 'Accent', token: string, explain: string): string => {
		const hex = hexOf(shown(token));
		return `<button type="button" class="theme-editor-swatch" data-seed="${seed}">${chipOf(hex)}<b>${escapeHtml(t(seed))}</b><small>${escapeHtml(hex ?? t('None'))}</small><span>${escapeHtml(t(explain))}</span></button>`;
	};
	/** A color as a small chip and its hex, the size of a slider's row (its name said beside it). */
	/** A choice among words for a token (core/render choiceTokenMap): its first is what a theme saying nothing gets. */
	const choiceRow = (title: string, token: string, list: readonly string[]): string =>
		line(title, chipRow(`data-token="${token}"`, list.map((value) => ({ value, title: t(value) })), theme.token[token] ?? list[0]!));
	/** Values for a token in steps (sizes, widths); the first, empty, leaves it to the theme it builds on. */
	const stepRow = (title: string, token: string, list: readonly string[]): string =>
		line(title, chipRow(`data-token="${token}"`, [{ value: '', title: t('Auto') }, ...list.map((value) => ({ value, title: value }))], theme.token[token] ?? ''));
	/** A select for a token (an empty choice leaves it to the theme it builds on). */
	const tokenSelect = (token: string, title: string, list: readonly string[]): string =>
		`<select class="theme-editor-select" data-token-select="${escapeHtml(token)}" aria-label="${escapeHtml(title)}"><option value="">${escapeHtml(t('Auto'))}</option>${list.map((value) => `<option${theme.token[token] === value ? ' selected' : ''}>${escapeHtml(value)}</option>`).join('')}</select>`;
	/** Each heading level its own size, weight, and color (Heading.H2.Size, …), else the shared ones. */
	const headingTable = (): string =>
		`<table class="theme-editor-heading-table"><thead><tr><th></th><th>${escapeHtml(t('Size'))}</th><th>${escapeHtml(t('Weight'))}</th><th>${escapeHtml(t('Color'))}</th></tr></thead><tbody>` +
		[1, 2, 3, 4, 5, 6]
			.map(
				(level) =>
					`<tr><th>H${level}</th><td>${tokenSelect(`Heading.H${level}.Size`, `H${level} ${t('Size')}`, ['2.4em', '2em', '1.8em', '1.6em', '1.45em', '1.3em', '1.2em', '1.1em', '1em', '0.9em'])}</td>` +
					`<td>${tokenSelect(`Heading.H${level}.Weight`, `H${level} ${t('Weight')}`, ['400', '500', '600', '700', '800'])}</td>` +
					`<td>${smallSwatch(`Heading.H${level}.Color`, `H${level} ${t('Color')}`)}</td></tr>`,
			)
			.join('') +
		'</tbody></table>';

	const smallSwatch = (token: string, title: string): string => {
		const own = ownColor(token);
		const hex = hexOf(own ?? shown(token));
		return `<button type="button" class="theme-editor-swatch small" data-color="${escapeHtml(token)}"${own ? ' data-own' : ''} title="${ownTip(own)}" aria-label="${escapeHtml(title)}">${chipOf(hex)}<b>${escapeHtml(hex ?? t('None'))}</b></button>`;
	};
	/** What a module token is called: its own title, else its name with spaces (`Color1` → `Color 1`). */
	const tokenTitle = (token: string): string => {
		for (const group of option.blockGroupList ?? []) {
			const entry = group.tokenList.find((item) => item.token === token);
			if (entry) return entry.title ? t(entry.title) : token.slice(group.module.length + 1).replace(/([a-z])([A-Z0-9])/g, '$1 $2');
		}
		return token;
	};
	/** The kind of corner a block's corner token follows until it has its own (`var(--oi-radius-inline)` → Inline). */
	const cornerKindOf = (token: string): RadiusKind | undefined => {
		const entry = (option.blockGroupList ?? []).flatMap((group) => group.tokenList).find((item) => item.token === token);
		const match = /^var\(--oi-radius-([a-z]+)\)$/.exec(entry?.Light ?? '');
		return match ? (`${match[1]![0]!.toUpperCase()}${match[1]!.slice(1)}` as RadiusKind) : undefined;
	};
	/** A block's corner as it is now, in px: its own, else its kind's. */
	const blockCornerNow = (token: string): number => {
		const own = chainToken(token);
		const kind = cornerKindOf(token);
		return Math.round(own !== undefined ? Number.parseFloat(own) || 0 : kind ? cornerNow(kind) : 0);
	};
	/** A gradient as it is now (its own for this mode, else what the page shows), as CSS. */
	const gradientNow = (token: string): string => theme.color?.[mode]?.[token] ?? theme.token[token] ?? shown(token);
	/**
	 * The rows after a block's colors: its gradient (the theme's until it has its own) and its corners
	 * (each its kind's in Shape until set here), small and beside the colors, as they are.
	 */
	const blockExtraHtml = (tokenList: readonly { token: string }[]): string =>
		tokenList
			.map(({ token }) => {
				const title = escapeHtml(tokenTitle(token));
				if (isGradientToken(token)) {
					const own = ownColor(token);
					return `<button type="button" class="theme-block-token gradient" data-gradient="${escapeHtml(token)}" data-row-token="${escapeHtml(token)}"${own ? ' data-own' : ''} title="${escapeHtml(own ? t('Yours; right-click to take it back') : t('The theme’s gradient (Color); click to give this its own'))}"><i style="background:var(${tokenVariable(token)})"></i><b>${title}</b><small>${escapeHtml(own ? t('Its own') : t('The theme’s'))}</small></button>`;
				}
				if (!isCornerToken(token)) return '';
				const own = chainToken(token);
				const kind = cornerKindOf(token);
				const value = blockCornerNow(token);
				const tip = own !== undefined ? t('Yours; right-click to take it back') : kind ? t('Same as {kind} corners in Shape', { kind: t(kind) }) : t('Auto');
				return (
					`<div class="theme-block-token corner" data-row-token="${escapeHtml(token)}"${own !== undefined ? ' data-own' : ''} title="${escapeHtml(tip)}"><i style="border-radius:min(var(${tokenVariable(token)}, 0px), 50%)"></i><b>${title}</b><small>${value}px</small>` +
					`<input type="range" min="0" max="12" step="1" data-block-radius="${escapeHtml(token)}" value="${Math.min(value, 12)}" aria-label="${title}"></div>`
				);
			})
			.join('');
	const captionHtml = (token: string | undefined): string => {
		if (!token) return escapeHtml(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? t('Tap a part to change its color.') : t('Point at a part to see its color; click it to change it.'));
		if (isCornerToken(token)) return `<i style="background:var(--oi-color-accent);border-radius:min(var(${tokenVariable(token)}, 0px), 50%)"></i><b>${escapeHtml(tokenTitle(token))}</b><small>${blockCornerNow(token)}px</small>`;
		if (isGradientToken(token)) return `<i style="background:var(${tokenVariable(token)})"></i><b>${escapeHtml(tokenTitle(token))}</b><small>${escapeHtml(ownColor(token) ? t('Its own') : t('The theme’s'))}</small>`;
		const hex = hexOf(ownColor(token) ?? shown(token));
		return `${chipOf(hex)}<b>${escapeHtml(tokenTitle(token))}</b><small>${escapeHtml(hex ?? t('None'))}</small>`;
	};
	const modeSwitch = (): string =>
		theme.color ? `<div class="theme-editor-mode" role="group">${(['Light', 'Dark'] as const).map((item) => `<button type="button" data-mode="${item}" aria-pressed="${item === mode}">${escapeHtml(t(item))}</button>`).join('')}</div>` : '';
	/** A font's name: one of the list's, a font the theme brings, or the family a token names. */
	const fontName = (css: string): string => {
		const known = fontList.find((font) => font.css === latinOf(css));
		if (known) return t(known.title);
		const family = firstFamily(css);
		return family || t('As it is');
	};
	/** A font as a card, drawn in itself: its name and a line of letters. */
	const fontCard = (css: string, name: string, current: string, removeFamily?: string): string =>
		`<div class="theme-font-item" data-font-family="${escapeHtml(name.toLowerCase())}"><button type="button" class="theme-font-card" data-font-pick="${escapeHtml(css)}" aria-pressed="${css === latinOf(current)}" style="font-family:${escapeHtml(css)}"><b>${escapeHtml(name)}</b><span>${escapeHtml(t('Aa Gg 0123'))}</span></button>` +
		(removeFamily ? `<button type="button" class="theme-font-remove" data-font-remove="${escapeHtml(removeFamily)}" title="${escapeHtml(t('Take this font out of the theme'))}" aria-label="${escapeHtml(t('Take this font out of the theme'))}">×</button>` : '') +
		'</div>';
	const fontPanel = (current: string, latin = true): string => {
		const ownList = Object.keys(theme.font ?? {});
		const canList = typeof (window as unknown as { queryLocalFonts?: unknown }).queryLocalFonts === 'function';
		return (
			'<div class="theme-font-panel">' +
			(latin ? `<div class="theme-font-grid">${fontList.map((font) => fontCard(font.css, t(font.title), current)).join('')}</div>` : '') +
			(ownList.length ? `<h6 class="theme-font-head">${escapeHtml(t('In this theme'))}</h6><div class="theme-font-grid">${ownList.map((family) => fontCard(stackFor(family), family, current, family)).join('')}</div>` : '') +
			`<h6 class="theme-font-head">${escapeHtml(t('On this device'))}</h6>` +
			`<div class="theme-font-device"><input type="text" data-font-name spellcheck="false" placeholder="${escapeHtml(t('A font on this device, by name'))}" aria-label="${escapeHtml(t('A font on this device, by name'))}"><output aria-hidden="true">${escapeHtml(t('Aa'))}</output><button type="button" class="theme-editor-button" data-font-use>${escapeHtml(t('Use'))}</button>` +
			(canList && !deviceFontList ? `<button type="button" class="theme-editor-button" data-font-list>${escapeHtml(t('List this device’s fonts'))}</button>` : '') +
			'</div>' +
			(deviceFontList ? `<div class="theme-font-grid device">${deviceFontList.map((family) => fontCard(stackFor(family), family, current)).join('')}</div>` : '') +
			`<div class="theme-font-foot"><button type="button" class="theme-editor-button" data-font-import>${escapeHtml(t('Import a font file'))}</button><span class="theme-editor-note">${escapeHtml(t('.woff2, .woff, .ttf, or .otf, up to 2 MB. It goes into the theme file, so the theme brings it wherever it goes; any block can use it too (Font: its name).'))}</span></div>` +
			'</div>'
		);
	};
	/** A script's fonts by their own names, each drawn in itself; the one the cell is drawn in pressed. */
	const scriptPanel = (token: string): string => {
		const now = chineseNameOf(tokenNow(token));
		// on this device: the first face of its list this device has is that font (SimSun for 宋体), not a stand-in after it
		const has = (name: string, css: string): boolean => {
			const shown = css.split(',').map((item) => item.trim().replace(/^['"]|['"]$/g, '')).find((family) => family && onDevice(family));
			return shown !== undefined && (chineseNameMap[shown] ?? shown) === name;
		};
		const card = (name: string, family: string, css: string, on: boolean): string =>
			`<button type="button" class="theme-font-card script${on ? '' : ' missing'}" data-font-pick="${escapeHtml(css)}" aria-pressed="${on && name === now}" style="font-family:${escapeHtml(css)}, sans-serif">` +
			`<b data-oi-literal>${escapeHtml(name)}</b><small data-oi-literal>${escapeHtml(family)}</small><span data-oi-literal>中文字体 永和九年</span>${on ? '' : `<em>${escapeHtml(t('Not on this device'))}</em>`}</button>`;
		return `<div class="theme-font-grid script">${chineseFontList.map((font) => card(font.name, font.family, font.css, has(font.name, font.css))).join('')}</div>`;
	};
	/** A Chinese font list's name: the first of its faces this device has (the one it is drawn in), by its own name. */
	const chineseNameOf = (css: string): string => {
		const familyList = css.split(',').map((item) => item.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
		const shown = familyList.find((family) => onDevice(family)) ?? familyList[0] ?? '';
		return chineseNameMap[shown] ?? shown;
	};
	/** What a cell's font is called: a Latin font's name, a script's by the face it is drawn in. */
	const cellName = (token: string): string => (scriptOfToken(token) === 'Latin' ? fontName(tokenNow(token)) : chineseNameOf(tokenNow(token)));
	/** The kinds of text and the scripts, a cell each: its font drawn in itself; the cell open shows its choices under the table. */
	const typeTable = (): string => {
		const cell = (role: string, script: { script: string; sample: string }): string => {
			const token = fontTokenOf(role, script.script);
			const latin = script.script === 'Latin';
			// a cell draws in the font it chose: a script's Auto in the one the app picked for it now
			const family = tokenNow(token);
			return `<button type="button" class="theme-font-current" data-font-open="${token}" aria-expanded="${fontOpen === token}" style="font-family:${escapeHtml(family)}"><b${latin ? '' : ' data-oi-literal'}>${escapeHtml(cellName(token))}</b><i data-oi-literal>${escapeHtml(script.sample)}</i>${chevron}</button>`;
		};
		const openRow = fontOpen ? typeRoleList.find(({ role }) => typeScriptList.some((script) => fontTokenOf(role, script.script) === fontOpen)) : undefined;
		return (
			`<div class="theme-type-grid"><span></span>${typeScriptList.map((script) => `<b>${escapeHtml(t(script.title))}</b>`).join('')}` +
			typeRoleList.map(({ role, title }) => `<span>${escapeHtml(t(title))}</span>${typeScriptList.map((script) => cell(role, script)).join('')}`).join('') +
			'</div>' +
			(openRow && fontOpen ? (scriptOfToken(fontOpen) === 'Latin' ? fontPanel(tokenNow(fontOpen)) : `${scriptPanel(fontOpen)}${fontPanel(theme.token[fontOpen] ?? '', false)}`) : '')
		);
	};
	/** A family as the cell open writes it: a whole stack for a Latin font, the family alone for a script's (the rest is the app's). */
	const stackFor = (family: string): string => (fontOpen && scriptOfToken(fontOpen) !== 'Latin' ? `'${family}'` : `'${family}', system-ui, sans-serif`);
	/** A font for the role being chosen: a family on this device (named, checked first). */
	const useDeviceFont = (): void => {
		const field = container.querySelector<HTMLInputElement>('[data-font-name]');
		const family = field?.value.trim() ?? '';
		if (!fontOpen || !family) return;
		if (!deviceFamilyPattern.test(family)) return problem(t('A font’s name has letters, numbers, spaces, dots, and dashes.'));
		if (!onDevice(family)) return problem(t('There is no font of that name on this device.'));
		change(`font:${fontOpen}`, withToken(fontOpen, stackFor(family), false));
	};
	/** A font file read into the theme: checked by the browser, named after the file, chosen for the role open. */
	const importFont = (): void => {
		const role = fontOpen;
		if (!role) return;
		const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf' });
		input.addEventListener('change', () => {
			const file = input.files?.[0];
			if (!file) return;
			if (file.size > fontFileLimit) return problem(t('That font file is bigger than 2 MB.'));
			void file.arrayBuffer().then(async (buffer) => {
				let family = familyOf(file.name);
				for (let index = 2; theme.font?.[family] !== undefined; index++) family = `${familyOf(file.name)}${index}`;
				if (typeof FontFace === 'function') {
					try {
						await new FontFace(family, buffer).load();
					} catch {
						return problem(t('That file isn’t a font this browser can read.'));
					}
				}
				let binary = '';
				const byteList = new Uint8Array(buffer);
				for (let at = 0; at < byteList.length; at += 0x8000) binary += String.fromCharCode(...byteList.subarray(at, at + 0x8000));
				const next = withToken(role, stackFor(family), false);
				change(`font:import:${family}`, { ...next, font: { ...(theme.font ?? {}), [family]: btoa(binary) } });
			});
		});
		input.click();
	};
	/** A font the theme brings, taken out: the roles that used it go back to the base theme's. */
	const removeFont = (family: string): void => {
		const font = { ...(theme.font ?? {}) };
		delete font[family];
		const token = Object.fromEntries(Object.entries(theme.token).filter(([key, value]) => !(key.startsWith('Font.') && firstFamily(value) === family)));
		const next: ThemeDefinition = { ...theme, token };
		if (Object.keys(font).length) next.font = font;
		else delete next.font;
		change(`font:remove:${family}`, next);
	};
	/** A corner's size in px (a tag's last step is round, written 999px). */
	const cornerNow = (kind: RadiusKind): number => Number.parseFloat(tokenNow(`Radius.${kind}`)) || 0;
	const cornerText = (kind: RadiusKind, value: number): string => (kind === 'Tag' && value >= cornerMap.Tag.max ? t('Round') : `${value}px`);
	const corner = (kind: RadiusKind): string => {
		const { explain, max, picture } = cornerMap[kind];
		const value = cornerNow(kind);
		return (
			`<div class="theme-corner" data-corner="${kind}"><span class="theme-corner-picture" aria-hidden="true">${picture}</span><b>${escapeHtml(t(kind))}</b><small>${escapeHtml(t(explain))}</small>` +
			`<div class="theme-editor-range"><input type="range" min="0" max="${max}" step="1" data-radius="Radius.${kind}" value="${Math.min(value, max)}" aria-label="${escapeHtml(t(kind))}"><output>${escapeHtml(cornerText(kind, value))}</output></div></div>`
		);
	};
	/** A glass slider: a part's transparency as how much you see through it, a blur as it is. */
	const glassValue = (item: (typeof glassSliderList)[number]): number => {
		const value = Number.parseFloat(tokenNow(item.token));
		if (item.through) return Number.isNaN(value) ? 0 : Math.round(100 - value);
		// (not set anywhere: where the app starts it)
		return Number.isNaN(value) ? (item.start ?? 0) : Math.round(value);
	};
	const glassRange = (token: string, label: string, off = false): string => {
		const item = glassSliderList.find((each) => each.token === token)!;
		const value = glassValue(item);
		return `<div class="theme-editor-range"><input type="range" min="${item.min ?? 0}" max="${item.max}" step="1" data-glass="${token}" value="${value}" aria-label="${escapeHtml(label)}"${off ? ' disabled' : ''}><output>${value}${item.unit}</output></div>`;
	};
	const emptyCell = '<span class="theme-glass-empty" aria-hidden="true">–</span>';
	/** A row of the Surface part's tables: its name and what it is, then its three cells. */
	const surfaceRow = (title: string, explain: string, cellList: readonly string[]): string =>
		`<span class="theme-glass-part"><b>${escapeHtml(t(title))}</b><small>${escapeHtml(t(explain))}</small></span>${cellList.join('')}`;
	/** A table of the Surface part: every one has the same columns, so its colors and sliders line up with the others'. */
	const surfaceGrid = (headList: readonly string[], rowHtml: string, off = false): string =>
		`<div class="theme-glass-grid${off ? ' off' : ''}"><span></span>${headList.map((head) => `<b>${head ? escapeHtml(t(head)) : ''}</b>`).join('')}${rowHtml}</div>`;
	/** The wallpaper and every layer over it: its color, and (over a wallpaper) how see-through it is and how much it frosts. */
	const surfaceTable = (on: boolean): string =>
		surfaceGrid(
			['Color', 'Transparency', 'Blur'],
			surfaceRow('Wallpaper', 'Behind everything', [emptyCell, emptyCell, glassRange('Glass.Blur', t('Wallpaper blur'), !on)]) +
				surfaceList
					.map(({ glass, title, explain, color }) =>
						surfaceRow(title, explain, [
							color ? smallSwatch(color, t(title)) : `<button type="button" class="theme-editor-link" data-part="Block">${escapeHtml(t('Block part'))} ›</button>`,
							glassRange(`Glass.${glass}`, `${t(title)}: ${t('Transparency')}`, !on),
							glassRange(`Glass.${glass}Blur`, `${t(title)}: ${t('Blur')}`, !on),
						]),
					)
					.join(''),
			!on,
		);
	/** A theme's backdrop as it shows: its wallpaper (each mode's) and its glass, its own or its base's. */
	const backdropOf = (name: string): { token: Record<string, string>; modeToken: Record<ThemeMode, Record<string, string>>; wallpaper: Partial<Record<ThemeMode, string>> } => {
		const themeMap = new Map(context.themeList().map((item) => [item.name, item]));
		const chain: ThemeDefinition[] = [];
		for (let at = themeMap.get(name); at && chain.length < 8 && !chain.includes(at); at = at.base ? themeMap.get(at.base) : undefined) chain.unshift(at);
		const token: Record<string, string> = {};
		const modeToken: Record<ThemeMode, Record<string, string>> = { Light: {}, Dark: {} };
		let wallpaper: Partial<Record<ThemeMode, string>> = {};
		for (const item of chain) {
			for (const [key, value] of Object.entries(item.token)) if (backdropTokenPattern.test(key)) token[key] = value;
			for (const each of ['Light', 'Dark'] as const) {
				for (const key of backdropModeList) {
					const value = item.color?.[each]?.[key] ?? item.token[key];
					if (value !== undefined) modeToken[each][key] = value;
				}
			}
			if (item.wallpaper) wallpaper = { ...wallpaper, ...item.wallpaper };
		}
		return { token, modeToken, wallpaper };
	};
	/** The themes whose backdrop can be taken: each one with a wallpaper, but this one. */
	const backdropSourceList = (): string[] =>
		context
			.themeList()
			.filter((item) => item.name !== theme.name)
			.filter((item) => {
				const { modeToken, wallpaper } = backdropOf(item.name);
				return Object.keys(wallpaper).length > 0 || (['Light', 'Dark'] as const).some((each) => (modeToken[each]['Wallpaper.Gradient'] ?? 'none') !== 'none');
			})
			.map((item) => item.name);
	/**
	 * Another theme's backdrop on this one, in one step: its wallpaper, glass, and text shadow (None: no
	 * wallpaper, the glass of its own taken out). Layout, fonts, and colors stay as they are.
	 */
	const takeBackdrop = (name: string): void => {
		const kept = Object.fromEntries(Object.entries(theme.token).filter(([key]) => !backdropTokenPattern.test(key) && !backdropModeList.includes(key)));
		if (name === 'None') {
			change('backdrop', withBothMode('Wallpaper.Gradient', () => 'none', withoutPicture({ ...theme, token: kept })));
			return;
		}
		const source = backdropOf(name);
		let next: ThemeDefinition = withoutPicture({ ...theme, token: { ...kept, ...source.token } });
		if (next.color) {
			const color = { ...next.color };
			for (const each of ['Light', 'Dark'] as const) {
				if (!color[each]) continue;
				const set = Object.fromEntries(Object.entries(color[each]!).filter(([key]) => !backdropModeList.includes(key)));
				color[each] = { ...set, 'Wallpaper.Gradient': 'none', ...source.modeToken[each] };
			}
			next = { ...next, color };
		} else next = { ...next, token: { ...next.token, 'Wallpaper.Gradient': 'none', ...source.modeToken[next.mode] } };
		if (Object.keys(source.wallpaper).length) next = { ...next, wallpaper: { ...source.wallpaper } };
		change('backdrop', next);
	};
	/** The theme's own picture for the mode shown (else its other mode's, which shows in both). */
	const ownPicture = (): string | undefined => theme.wallpaper?.[mode] ?? theme.wallpaper?.[mode === 'Light' ? 'Dark' : 'Light'];
	const pictureKind = (data: string): string => (data.startsWith('UklGR') ? 'webp' : data.startsWith('iVBOR') ? 'png' : 'jpeg');
	/** A token set in both modes at once (a wallpaper is chosen for the theme, each mode in its own shade). */
	const withBothMode = (token: string, valueOf: (mode: ThemeMode) => string, from: ThemeDefinition = theme): ThemeDefinition => {
		if (!from.color) return { ...from, token: { ...from.token, [token]: valueOf(from.mode) } };
		const color = { ...from.color };
		for (const each of ['Light', 'Dark'] as const) if (color[each]) color[each] = { ...color[each], [token]: valueOf(each) };
		return { ...from, color };
	};
	/** With a wallpaper the frame and sidebar must let some of it through, else nothing of it shows but the gaps. */
	const withGlass = (from: ThemeDefinition): ThemeDefinition => {
		// (not set anywhere yet: solid, as Classic's)
		const solid = (token: string): boolean => !(Number.parseFloat(from.token[token] ?? tokenNow(token)) < 100);
		const token = { ...from.token };
		for (const each of ['Glass.Frame', 'Glass.Sidebar']) if (solid(each)) token[each] = '62%';
		return { ...from, token };
	};
	const withoutPicture = (from: ThemeDefinition): ThemeDefinition => {
		const { wallpaper: _, ...rest } = from;
		return rest;
	};
	const chooseWallpaper = (value: string): void => {
		if (value === 'Picture') return importPicture();
		if (value === 'None') return change('wallpaper', withBothMode('Wallpaper.Gradient', () => 'none', withoutPicture(theme)));
		const pair = (wallpaperGradient as Readonly<Record<string, Readonly<Record<ThemeMode, string>>>>)[value];
		if (pair) change('wallpaper', withGlass(withBothMode('Wallpaper.Gradient', (each) => pair[each], withoutPicture(theme))));
	};
	/** A picture read from a file: made at most 2560 px on its longer side, as WebP (else JPEG), for the mode shown. */
	const importPicture = (): void => {
		const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
		input.addEventListener('change', () => {
			const file = input.files?.[0];
			if (!file) return;
			if (file.size > wallpaperFileLimit) return problem(t('That picture is bigger than 25 MB.'));
			void (async () => {
				let bitmap: ImageBitmap;
				try {
					bitmap = await createImageBitmap(file);
				} catch {
					return problem(t('That file isn’t a picture this browser can read.'));
				}
				const scale = Math.min(1, wallpaperSide / Math.max(bitmap.width, bitmap.height));
				const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
				canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
				bitmap.close();
				const encode = (type: string, quality: number): Promise<Blob | null> => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
				let blob = await encode('image/webp', 0.82);
				if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg', 0.84);
				if (blob && blob.size > 1_500_000) blob = await encode(blob.type, 0.66);
				if (!blob) return problem(t('That file isn’t a picture this browser can read.'));
				const byteList = new Uint8Array(await blob.arrayBuffer());
				let binary = '';
				for (let at = 0; at < byteList.length; at += 0x8000) binary += String.fromCharCode(...byteList.subarray(at, at + 0x8000));
				change(`wallpaper:picture:${mode}`, withGlass({ ...theme, wallpaper: { ...(theme.wallpaper ?? {}), [mode]: btoa(binary) } }));
			})();
		});
		input.click();
	};
	const removePicture = (): void => {
		const wallpaper = { ...(theme.wallpaper ?? {}) };
		// the mode shown, or the other's when that is the one showing here
		delete wallpaper[wallpaper[mode] ? mode : mode === 'Light' ? 'Dark' : 'Light'];
		change(`wallpaper:remove:${mode}`, Object.keys(wallpaper).length ? { ...theme, wallpaper } : withoutPicture(theme));
	};
	/** The Surface part's picture: a small window, each layer in its own color (the ribbon and tab row the window's, the sidebar, the page with two cards and a block). */
	const previewHtml = '<i class="tw-ribbon"></i><i class="tw-side"><i></i><i></i><i></i></i><i class="tw-tabs"><i></i></i><i class="tw-page"><i class="tw-title"></i><i class="tw-card"></i><i class="tw-card"></i><i class="tw-block"></i></i>';
	const cornerPresetNow = (): string => cornerPresetList.find((preset) => preset.list.every((value, index) => cornerNow(themeRadiusList[index]!) === value))?.title ?? '';

	/** The theme's options, its base's under its own (a value set on this theme over the base's default). */
	const optionNow = (): Record<string, ThemeOption> => {
		const themeMap = new Map(context.themeList().map((each) => [each.name, each]));
		const chain: ThemeDefinition[] = [];
		const seen = new Set<ThemeDefinition>();
		for (let at: ThemeDefinition | undefined = theme; at && !seen.has(at); at = at.base ? themeMap.get(at.base) : undefined) {
			seen.add(at);
			chain.unshift(at);
		}
		return Object.assign({}, ...chain.map((each) => each.option ?? {}));
	};
	/** The parts this theme shows: the ones its `Editor` list names (all when it names none); This theme only with options. */
	const shownPartList = (): Part[] => {
		const themeMap = new Map(context.themeList().map((each) => [each.name, each]));
		let editorList: readonly string[] | undefined;
		const seen = new Set<ThemeDefinition>();
		for (let at: ThemeDefinition | undefined = theme; at && !seen.has(at) && !editorList; at = at.base ? themeMap.get(at.base) : undefined) {
			seen.add(at);
			editorList = at.editor;
		}
		const hasOption = Object.keys(optionNow()).length > 0;
		const list = partList.filter((item) => (item === 'ThisTheme' ? hasOption : true) && (!editorList || editorList.includes(item)));
		return list.length ? list : ['Layout'];
	};
	/** An option's title in the app's language (a title given per language), else as written. */
	const optionTitle = (name: string, item: ThemeOption): string => {
		if (typeof item.title === 'string') return item.title;
		const language = document.documentElement.lang || 'en';
		return item.title[language] ?? item.title[language.split('-')[0]!] ?? item.title.en ?? Object.values(item.title)[0] ?? name;
	};
	/** Sets an option's value: one step of Ctrl+Z (a built-in theme becomes yours first, as any change makes it). */
	const setOption = (name: string, value: string | undefined): void => {
		const item = optionNow()[name];
		if (!item) return;
		change(`option:${name}`, { ...theme, option: { ...(theme.option ?? {}), [name]: { ...item, ...(value === undefined ? { value: undefined } : { value }) } } });
	};
	/** The This theme part: the controls the theme gives itself, each read by its CSS. */
	const optionPartHtml = (): string => {
		const entryList = Object.entries(optionNow());
		return (
			`<p class="theme-editor-explain">${escapeHtml(t('Controls this theme gives itself: its CSS reads them.'))}</p>` +
			entryList
				.map(([name, item]) => {
					const value = item.value ?? item.default ?? '';
					const title = optionTitle(name, item);
					let control = '';
					if (item.kind === 'Toggle')
						control = chipRow(`data-option="${escapeHtml(name)}"`, [{ value: 'False', title: t('Off') }, { value: 'True', title: t('On') }], /^(true|on|yes|1)$/i.test(value) ? 'True' : 'False');
					else if (item.kind === 'Choice') control = chipRow(`data-option="${escapeHtml(name)}"`, (item.choice ?? []).map((choice) => ({ value: choice, title: choice })), value);
					else if (item.kind === 'Number')
						control = `<input type="range" class="theme-editor-range" data-option-input="${escapeHtml(name)}" min="${item.min ?? 0}" max="${item.max ?? 100}" step="any" value="${escapeHtml(value)}" aria-label="${escapeHtml(title)}"><span class="theme-editor-value">${escapeHtml(value)}</span>`;
					else if (item.kind === 'Color') control = `<button type="button" class="theme-editor-swatch" data-option-color="${escapeHtml(name)}" aria-label="${escapeHtml(title)}">${chipOf(value || undefined)}</button>`;
					else if (item.kind === 'Picture')
						control = `<button type="button" class="setting-button" data-option-picture="${escapeHtml(name)}">${escapeHtml(value ? t('Change picture') : t('Choose a picture'))}</button>`;
					else control = `<input type="text" class="theme-editor-text" data-option-input="${escapeHtml(name)}" value="${escapeHtml(value)}" spellcheck="false" aria-label="${escapeHtml(title)}">`;
					const reset = item.value !== undefined ? `<button type="button" class="theme-editor-link" data-option-reset="${escapeHtml(name)}">${escapeHtml(t('As the theme had it'))}</button>` : '';
					return `<div class="theme-editor-line"><span>${escapeHtml(title)}</span>${control}${reset}</div>${item.explain ? `<p class="theme-editor-explain">${escapeHtml(item.explain)}</p>` : ''}`;
				})
				.join('')
		);
	};

	const partHtml = (): string => {
		if (part === 'ThisTheme') return optionPartHtml();
		if (part === 'Layout')
			return (
				Object.entries(themeLayoutChoice)
					.map(([key, list]) => line(layoutTitle[key] ?? key, chipRow(`data-layout="${key}"`, list.map((value) => ({ value, title: t(value) })), layoutNow(key))))
					.join('') + statusHtml()
			);
		if (part === 'Color')
			return (
				`<h5 class="theme-editor-group">${escapeHtml(t('Start from one color'))}</h5>` +
				`<p class="theme-editor-explain">${escapeHtml(t('Pick one, and the colors that go with it are made for light and dark. Then change any one below, or a layer’s color in Surface.'))}</p>` +
				`<div class="theme-editor-swatch-grid">${seedSwatch('Background', 'Color.Page', 'Tints every layer in its hue')}${seedSwatch('Accent', 'Color.Accent', 'Links, buttons, tags')}</div>` +
				modeSwitch() +
				colorGroupList
					.map(
						(group) =>
							`<h5 class="theme-editor-group">${escapeHtml(t(group.title))}</h5>` +
							(group.explain ? `<p class="theme-editor-explain">${escapeHtml(t(group.explain))}</p>` : '') +
							`<div class="theme-editor-swatch-grid">${group.list.map(({ key, title, explain }) => swatch(`Color.${key}`, t(title), t(explain))).join('')}</div>`,
					)
					.join('') +
				// the theme's gradient: plots' fields and surfaces color along it until they have their own; CSS can use it
				`<h5 class="theme-editor-group">${escapeHtml(t('Gradient'))}</h5>` +
				`<div class="theme-editor-swatch-grid"><button type="button" class="theme-editor-swatch gradient" data-gradient="Color.Gradient"${ownColor('Color.Gradient') ? ' data-own' : ''} title="${ownTip(ownColor('Color.Gradient'))}"><i style="background:var(--oi-color-gradient)"></i><b>${escapeHtml(t('Gradient'))}</b><small>${escapeHtml(ownColor('Color.Gradient') ? t('Its own') : t('From the base theme'))}</small><span>${escapeHtml(t('What a plot’s fields and surfaces are colored along until they have their own; a theme’s CSS can use it as var(--oi-color-gradient)'))}</span></button></div>` +
				// the pointer in the Edit view: what shows where a click will land
				`<h5 class="theme-editor-group">${escapeHtml(t('Pointer'))}</h5>` +
				`<p class="theme-editor-explain">${escapeHtml(t('In the Edit view, what the pointer is over shows where a click will land. Character lights the letter under it; Caret draws a bar where the cursor will go, before or after it.'))}</p>` +
				line('Hover', chipRow('data-token="Hover.Style"', [{ value: 'Character', title: t('Character') }, { value: 'Caret', title: t('Caret') }, { value: 'None', title: t('None') }], tokenNow('Hover.Style') || 'Character')) +
				`<div class="theme-editor-swatch-grid">${swatch('Color.Hover', t('Hover color'), t('The letter lit, or the bar'))}</div>`
			);
		if (part === 'Type')
			return (
				`<p class="theme-editor-explain">${escapeHtml(t('Each kind of text has a font for each writing system. A character one font has no shape for, Chinese in English text or English in Chinese, takes the other’s.'))}</p>` +
				typeTable() +
				line('Text size', glassRange('Size.Body', t('Text size'))) +
				`<p class="theme-editor-explain">${escapeHtml(t('The note’s text; math, chemistry, and diagrams grow with it.'))}</p>` +
				`<h5 class="theme-editor-group">${escapeHtml(t('Heading'))}</h5>` +
				line('Heading weight', chipRow('data-token="Heading.Weight"', ['400', '500', '600', '650', '700', '800'].map((value) => ({ value, title: value })), tokenNow('Heading.Weight'))) +
				line('Heading case', chipRow('data-token="Heading.Case"', [{ value: 'none', title: t('As written') }, { value: 'uppercase', title: t('Capitals') }], tokenNow('Heading.Case') || 'none')) +
				line('Rule under headings', chipRow('data-token="Heading.Rule"', [{ value: '0px', title: t('None') }, { value: '1px', title: t('Hairline') }, { value: '1.5px', title: t('Line') }, { value: '3px', title: t('Bold') }], tokenNow('Heading.Rule') || '0px')) +
				`<p class="theme-editor-explain">${escapeHtml(t('Each level its own size, weight, and color; Auto keeps the ones above.'))}</p>` +
				headingTable() +
				`<h5 class="theme-editor-group">${escapeHtml(t('Text'))}</h5>` +
				stepRow('Line height', 'Text.LineHeight', ['1.4', '1.5', '1.6', '1.75', '1.9']) +
				stepRow('Space between blocks', 'Text.ParagraphSpace', ['0.4em', '0.6em', '0.75em', '1em', '1.4em']) +
				stepRow('Page width', 'Size.PageWidth', ['600px', '680px', '720px', '820px', '960px']) +
				stepRow('Title size', 'Title.Size', ['1.5em', '1.8em', '2.2em', '2.6em']) +
				choiceRow('Title', 'Title.Align', ['Start', 'Center']) +
				`<h5 class="theme-editor-group">${escapeHtml(t('Lists, quotes, and marks'))}</h5>` +
				choiceRow('Link', 'Link.Underline', ['Solid', 'Dotted', 'Hover', 'None']) +
				choiceRow('To-do', 'List.Checkbox', ['Square', 'Round', 'Check']) +
				choiceRow('Bullet', 'List.Bullet', ['Dot', 'Dash', 'Square', 'Arrow']) +
				choiceRow('Number', 'List.Number', ['Decimal', 'Alpha', 'Roman']) +
				choiceRow('Quote', 'Quote.Style', ['Bar', 'Fill', 'Card']) +
				choiceRow('Callout', 'Callout.Style', ['Fill', 'Bar', 'Card']) +
				choiceRow('Tag', 'Tag.Style', ['Fill', 'Outline', 'Text']) +
				choiceRow('Divider', 'Divider.Style', ['Line', 'Dotted', 'Ornament', 'Space']) +
				// how a date reads wherever one shows (tables, and more to come): text's, not one block's; Setting → Editor → Dates comes over it
				`<h5 class="theme-editor-group">${escapeHtml(t('Dates'))}</h5>` +
				line('How dates show', chipRow('data-token="Date.Format" data-oi-literal', dateExampleList, theme.token['Date.Format'] ?? 'Short'))
			);
		if (part === 'Shape') {
			const shadow = theme.color?.[mode]?.['Shadow.Page'] ?? tokenNow('Shadow.Page');
			return (
				`<h5 class="theme-editor-group">${escapeHtml(t('Corner'))}</h5>` +
				`<p class="theme-editor-explain">${escapeHtml(t('Every corner in the app is one of these kinds. Start from a look for all of them, then change any one; a block’s own Radius can name a kind too (Radius: Card).'))}</p>` +
				line('All corners', chipRow('data-corner-preset', cornerPresetList.map((preset) => ({ value: preset.title, title: t(preset.title) })), cornerPresetNow())) +
				`<div class="theme-corner-list">${themeRadiusList.map(corner).join('')}</div>` +
				`<h5 class="theme-editor-group">${escapeHtml(t('Shadow'))}</h5>` +
				modeSwitch() +
				line('Page shadow', chipRow('data-shadow', shadowList.map((item) => ({ value: item.css, title: t(item.title) })), shadow)) +
				`<h5 class="theme-editor-group">${escapeHtml(t('Frame'))}</h5>` +
				choiceRow('Room', 'Space.Density', ['Normal', 'Compact', 'Roomy']) +
				stepRow('Sidebar width', 'Size.Sidebar', ['220px', '260px', '300px', '340px']) +
				stepRow('Icon size', 'Icon.Size', ['16px', '18px', '20px', '22px']) +
				stepRow('Icon line', 'Icon.Stroke', ['1.25', '1.5', '1.75', '2']) +
				choiceRow('Scrollbars', 'Scrollbar.Style', ['Normal', 'Thin', 'Hidden']) +
				choiceRow('Motion', 'Motion', ['Normal', 'Less', 'None'])
			);
		}
		if (part === 'Surface') {
			const picture = ownPicture();
			const gradient = theme.color?.[mode]?.['Wallpaper.Gradient'] ?? tokenNow('Wallpaper.Gradient');
			const preset = Object.entries(wallpaperGradient).find(([, pair]) => pair[mode] === gradient)?.[0];
			const now = picture ? 'Picture' : preset ?? (gradient && gradient !== 'none' ? '' : 'None');
			const on = now !== 'None';
			const liquid = tokenNow('Glass.Style') === 'Liquid';
			const sourceList = backdropSourceList();
			// the picture over the gradient (which may end in a plain color, so it comes last)
			const backgroundList = [picture ? `url("data:image/${pictureKind(picture)};base64,${picture}") center / cover no-repeat` : '', gradient && gradient !== 'none' ? gradient : ''].filter(Boolean);
			return (
				modeSwitch() +
				`<h5 class="theme-editor-group">${escapeHtml(t('Wallpaper'))}</h5>` +
				`<div class="theme-wallpaper"><span class="theme-wallpaper-preview" aria-hidden="true"${backgroundList.length ? ` style="background:${escapeHtml(backgroundList.join(', '))}"` : ''}>${previewHtml}</span>` +
				'<div class="theme-wallpaper-side">' +
				chipRow('data-wallpaper', [{ value: 'None', title: t('None') }, ...Object.keys(wallpaperGradient).map((key) => ({ value: key, title: t(key) })), { value: 'Picture', title: t('Picture') }], now) +
				(picture ? `<div class="theme-editor-chip-row"><button type="button" class="theme-editor-button" data-wallpaper-remove>${escapeHtml(t('Take this picture out'))}</button></div>` : '') +
				// another theme's whole backdrop (wallpaper and glass) at once
				(sourceList.length || on
					? `<label class="theme-backdrop-from">${escapeHtml(t('Or take the backdrop from'))}<select data-backdrop-from><option value="" selected>${escapeHtml(t('Pick a theme'))}</option>${on ? `<option value="None">${escapeHtml(t('None (solid)'))}</option>` : ''}${sourceList.map((name) => `<option data-oi-literal value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}</select></label>`
					: '') +
				`<p class="theme-editor-note">${escapeHtml(t('A wallpaper behind the whole window, for the mode shown (a picture for one mode shows in both until the other has its own). A picture is made smaller to fit and kept in the theme file, so the theme brings it along.'))}</p>` +
				'</div></div>' +
				`<h5 class="theme-editor-group">${escapeHtml(t('Layer'))}</h5>` +
				(on
					? line('Style', chipRow('data-token="Glass.Style"', [{ value: 'Frosted', title: t('Frosted') }, { value: 'Liquid', title: t('Liquid') }], liquid ? 'Liquid' : 'Frosted')) +
						`<p class="theme-editor-explain">${escapeHtml(t('Frosted: each layer blurs what is behind it. Liquid: the ones that float (the ribbon, the sidebar, the view buttons, the open tab, the status bar) also bend it at their edges, like a thick lens, with a lit rim (Chrome and Edge; other browsers show it frosted).'))}</p>`
					: `<p class="theme-editor-explain">${escapeHtml(t('Each layer’s color, for the mode shown. Pick a wallpaper above, and they can let it through and frost it.'))}</p>`) +
				surfaceTable(on) +
				(on
					? // liquid glass: how deep its edge looks, how far it floats
						(liquid ? surfaceGrid(['', 'Depth', 'Lift'], surfaceRow('Lens', 'How thick its edge looks; how far it floats', [emptyCell, glassRange('Glass.Depth', t('Depth')), glassRange('Glass.Lift', t('Lift'))])) : '') +
						// the shadow under text: its color and size in one row, in line with the layers above
						surfaceGrid(['Color', 'Size', ''], surfaceRow('Text shadow', 'So text reads over a busy picture', [smallSwatch('Color.TextShadow', t('Text shadow color')), glassRange('Glass.TextShadow', t('Text shadow')), ''])) +
						`<p class="theme-editor-explain">${escapeHtml(t('100% transparency with no blur puts a part straight on the wallpaper. Each blur is drawn again as what is behind it moves, so a slow device scrolls more smoothly with less on the page, cards, and blocks. A device set to reduce transparency keeps every part solid.'))}</p>`
					: '')
			);
		}
		// each kind of block on a small picture of it, drawn in its tokens: point at a part, click to change it
		const groupList = option.blockGroupList ?? [];
		// colors the theme keeps for a kind of block whose module is off: kept as they are, used again when it is on
		const ownModule = new Set(groupList.map((item) => item.module));
		const offSet = new Set<string>();
		for (const key of [...Object.keys(theme.token), ...Object.keys(theme.color?.Light ?? {}), ...Object.keys(theme.color?.Dark ?? {})]) {
			const prefix = key.split('.')[0]!;
			if (key.includes('.') && !themeGroupSet.has(prefix) && !ownModule.has(prefix)) offSet.add(prefix);
		}
		const offHtml = offSet.size ? `<p class="theme-editor-explain">${escapeHtml(t('Kept for blocks whose module is off, used again when it is on: {list}.', { list: [...offSet].sort().join(', ') }))}</p>` : '';
		if (groupList.length === 0) return `<p class="theme-editor-note">${escapeHtml(t('No module that is on has colors of its own.'))}</p>${offHtml}`;
		const group = groupList.find((item) => item.module === blockModule) ?? groupList[0]!;
		blockModule = group.module;
		const chipHtml = `<div class="theme-editor-chip-row" role="tablist">${groupList.map((item) => `<button type="button" class="theme-editor-chip" role="tab" data-block="${escapeHtml(item.module)}" aria-pressed="${item === group}" data-oi-literal>${escapeHtml(item.module)}</button>`).join('')}</div>`;
		// Ink: no colors with a place of their own, but the ones its tools offer, in order
		if (group.module === 'Ink')
			return (
				modeSwitch() +
				chipHtml +
				paletteHtml('Pen', t('Pens'), t('What the pens, shapes, arrows, and text on a Board offer, in this order (1 to 6 pick the first six). In dark mode each is drawn lighter, its hue the same.')) +
				paletteHtml('Highlighter', t('Highlighter'), t('What the highlighter offers, in this order.')) +
				offHtml
			);
		// Code: one rule's colors and fonts, each falling to every language's while it has none of its own
		if (codeRule && !codeRuleList().some((each) => each.id === codeRule)) codeRule = undefined;
		const language = group.module === 'Code' ? codeRule : undefined;
		const tokenOf = (token: string): string => (language && token.startsWith('Code.') ? `Code.${language}.${token.slice(5)}` : token);
		const rowHtml = group.tokenList
			.filter((entry) => !isCornerToken(entry.token) && !isGradientToken(entry.token))
			.filter((entry) => !language || codeLookSet.has(entry.token.slice(5)))
			.map((entry) => {
				const token = tokenOf(entry.token);
				const own = ownColor(token);
				// a token left to the text's own color ('inherit', or one that follows such a token) shows the text color
				const hex = hexOf(own ?? (language ? (ownColor(entry.token) ?? shown(entry.token)) : undefined) ?? (shown(entry.token) || (entry[mode] !== 'transparent' ? shown('Color.Text') : '')));
				return `<button type="button" class="theme-block-token" data-color="${escapeHtml(token)}"${own ? ' data-own' : ''} title="${ownTip(own)}">${chipOf(hex)}<b>${escapeHtml(tokenTitle(entry.token))}</b><small>${escapeHtml(hex ?? t('None'))}</small></button>`;
			})
			.join('');
		// Code: a list of rules, each the names a block may write (`Python, python, py`, case-sensitive), its colors and fonts
		const languageHtml = group.module === 'Code' ? codeRuleHtml(language) : '';
		return (
			modeSwitch() +
			chipHtml +
			languageHtml +
			// a module that draws no picture of its block: its list alone
			`<div class="theme-block${group.sample ? '' : ' plain'}">` +
			(group.sample ? `<div class="theme-block-stage"><div class="theme-block-sample">${group.sample}</div><div class="theme-block-caption" aria-live="polite">${captionHtml(undefined)}</div></div>` : '') +
			`<div class="theme-block-token-list">${rowHtml}${blockExtraHtml(group.tokenList)}</div>` +
			'</div>' +
			blockChoiceHtml(group.module) +
			offHtml
		);
	};

	/** A kind of block's choices that are words, not colors: where Math's limits go, the shape of Plot's points. */
	const blockChoiceHtml = (module: string): string => {
		if (module === 'Math')
			return (
				// where big operators' scripts go (Setting → Module → Math can choose over it)
				`<h5 class="theme-editor-group">${escapeHtml(t('Limits'))}</h5>` +
				`<p class="theme-editor-explain">${escapeHtml(t('Where the limits of sums, products, and integrals go: Above stacks them over and under the symbol, Side puts them beside it.'))}</p>` +
				choiceRow('∑ ∏ lim in a block', 'Math.LimitBlock', ['Above', 'Side']) +
				choiceRow('∑ ∏ lim in a sentence', 'Math.LimitInline', ['Side', 'Above']) +
				choiceRow('∫ ∮ in a block', 'Math.IntegralBlock', ['Side', 'Above']) +
				choiceRow('∫ ∮ in a sentence', 'Math.IntegralInline', ['Side', 'Above'])
			);
		// a plot's points (a line's own Shape comes first)
		if (module === 'Plot') return `<h5 class="theme-editor-group">${escapeHtml(t('Points'))}</h5>${choiceRow('Point', 'Plot.PointShape', ['Round', 'Square'])}`;
		return '';
	};

	/** A value along the theme and the themes it builds on: a rule's names may come from its base. */
	const chainToken = (key: string): string | undefined => {
		const themeMap = new Map(context.themeList().map((each) => [each.name, each]));
		const seen = new Set<ThemeDefinition>();
		for (let at: ThemeDefinition | undefined = theme; at && !seen.has(at); at = at.base ? themeMap.get(at.base) : undefined) {
			seen.add(at);
			if (at.token[key] !== undefined) return at.token[key];
		}
		return undefined;
	};
	/** The Code rules this theme has (its own and its base's), each with the names it covers (its id alone while it lists none). */
	const codeRuleList = (): { id: string; nameList: string[]; from: string | undefined }[] => {
		const themeMap = new Map(context.themeList().map((each) => [each.name, each]));
		const found = new Map<string, string | undefined>();
		const seen = new Set<ThemeDefinition>();
		for (let at: ThemeDefinition | undefined = theme; at && !seen.has(at); at = at.base ? themeMap.get(at.base) : undefined) {
			seen.add(at);
			for (const key of [...Object.keys(at.token), ...Object.keys(at.color?.Light ?? {}), ...Object.keys(at.color?.Dark ?? {})]) {
				const match = /^Code\.([A-Z][A-Za-z0-9]*)\.(.+)$/.exec(key);
				if (match && !found.has(match[1]!) && (codeLookSet.has(match[2]!) || codeRulePartSet.has(match[2]!))) found.set(match[1]!, at === theme ? undefined : at.name);
			}
		}
		return [...found]
			.sort(([left], [right]) => left.localeCompare(right))
			.map(([id, from]) => {
				const nameList = codeNameListOf(chainToken(`Code.${id}.Language`));
				return { id, nameList: nameList.length ? nameList : [id], from };
			});
	};
	/**
	 * The Code part's fonts as the Type part lays them, Latin and Chinese each its own: every language's are the
	 * code fonts themselves (`Font.Code`, `Font.Chinese.Code`); a rule's fall to those while it has none.
	 */
	const codeFontGrid = (rule: string | undefined): string => {
		const [latinToken, chineseToken] = rule ? [`Code.${rule}.Font`, `Code.${rule}.Font.Chinese`] : ['Font.Code', 'Font.Chinese.Code'];
		const cell = (token: string, chinese: boolean, sample: string): string => {
			const own = rule ? chainToken(token) : undefined;
			const family = rule ? (own ?? tokenNow(chinese ? 'Font.Chinese.Code' : 'Font.Code')) : tokenNow(token);
			const name = rule ? (own ? (chinese ? chineseNameOf(own) : fontName(own)) : t('Auto')) : cellName(token);
			return `<button type="button" class="theme-font-current" data-font-open="${escapeHtml(token)}" aria-expanded="${fontOpen === token}" style="font-family:${escapeHtml(family)}"><b data-oi-literal>${escapeHtml(name)}</b><i data-oi-literal>${escapeHtml(sample)}</i>${chevron}</button>`;
		};
		let html =
			`<div class="theme-type-grid theme-code-font"><span></span>${typeScriptList.map((script) => `<b>${escapeHtml(t(script.title))}</b>`).join('')}` +
			`<span>${escapeHtml(t('Font'))}</span>${cell(latinToken!, false, 'Aa')}${cell(chineseToken!, true, '永')}</div>`;
		if (fontOpen === latinToken || fontOpen === chineseToken) {
			const current = rule ? (chainToken(fontOpen) ?? '') : tokenNow(fontOpen);
			// a rule's own font back to every language's
			if (rule && theme.token[fontOpen] !== undefined) html += `<div class="theme-code-font-auto"><button type="button" class="theme-editor-button" data-code-font-reset="${escapeHtml(fontOpen)}">${escapeHtml(t('Auto (every language’s)'))}</button></div>`;
			html += fontOpen === chineseToken ? `${scriptPanel(fontOpen)}${fontPanel(current, false)}` : fontPanel(current);
		}
		return html;
	};
	/** A rule in the list drawn in its own look: its background, keyword color, and font (every language's where it has none). */
	const codeRuleSample = (rule: string | undefined): string => {
		const look = (kind: string): string => (rule ? shown(`Code.${rule}.${kind}`) : '') || shown(`Code.${kind}`);
		const font = (rule ? chainToken(`Code.${rule}.Font`) : undefined) ?? tokenNow('Font.Code');
		const style = [look('Background') && `background:${look('Background')}`, look('Keyword') && `color:${look('Keyword')}`, `font-family:${font}`].filter(Boolean).join(';');
		return `<span class="theme-code-rule-sample" style="${escapeHtml(style)}" aria-hidden="true" data-oi-literal>def</span>`;
	};
	/**
	 * The Code part's rules, one under another: every language first, then each rule by the names it covers
	 * (× takes a rule of this theme away), and one more at the end; the rule chosen shows its names and fonts.
	 */
	const codeRuleHtml = (rule: string | undefined): string => {
		const ruleList = codeRuleList();
		const row = (id: string, title: string, note: string, removable: boolean): string =>
			`<div class="theme-code-rule${id === (rule ?? '') ? ' active' : ''}"><button type="button" class="theme-code-rule-pick" data-code-rule="${escapeHtml(id)}" aria-pressed="${id === (rule ?? '')}">${codeRuleSample(id || undefined)}<b data-oi-literal>${escapeHtml(title)}</b>${note ? `<small>${escapeHtml(note)}</small>` : ''}</button>` +
			(removable ? `<button type="button" class="theme-code-rule-remove" data-code-rule-remove="${escapeHtml(id)}" title="${escapeHtml(t('Take this rule away'))}" aria-label="${escapeHtml(t('Take this rule away'))}">${crossMark}</button>` : '') +
			'</div>';
		let html =
			`<h5 class="theme-editor-group">${escapeHtml(t('Rules'))}</h5>` +
			'<div class="theme-code-rule-list">' +
			row('', t('Every language'), t('Each code block no rule below names'), false) +
			ruleList.map((each) => row(each.id, each.nameList.join(', '), each.from ? t('From {name}', { name: each.from }) : '', !each.from)).join('') +
			(codeRuleAdding
				? `<div class="theme-code-rule-new">${nameField('', 'data-code-rule-new', codeRuleError?.rule === '' ? codeRuleError.text : '')}</div>`
				: `<button type="button" class="theme-code-rule-add" data-code-rule-add>${plusMark}<span>${escapeHtml(t('Add a rule'))}</span></button>`) +
			'</div>' +
			`<p class="theme-editor-explain">${escapeHtml(t('A code block takes the rule whose names have the language it writes after Code: or ``` (python in Code: python). What a rule leaves out is every language’s.'))}</p>`;
		if (rule) {
			const nameList = ruleList.find((each) => each.id === rule)?.nameList ?? [rule];
			html += `<div class="theme-editor-line theme-code-rule-name-line"><span>${escapeHtml(t('Names'))}</span><div class="theme-code-rule-name">${nameField(rule, `data-code-rule-name="${escapeHtml(rule)}"`, codeRuleError?.rule === rule ? codeRuleError.text : nameList.join(', '))}</div></div>`;
		}
		return html + codeFontGrid(rule);
	};
	/** A field of a rule's names: how to write them under it, or (when they didn't go in) why, right there. */
	const nameField = (rule: string, attribute: string, value: string): string => {
		const error = codeRuleError?.rule === rule ? codeRuleError.message : undefined;
		return (
			`<input type="text" class="theme-editor-text" ${attribute} value="${escapeHtml(value)}" spellcheck="false" placeholder="Python, python, py" aria-label="${escapeHtml(t('The names a rule covers, as blocks write them'))}"${error ? ' aria-invalid="true"' : ''} data-oi-literal>` +
			(error
				? `<p class="theme-code-rule-problem" role="alert">${escapeHtml(error)}</p>`
				: `<p class="theme-code-rule-hint">${escapeHtml(t('Commas or spaces between names. The case counts, so list each spelling a block may write: Python, python, py, PY.'))}</p>`)
		);
	};
	/** What is wrong with a rule's names, if anything: each one word as after Code:, none in another rule. */
	const codeNameProblem = (nameList: readonly string[], except: string | undefined): string | undefined => {
		const bad = nameList.find((name) => !codeNamePattern.test(name));
		if (bad !== undefined) return t('A name is one word, as after Code: (letters, numbers, and + # . - _).');
		for (const each of codeRuleList()) {
			if (each.id === except) continue;
			const taken = nameList.find((name) => each.nameList.includes(name));
			if (taken !== undefined) return t('{name} is already in the rule {rule}.', { name: taken, rule: each.nameList.join(', ') });
		}
		return undefined;
	};
	/** A new rule from the names typed: its id from the first (unique whatever the case), chosen at once. */
	const addCodeRule = (value: string): void => {
		// once: the field leaving the page (its redraw) blurs it and would ask again
		if (!codeRuleAdding) return;
		codeRuleAdding = false;
		const nameList = [...new Set(codeNameListOf(value))];
		codeRuleError = undefined;
		if (nameList.length === 0) return render();
		const problemText = codeNameProblem(nameList, undefined);
		if (problemText) {
			codeRuleAdding = true;
			codeRuleError = { rule: '', text: value, message: problemText };
			render();
			return focusEnd('[data-code-rule-new]');
		}
		const taken = new Set(codeRuleList().map((each) => each.id.toLowerCase()));
		const stem = codeRuleIdOf(nameList[0]!);
		let id = stem;
		for (let count = 2; taken.has(id.toLowerCase()); count++) id = `${stem}${count}`;
		codeRule = id;
		fontOpen = undefined;
		change(`rule:${id}`, withToken(`Code.${id}.Language`, nameList.join(', '), false));
	};
	/** A field drawn again, its caret at the end, to go on typing. */
	const focusEnd = (selector: string): void => {
		const field = container.querySelector<HTMLInputElement>(selector);
		field?.focus();
		field?.setSelectionRange(field.value.length, field.value.length);
	};
	/** A rule's names changed: written as a list (`Python, python, py`), one step of Ctrl+Z. */
	const setCodeRuleName = (id: string, value: string): void => {
		const nameList = [...new Set(codeNameListOf(value))];
		const problemText = nameList.length === 0 ? t('A rule needs at least one name.') : codeNameProblem(nameList, id);
		if (problemText) {
			codeRuleError = { rule: id, text: value, message: problemText };
			render();
			return focusEnd(`[data-code-rule-name="${id}"]`);
		}
		const hadError = codeRuleError !== undefined;
		codeRuleError = undefined;
		const text = nameList.join(', ');
		if (text === (chainToken(`Code.${id}.Language`) ?? id)) {
			if (hadError) render();
			return;
		}
		change(`rule:${id}`, withToken(`Code.${id}.Language`, text, false));
	};

	/** A rule taken away: its names, colors (both modes), and fonts go, one step of Ctrl+Z. */
	const resetLanguage = (language: string): void => {
		const prefix = `Code.${language}.`;
		const keep = (map: Readonly<Record<string, string>> | undefined): Record<string, string> => Object.fromEntries(Object.entries(map ?? {}).filter(([key]) => !key.startsWith(prefix)));
		change(`language:${language}`, { ...theme, token: keep(theme.token), ...(theme.color ? { color: { Light: keep(theme.color.Light), Dark: keep(theme.color.Dark) } } : {}) });
	};

	/** Lights a module token up: its parts in the picture (the rest fade), its row, and the caption. */
	const lightUp = (token: string | undefined): void => {
		const sample = container.querySelector<HTMLElement>('.theme-block-sample');
		if (!sample) return;
		// a color with a part in the picture lights it and dims the rest; one without leaves the picture be
		const shownHere = token !== undefined && [...sample.querySelectorAll('[data-token]')].some((element) => element.getAttribute('data-token') === token);
		if (shownHere) sample.dataset.lit = token;
		else delete sample.dataset.lit;
		for (const element of sample.querySelectorAll('[data-token]')) element.classList.toggle('lit', element.getAttribute('data-token') === token);
		for (const row of container.querySelectorAll<HTMLElement>('.theme-block-token')) row.classList.toggle('lit', (row.dataset.color ?? row.dataset.rowToken) === token);
		const caption = container.querySelector<HTMLElement>('.theme-block-caption');
		if (caption) caption.innerHTML = captionHtml(token);
	};

	/** The picture and the Undo and Redo buttons, after a change that keeps the rest as it is (a slider). */
	const drawHead = (): void => {
		const holder = container.querySelector<HTMLElement>('.theme-editor-thumb');
		if (holder && option.thumb) holder.innerHTML = option.thumb(theme.name);
		const undo = container.querySelector<HTMLButtonElement>('[data-history="Undo"]');
		const redo = container.querySelector<HTMLButtonElement>('[data-history="Redo"]');
		if (undo) undo.disabled = !canStep('Undo');
		if (redo) redo.disabled = !canStep('Redo');
	};

	/** The name, where it is kept, and the arrows; a built-in theme says what a change does instead. */
	const headHtml = (): string =>
		'<div class="theme-editor-head">' +
		`<div class="theme-editor-thumb">${option.thumb?.(theme.name) ?? ''}</div>` +
		'<div class="theme-editor-title">' +
		`<input type="text" class="theme-editor-name" data-name value="${escapeHtml(theme.name)}" spellcheck="false" aria-label="${escapeHtml(t('Theme name'))}"${draft ? ' disabled data-oi-literal' : ''}>` +
		'<div class="theme-editor-row">' +
		(draft
			? `<span class="theme-editor-built-in">${escapeHtml(t('Built in. Change anything and it becomes a theme of yours, {name}, in this browser.', { name: freeName(draft) }))}</span>`
			: // the vault a choice only when one is open whose files stay (not the guide, in memory)
				whereHtml()) +
		`<button type="button" class="theme-editor-icon" data-history="Undo" title="${escapeHtml(t('Undo (Ctrl+Z)'))}" aria-label="${escapeHtml(t('Undo'))}"${canStep('Undo') ? '' : ' disabled'}>↶</button>` +
		`<button type="button" class="theme-editor-icon" data-history="Redo" title="${escapeHtml(t('Redo (Ctrl+Shift+Z)'))}" aria-label="${escapeHtml(t('Redo'))}"${canStep('Redo') ? '' : ' disabled'}>↷</button>` +
		'</div></div></div>';
	/** Where a theme of yours is kept, as the snippets say it: this browser, or the open vault (its file named); a choice that moves it. */
	const whereHtml = (): string => {
		const vault = lastingVault(context.extension<VaultFile>(vaultFileExtension))?.name();
		return (
			`<select data-where aria-label="${escapeHtml(t('Where it is kept'))}">` +
			`<option value="Device"${where === 'Device' ? ' selected' : ''}>${escapeHtml(t('In this browser, for every vault'))}</option>` +
			(where === 'Vault' || vault ? `<option value="Vault"${where === 'Vault' ? ' selected' : ''}>${escapeHtml(vault ? t('In the vault {name}', { name: vault }) : t('In this vault'))}</option>` : '') +
			'</select>' +
			(where === 'Vault' ? `<code class="theme-editor-path" data-oi-literal>${escapeHtml(`.oi/Theme/${theme.name}.oi`)}</code>` : '')
		);
	};
	/** Where it is kept, Export, and Delete (a built-in theme can't be deleted). */
	const footHtml = (): string =>
		'<div class="theme-editor-foot">' +
		`<span class="theme-editor-note">${escapeHtml(draft ? t('Built into the app.') : where === 'Vault' ? t('A file in the vault’s .oi/Theme folder, so it travels with the folder.') : t('Kept in this browser’s storage for the app, for every vault opened here: not a file, so clearing this site’s data deletes it.'))}</span>` +
		`<button type="button" class="theme-editor-button" data-action="Export">${escapeHtml(t('Export'))}</button>` +
		(draft ? '' : `<button type="button" class="theme-editor-button danger" data-action="Delete">${escapeHtml(t('Delete'))}</button>`) +
		'</div>';
	/** Rows the app adds to the part shown (the language, under Type), filled once it is on the page. */
	const fillSlot = (): void => {
		const host = container.querySelector<HTMLElement>('.theme-editor-slot');
		if (host) option.slot?.[part]?.(host);
	};
	/** The head and foot again, the part left as it is (a slider being dragged made a built-in theme yours). */
	const drawFrame = (): void => {
		const head = container.querySelector('.theme-editor-head');
		const foot = container.querySelector('.theme-editor-foot');
		if (head) head.outerHTML = headHtml();
		if (foot) foot.outerHTML = footHtml();
		keepSession();
	};

	let rendering = false;
	const render = (): void => {
		// a field leaving the page as it is drawn again fires its change, which may ask for another: that one comes after
		if (rendering) return void queueMicrotask(render);
		rendering = true;
		try {
			draw();
		} finally {
			rendering = false;
		}
	};
	const draw = (): void => {
		// the mode shown is the app's: Appearance's Light and Dark and these are one setting
		mode = context.theme().mode;
		if (!shownPartList().includes(part)) part = shownPartList()[0] ?? 'Layout';
		keepSession();
		container.innerHTML =
			'<div class="theme-editor">' +
			headHtml() +
			`<nav class="theme-editor-nav">${shownPartList().map((item) => `<button type="button" data-part="${item}" aria-pressed="${item === part}">${escapeHtml(partTitle(item))}</button>`).join('')}</nav>` +
			`<div class="theme-editor-part">${option.slot?.[part] ? '<div class="theme-editor-slot"></div>' : ''}${partHtml()}</div>` +
			footHtml() +
			'<div class="theme-editor-problem" role="alert"></div>' +
			'</div>';
		fillSlot();
		placePanel();
		// the list of status items to add opens leftward when there is no room on the right
		const menu = container.querySelector<HTMLElement>('.theme-status-menu');
		if (menu && menu.getBoundingClientRect().right > container.getBoundingClientRect().right - 4) menu.classList.add('end');
	};

	/** A color for a token, from the Palette's menu where it is on (a theme color comes back as its hex), else the browser's. */
	/** The colors made from one, in each mode the theme has: a background tints the layers, an accent makes its soft shade. */
	const seedColor = (seed: 'Background' | 'Accent', hex: string): void => {
		let next = theme;
		const modeList: ThemeMode[] = theme.color ? (['Light', 'Dark'] as const).filter((each) => theme.color![each]) : [theme.mode];
		for (const each of modeList) {
			const own = { ...(next.color?.[each] ?? next.token) };
			const madeList =
				seed === 'Background'
					? backgroundToken(hex, { name: theme.name, mode: each, token: own })
					: accentToken(hex, { name: theme.name, mode: each, token: { ...own, 'Color.Background': own['Color.Background'] ?? (each === mode ? (hexOf(shown('Color.Background')) ?? '') : '') } });
			next = next.color ? { ...next, color: { ...next.color, [each]: { ...own, ...madeList } } } : { ...next, token: { ...next.token, ...madeList } };
		}
		change(`seed:${seed}`, next);
	};
	/** A color asked for at a place: from the Palette's menu (a theme color as its hex now), else the browser's own. */
	const askColor = (x: number, y: number, current: string | undefined, title: string, set: (value: string | undefined) => void, none = true): void => {
		const picker = context.extension<ColorPicker>(colorPickerExtension);
		if (picker) {
			picker.open({
				x,
				y,
				...(current ? { current } : {}),
				title,
				none,
				onPick: (color) => {
					if (!color) return set(undefined);
					set(normalizeHex(color) ?? hexOf(`var(${tokenVariable(color.includes('.') ? color : `Color.${color}`)})`));
				},
			});
			return;
		}
		const input = Object.assign(document.createElement('input'), { type: 'color', value: current ?? '#888888' });
		input.addEventListener('input', () => set(input.value));
		input.click();
	};
	/**
	 * A gradient of the theme (its own, or a block's) in the gradient picker, shown as it changes; None
	 * takes this one back (the base theme's, or for a block the theme's own gradient).
	 */
	const pickGradient = (token: string, x: number, y: number): void => {
		const picker = context.extension<GradientPicker>(gradientPickerExtension);
		if (!picker) return;
		const at = mode;
		// what it is now, each color as a hex code (a theme color's variable as what it is)
		const current = gradientListOfCss(gradientNow(token))?.map((part) => {
			const place = /^(.*?)\s+(-?\d+(?:\.\d+)?%)$/.exec(part);
			const color = place ? place[1]! : part;
			const hex = hexOf(color) ?? color;
			return place ? `${hex} ${place[2]}` : hex;
		});
		const cssOf = (color: string): string => normalizeHex(color) ?? `var(${tokenVariable(color.includes('.') ? color : `Color.${color}`)})`;
		const write = (list: string[] | undefined, redraw: boolean): void => {
			mode = at;
			change(`gradient:${token}:${mode}`, withToken(token, list ? gradientCssText(readGradient(list), cssOf) : undefined, true), redraw);
		};
		picker.open({
			x,
			y,
			...(current ? { current } : {}),
			title: tokenTitle(token),
			noneTitle: token === 'Color.Gradient' ? t('From the base theme') : t('Same as the theme’s gradient'),
			onChange: (list) => write(list, false),
			onPick: (list) => write(list, true),
		});
	};
	const pickColor = (token: string, x: number, y: number, title: string): void => {
		const at = mode;
		askColor(x, y, hexOf(ownColor(token) ?? shown(token)), title, (value) => {
			mode = at;
			change(`color:${token}:${mode}`, withToken(token, value, true));
		});
	};

	container.onclick = (event) => {
		// a part of a block's picture: its color, picked where it was clicked
		const piece = (event.target as Element).closest('.theme-block-sample [data-token]');
		if (piece) {
			const token = piece.getAttribute('data-token')!;
			if (isCornerToken(token)) {
				const slider = container.querySelector<HTMLInputElement>(`input[data-block-radius="${CSS.escape(token)}"]`);
				slider?.closest('.theme-block-token')?.scrollIntoView({ block: 'nearest' });
				slider?.focus();
			} else if (isGradientToken(token)) pickGradient(token, event.clientX, event.clientY + 8);
			else pickColor(token, event.clientX, event.clientY + 8, tokenTitle(token));
			return;
		}
		const target = (event.target as Element).closest<HTMLElement>('button');
		if (!target || !container.contains(target)) return;
		const data = target.dataset;
		if (data.history) history(data.history === 'Redo' ? 'Redo' : 'Undo');
		else if (data.block) {
			blockModule = data.block;
			render();
		}
		else if (data.option && data.value !== undefined) setOption(data.option, data.value);
		else if (data.optionReset) setOption(data.optionReset, undefined);
		else if (data.codeRuleRemove) {
			if (codeRule === data.codeRuleRemove) codeRule = undefined;
			fontOpen = undefined;
			resetLanguage(data.codeRuleRemove);
		} else if (data.codeRule !== undefined) {
			codeRule = data.codeRule || undefined;
			codeRuleAdding = false;
			codeRuleError = undefined;
			fontOpen = undefined;
			render();
		} else if ('codeRuleAdd' in data) {
			codeRuleAdding = true;
			codeRuleError = undefined;
			render();
			container.querySelector<HTMLInputElement>('[data-code-rule-new]')?.focus();
		} else if (data.codeFontReset) change(`token:${data.codeFontReset}`, withToken(data.codeFontReset, undefined, false));
		else if (data.gradient) {
			const rect = target.getBoundingClientRect();
			pickGradient(data.gradient, rect.left, rect.bottom + 4);
		}
		else if (data.optionColor) {
			const name = data.optionColor;
			const rect = target.getBoundingClientRect();
			const item = optionNow()[name];
			askColor(rect.left, rect.bottom + 4, item?.value ?? item?.default, item ? optionTitle(name, item) : name, (value) => value && setOption(name, value));
		} else if (data.optionPicture) {
			const name = data.optionPicture;
			const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
			input.addEventListener('change', () => {
				const file = input.files?.[0];
				if (!file || file.size > 2 * 1024 * 1024) return;
				const reader = new FileReader();
				reader.addEventListener('load', () => setOption(name, String(reader.result).replace(/^data:[^,]*,/, '')));
				reader.readAsDataURL(file);
			});
			input.click();
		} else if (data.part) {
			part = data.part as Part;
			render();
			// another part starts at its top: from a link far down (Block part ›), its tabs come into view (after
			// the page kept its length, so a shorter part doesn't pull it first)
			queueMicrotask(() => container.querySelector('.theme-editor-nav')?.scrollIntoView({ block: 'nearest' }));
		} else if (data.mode) {
			const next: ThemeMode = data.mode === 'Dark' ? 'Dark' : 'Light';
			if (next === mode) return;
			// the app's mode, as Appearance's Light and Dark choose it: one step of Setting's Ctrl+Z
			if (shared) context.applyTheme(next);
			else {
				remember('mode');
				showMode(next);
			}
			option.onChange();
			render();
		} else if (data.fontOpen) {
			fontOpen = fontOpen === data.fontOpen ? undefined : data.fontOpen;
			render();
		} else if (data.fontPick !== undefined && fontOpen) change(`font:${fontOpen}`, withToken(fontOpen, data.fontPick, false));
		else if (data.fontRemove) removeFont(data.fontRemove);
		else if ('fontUse' in data) useDeviceFont();
		else if ('fontImport' in data) importFont();
		else if ('fontList' in data) {
			const query = (window as unknown as { queryLocalFonts?: () => Promise<readonly { family: string }[]> }).queryLocalFonts;
			void query?.().then(
				(list) => {
					deviceFontList = [...new Set(list.map((font) => font.family))].sort((a, b) => a.localeCompare(b));
					render();
				},
				() => problem(t('The browser didn’t let the app see this device’s fonts.')),
			);
		} else if (data.color) {
			const rect = target.getBoundingClientRect();
			pickColor(data.color, rect.left, rect.bottom + 4, target.getAttribute('aria-label') ?? target.querySelector('b')?.textContent ?? data.color);
		} else if (data.seed === 'Background' || data.seed === 'Accent') {
			const seed = data.seed;
			const rect = target.getBoundingClientRect();
			askColor(rect.left, rect.bottom + 4, hexOf(shown(seed === 'Background' ? 'Color.Page' : 'Color.Accent')), t(seed), (value) => value && seedColor(seed, value));
		}
		else if (data.palette || 'paletteAdd' in data) {
			const kind = listKindOf(data.list);
			const rect = target.getBoundingClientRect();
			const old = data.palette;
			const word = old && !old.startsWith('#') ? hexOf(`var(${tokenVariable(`Color.${old}`)})`) : old;
			askColor(rect.left, rect.bottom + 4, word, old ? t('Change this color') : t('Add a color'), (value) => value && setList(kind, old ? `color:${old}` : 'add', old ? listNow(kind).map((item) => (item === old ? value : item)) : [...listNow(kind), value]), false);
		} else if ('paletteText' in data) setList('Pen', 'text', ['Text', ...listNow('Pen')]);
		else if (data.paletteReset) change(`${data.paletteReset}:reset`, withToken(`Ink.${data.paletteReset}`, undefined, false));
		else if (data.paletteBar) {
			const store = storageOf(context);
			const all = readStoredJson<Record<string, Record<string, string | undefined>>>(store, barPaletteKey, {});
			store.write(barPaletteKey, JSON.stringify({ ...all, [theme.name]: { ...barUsed(), [data.paletteBar]: undefined } }));
			document.dispatchEvent(new CustomEvent(paletteChangeEvent));
			render();
		}
		else if (data.statusRemove) setList(listKindOf(data.list), 'remove', listNow(listKindOf(data.list)).filter((id) => id !== data.statusRemove));
		else if ('statusAdd' in data) {
			addOpen = addOpen === listKindOf(data.list) ? undefined : listKindOf(data.list);
			render();
		} else if (data.statusPick) {
			addOpen = undefined;
			setList(listKindOf(data.list), 'add', [...listNow(listKindOf(data.list)).filter((id) => id !== data.statusPick), data.statusPick]);
		} else if (data.layout && data.value) {
			change(`layout:${data.layout}`, { ...theme, layout: { ...(theme.layout ?? {}), [data.layout]: data.value } });
			// a place you dragged it to gives way to the one just chosen here
			if (data.layout === 'Bar') context.setSetting?.('Board.Bar', undefined);
			if (data.layout === 'DockSide') {
				const store = storageOf(context);
				const place = { ...readStoredJson<Record<string, string>>(store, 'OctaetherInk.DockPlace', {}) };
				delete place[theme.name];
				store.write('OctaetherInk.DockPlace', JSON.stringify(place));
			}
		}
		else if (data.token && data.value !== undefined) change(`token:${data.token}`, withToken(data.token, data.value || undefined, false));
		else if ('wallpaper' in data && data.value) chooseWallpaper(data.value);
		else if ('wallpaperRemove' in data) removePicture();
		else if ('cornerPreset' in data && data.value) {
			// every corner at once: one step back with Ctrl+Z
			const preset = cornerPresetList.find((item) => item.title === data.value);
			if (preset) change('corner:preset', { ...theme, token: { ...theme.token, ...Object.fromEntries(themeRadiusList.map((kind, index) => [`Radius.${kind}`, `${preset.list[index]}px`])) } });
		} else if ('shadow' in data && data.value) change(`shadow:${mode}`, withToken('Shadow.Page', data.value, true));
		else if (data.action === 'Export') exportTheme(draft && builtIn ? { ...builtIn, origin: undefined } : theme, library);
		else if (data.action === 'Delete') {
			// at once, no asking: Undo here (or Ctrl+Z) brings it back, in use, its editor open
			clearTimeout(saveTimer);
			const back = theme.base ?? 'Classic';
			const gone = theme;
			const goneWhere = where;
			const bringBack = (): void =>
				void library.save(gone, goneWhere).then(() => {
					context.applyTheme(gone.name, { history: false });
					option.onChange();
					// Setting, open, draws its page again: the theme's editor with it
					document.dispatchEvent(new Event('oi-setting-redraw'));
				});
			const remove = (): Promise<void> =>
				library.remove(gone.name).then(() => {
					context.applyTheme(back, { history: false });
					// where the editor was: what happened, and the way back
					if (container.isConnected) {
						container.innerHTML = `<div class="theme-editor-gone"><span>${escapeHtml(t('“{name}” is deleted.', { name: gone.name }))}</span><button type="button" class="theme-editor-button" data-gone-undo>${escapeHtml(t('Undo'))}</button></div>`;
						container.querySelector('[data-gone-undo]')?.addEventListener('click', (event) => {
							event.stopPropagation();
							bringBack();
						});
					}
					option.onChange();
				});
			void remove().then(() => shared?.record(`Theme:${gone.name}:delete`, bringBack, () => void remove()));
		}
	};
	container.oncontextmenu = (event) => {
		const target = (event.target as Element).closest('[data-color], [data-row-token], .theme-block-sample [data-token]');
		const token = target?.getAttribute('data-color') ?? target?.getAttribute('data-row-token') ?? target?.getAttribute('data-token');
		if (!token) return;
		// a corner: back to its kind's in Shape
		if (isCornerToken(token)) {
			if (theme.token[token] === undefined) return;
			event.preventDefault();
			change(`radius:${token}`, withToken(token, undefined, false));
			return;
		}
		if (ownColor(token) === undefined) return;
		event.preventDefault();
		change(`color:${token}:${mode}`, withToken(token, undefined, true));
	};
	// pointing at a part of a block's picture, or at its row, lights that color up
	container.onpointerover = (event) => {
		if (!(event.target as Element).closest('.theme-block')) return;
		const target = (event.target as Element).closest('.theme-block-sample [data-token], .theme-block-token');
		lightUp(target?.getAttribute('data-token') ?? target?.getAttribute('data-color') ?? target?.getAttribute('data-row-token') ?? undefined);
	};
	container.onpointerleave = () => lightUp(undefined);
	// a status chip pressed (not its ×): dragged, it moves along the bar
	container.onpointerdown = (event) => {
		const chip = (event.target as Element).closest<HTMLElement>('.theme-status-chip');
		if (!chip || event.button !== 0 || (event.target as Element).closest('.theme-status-remove')) return;
		statusDrag = { kind: listKindOf(chip.dataset.list), id: chip.dataset.statusId!, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moving: false, before: null, chip };
		window.addEventListener('pointermove', onStatusMove);
		window.addEventListener('pointerup', onStatusUp);
		window.addEventListener('pointercancel', onStatusUp);
	};
	container.oninput = (event) => {
		const target = event.target as HTMLInputElement;
		// a font's name being typed: its letters show in it, and the device's list narrows to it
		if (target.dataset.fontName !== undefined) {
			const family = target.value.trim();
			const output = target.nextElementSibling as HTMLElement | null;
			if (output) output.style.fontFamily = deviceFamilyPattern.test(family) ? `'${family}', system-ui` : '';
			const query = family.toLowerCase();
			for (const item of container.querySelectorAll<HTMLElement>('.theme-font-grid.device .theme-font-item')) item.hidden = query !== '' && !item.dataset.fontFamily!.includes(query);
			return;
		}
		const glass = glassSliderList.find((item) => item.token === target.dataset.glass);
		if (glass) {
			const value = Number(target.value);
			const output = target.nextElementSibling;
			if (output) output.textContent = `${value}${glass.unit}`;
			change(`glass:${glass.token}`, withToken(glass.token, glass.through ? `${100 - value}%` : `${value}${glass.unit}`, false), false);
			return;
		}
		// a block's own corner: its own from now on
		if (target.dataset.blockRadius) {
			const token = target.dataset.blockRadius;
			const value = Number(target.value);
			const row = target.closest<HTMLElement>('.theme-block-token');
			const output = row?.querySelector('small');
			if (output) output.textContent = `${value}px`;
			change(`radius:${token}`, withToken(token, `${value}px`, false), false);
			if (row) {
				row.dataset.own = '';
				row.title = t('Yours; right-click to take it back');
			}
			return;
		}
		if (!target.dataset.radius) return;
		const kind = target.dataset.radius.slice('Radius.'.length) as RadiusKind;
		const value = Number(target.value);
		const output = target.nextElementSibling;
		if (output) output.textContent = cornerText(kind, value);
		// a tag's last step: round, whatever its height
		change(`radius:${target.dataset.radius}`, withToken(target.dataset.radius, `${kind === 'Tag' && value >= cornerMap.Tag.max ? 999 : value}px`, false), false);
		// the look for all corners now matches one, or none
		const presetNow = cornerPresetNow();
		for (const chip of container.querySelectorAll<HTMLElement>('[data-corner-preset]')) chip.setAttribute('aria-pressed', String(chip.dataset.value === presetNow));
	};
	// the new rule's field left empty or as it was drawn (nothing to add): back to Add a rule; typed in, its change adds it
	const onFocusOut = (event: FocusEvent): void => {
		const field = event.target as HTMLInputElement;
		if (field.dataset?.codeRuleNew === undefined || !codeRuleAdding) return;
		if (field.value.trim() !== '' && field.value !== field.defaultValue) return;
		codeRuleAdding = false;
		codeRuleError = undefined;
		queueMicrotask(render);
	};
	// one listener per container: the editor mounted again on it takes the earlier one's place
	const earlier = focusOutMap.get(container);
	if (earlier) container.removeEventListener('focusout', earlier);
	container.addEventListener('focusout', onFocusOut);
	focusOutMap.set(container, onFocusOut);
	container.onkeydown = (event) => {
		if (event.key === 'Enter' && (event.target as HTMLElement).dataset.fontName !== undefined) {
			event.preventDefault();
			useDeviceFont();
		}
		// a new rule: Enter makes it, Escape leaves it; a rule's names: Enter keeps them
		const field = event.target as HTMLInputElement;
		if (field.dataset.codeRuleNew !== undefined) {
			if (event.key === 'Enter') {
				event.preventDefault();
				// typed since it was drawn: leaving it is its change; drawn with these names already: tried again
				if (field.value === field.defaultValue) addCodeRule(field.value);
				else field.blur();
			} else if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				codeRuleAdding = false;
				codeRuleError = undefined;
				render();
			}
		} else if (field.dataset.codeRuleName && event.key === 'Enter') {
			// leaving the field is its change (once: a redraw here would blur it into a second); unchanged since drawn, tried again
			event.preventDefault();
			if (field.value === field.defaultValue) setCodeRuleName(field.dataset.codeRuleName, field.value);
			else field.blur();
		}
	};
	container.onchange = (event) => {
		const target = event.target as HTMLInputElement | HTMLSelectElement;
		if (target instanceof HTMLSelectElement && target.dataset.tokenSelect) {
			const token = target.dataset.tokenSelect;
			change(`token:${token}`, withToken(token, target.value || undefined, false));
			return;
		}
		if (target instanceof HTMLInputElement && 'codeRuleNew' in target.dataset) {
			addCodeRule(target.value);
			return;
		}
		if (target instanceof HTMLInputElement && target.dataset.codeRuleName) {
			setCodeRuleName(target.dataset.codeRuleName, target.value);
			return;
		}
		if (target instanceof HTMLInputElement && target.dataset.optionInput) {
			setOption(target.dataset.optionInput, target.value.trim() || undefined);
			return;
		}
		if (target instanceof HTMLSelectElement && 'where' in target.dataset) {
			const next = target.value === 'Vault' ? 'Vault' : 'Device';
			if (next === where) return;
			const before = where;
			where = next;
			clearTimeout(saveTimer);
			void library.save(theme, where).then(
				() => {
					option.onChange();
					render();
				},
				(error: unknown) => {
					where = before;
					render();
					problem(error instanceof Error ? error.message : String(error));
				},
			);
		} else if (target instanceof HTMLSelectElement && 'backdropFrom' in target.dataset) {
			if (target.value) takeBackdrop(target.value);
		} else if ('name' in target.dataset) void rename(target.value.trim());
	};
	// Ctrl+Z takes back the editor's own changes while you work in it (the last press was in it, or the
	// last change came from it; the name field keeps its own). On the document, first: a change redraws the
	// editor and the focus falls to the page
	const onPress = (event: PointerEvent): void => {
		if (!container.isConnected) return document.removeEventListener('pointerdown', onPress, true);
		workingHere = container.contains(event.target as Node);
		if (addOpen && !(event.target as Element).closest?.('.theme-status-add-holder')) closeStatusMenu();
	};
	const onKey = (event: KeyboardEvent): void => {
		if (!container.isConnected || !container.firstChild) {
			document.removeEventListener('keydown', onKey, true);
			document.removeEventListener('pointerdown', onPress, true);
			return;
		}
		if (event.key === 'Escape' && addOpen) {
			event.preventDefault();
			event.stopPropagation();
			closeStatusMenu();
			return;
		}
		const key = event.key.toLowerCase();
		// with the app's history, Setting and the page take Ctrl+Z: the steps are theirs too
		if (shared || !workingHere || !(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y')) return;
		if ((event.target as Element).closest('input[type="text"], textarea')) return;
		const kind = key === 'y' || event.shiftKey ? 'Redo' : 'Undo';
		// nothing of its own to take back: Setting's own Undo has it
		if ((kind === 'Undo' ? undoList : redoList).length === 0) return;
		event.preventDefault();
		event.stopPropagation();
		history(kind);
	};
	// an editor opened again in the same place: the last one's keys go
	stopMap.get(container)?.();
	stopMap.set(container, () => {
		for (const held of panelMap.values()) held.panel.destroy();
		document.removeEventListener('pointerdown', onPress, true);
		document.removeEventListener('keydown', onKey, true);
	});
	document.addEventListener('pointerdown', onPress, true);
	document.addEventListener('keydown', onKey, true);

	const rename = async (name: string): Promise<void> => {
		if (name === theme.name) return;
		if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) {
			problem(t('A theme’s name is one word in PascalCase, such as MyFolio.'));
			return;
		}
		if (context.themeList().some((item) => item.name === name) || name === 'Light' || name === 'Dark' || name === 'System') {
			problem(t('There is a theme of that name already.'));
			return;
		}
		clearTimeout(saveTimer);
		const old = theme.name;
		const order = library.ownList().map((item) => (item === old ? name : item));
		theme = { ...theme, name };
		undoList.length = 0;
		redoList.length = 0;
		await library.save(theme, where);
		await library.remove(old);
		library.order(order);
		context.applyTheme(name);
		option.onChange();
		render();
	};

	render();
}

/** Downloads a theme as its theme file. */
export function exportTheme(theme: ThemeDefinition, library: Library): void {
	const url = URL.createObjectURL(new Blob([library.format(theme)], { type: 'text/plain' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = `${theme.name}.oi`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
