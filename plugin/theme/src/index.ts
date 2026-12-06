// Theme plugin: the app's other looks, and themes you make. Each theme here is a whole design: where
// the ribbon, sidebar, and tabs sit (its layout), its shapes and fonts, and colors for light and dark.
// Folio (Swiss), Desk (paper on a desk), Dock (one calm column), and Notebook (OneNote's colored
// notebooks) are built in, with Paper and HighContrast. Themes you make or import live in a theme
// library: on this device (every vault sees them) or in the vault's `.oi/Theme/` (they travel with
// the folder), both as theme files (`Kind: Theme`). Choosing a theme stays the app's job (Setting →
// Appearance, Switch theme), so every theme shows in one list; Classic is built into the app.

import { migrateThemeFile } from './migration';
import { type PropertyValue, formatPairLineList, parseDocument, sectionToMap } from '@octaether/core-format';
import { type HostContext, type PluginDefinition, type ThemeDefinition, type ThemeEditOption, type ThemeOption, type ThemeLibrary, type ThemeMode, type StorageAccess, type VaultFile, browserStorage, readStoredJson, lastingVault, storageOf, t, themeLayoutChoice, themeLibraryExtension, vaultFileExtension } from '@octaether/core-sdk';

// ---------------------------------------------------------------- built-in designs

const fontSystem = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', 'Helvetica Neue', Arial, sans-serif";
const fontGrotesque = "'Helvetica Neue', Helvetica, 'Arial Nova', Arial, 'Nimbus Sans', system-ui, sans-serif";
const fontSerif = "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif";
const fontRounded = "ui-rounded, 'SF Pro Rounded', 'Varela Round', Nunito, 'Segoe UI', system-ui, sans-serif";
const fontOffice = "Calibri, Carlito, 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif";

/**
 * Wallpapers drawn in CSS (no picture to load), each in light and dark: soft pools of color, warm
 * around Octaether gold. The theme editor offers them; Glass uses Warm.
 */
export const wallpaperGradient = {
	Warm: {
		Light: 'radial-gradient(at 8% 12%, #eea94f 0, transparent 58%), radial-gradient(at 92% 8%, #e2805f 0, transparent 52%), radial-gradient(at 82% 92%, #9fb67a 0, transparent 58%), radial-gradient(at 14% 94%, #f1c77f 0, transparent 52%), #e8d3b4',
		Dark: 'radial-gradient(at 8% 12%, #80531a 0, transparent 58%), radial-gradient(at 92% 8%, #722c1d 0, transparent 52%), radial-gradient(at 82% 92%, #33492a 0, transparent 58%), radial-gradient(at 14% 94%, #5c3e12 0, transparent 52%), #120e0a',
	},
	Sage: {
		Light: 'radial-gradient(at 12% 12%, #b2c796 0, transparent 58%), radial-gradient(at 88% 20%, #e2d39c 0, transparent 52%), radial-gradient(at 60% 95%, #86a473 0, transparent 58%), #dfe5d2',
		Dark: 'radial-gradient(at 15% 15%, #344230 0, transparent 55%), radial-gradient(at 85% 25%, #4a4426 0, transparent 50%), radial-gradient(at 60% 90%, #22301f 0, transparent 55%), #111510',
	},
	Ember: {
		Light: 'radial-gradient(at 18% 82%, #c9412e 0, transparent 55%), radial-gradient(at 85% 18%, #e0664a 0, transparent 50%), radial-gradient(at 60% 60%, #f2a48a 0, transparent 60%), #f4d5cc',
		Dark: 'radial-gradient(at 18% 82%, #7a1d14 0, transparent 55%), radial-gradient(at 85% 18%, #8c2c1c 0, transparent 50%), radial-gradient(at 60% 60%, #3d0f0c 0, transparent 60%), #120807',
	},
	Ocean: {
		Light: 'radial-gradient(at 10% 15%, #7fb6e6 0, transparent 55%), radial-gradient(at 90% 20%, #9fd6d2 0, transparent 52%), radial-gradient(at 70% 92%, #4f86c6 0, transparent 58%), radial-gradient(at 15% 90%, #c3def2 0, transparent 50%), #dbe9f5',
		Dark: 'radial-gradient(at 10% 15%, #1d4f86 0, transparent 55%), radial-gradient(at 90% 20%, #155a5a 0, transparent 52%), radial-gradient(at 70% 92%, #12305e 0, transparent 58%), #070d17',
	},
	Stone: {
		Light: 'linear-gradient(160deg, #f1eee8 0%, #ddd7cc 55%, #c9c1b3 100%)',
		Dark: 'linear-gradient(160deg, #262421 0%, #1a1816 55%, #0f0e0d 100%)',
	},
} as const satisfies Readonly<Record<string, Readonly<Record<ThemeMode, string>>>>;

/** Swiss: a masthead, numbered sections, a strict grid, hairline rules, Swiss red, no rounded corners. */
export const folioTheme: ThemeDefinition = {
	name: 'Folio',
	mode: 'Light',
	explain: 'Swiss: a masthead, numbered sections, hairline rules, square corners',
	layout: { Ribbon: 'Top', Sidebar: 'Left', Tab: 'Underline', Tree: 'Index', Page: 'Flat', Start: 'Index' },
	token: {
		// what the pens and the highlighter offer, in order
		'Ink.Pen': 'Text, #e2231a, #0057b8, #ffb000, #00965e, #7a7a7a',
		'Ink.Highlighter': '#fff200, #ff8a7a, #8fd0ff, #b8e986',
		'Color.Gradient': 'linear-gradient(to right, #1a1a1a 0%, #e2231a 50%, #ffb000 100%)',
		// code in the Swiss manner: black and grey, red keywords, yellow numbers
		'Font.Code': "'IBM Plex Mono', 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
		// Chinese characters: a face to go with each Latin font
		'Font.Chinese.Body': "'Source Han Sans SC', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei'",
		'Font.Chinese.Heading': "'Source Han Sans SC', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei'",
		'Font.Chinese.UI': "'Source Han Sans SC', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei'",
		'Font.Chinese.Code': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.UI': fontGrotesque,
		'Font.Heading': fontGrotesque,
		'Font.Body': fontGrotesque,
		'Radius.Inline': '0px',
		'Radius.Control': '0px',
		'Radius.Highlight': '0px',
		'Radius.Block': '0px',
		'Radius.Card': '0px',
		'Radius.Menu': '0px',
		'Radius.Window': '0px',
		'Radius.Tag': '0px',
		'Heading.Weight': '700',
		'Heading.Spacing': '-0.022em',
		'Heading.Rule': '1.5px',
		// square corners everywhere: a plot's points too, like the dots in its list
		'Plot.PointShape': 'Square',
	},
	color: {
		Light: {
			'Code.Keyword': '#c42b1c',
			'Code.String': '#3b3a37',
			'Code.Comment': '#8a8680',
			'Code.Number': '#b07d00',
			'Code.Function': '#0d0d0d',
			'Code.Type': '#5c5a57',
			'Code.Background': '#f2f1ee',
			'Color.Sidebar': '#fafaf8',
			'Color.Card': '#f2f1ee',
			'Color.Text': '#0d0d0d',
			'Color.TextMuted': '#5c5a57',
			'Color.Background': '#fafaf8',
			'Color.Page': '#fafaf8',
			'Color.Chrome': '#fafaf8',
			'Color.Surface1': '#f2f1ee',
			'Color.Surface2': '#e8e6e2',
			'Color.Surface3': '#dad7d1',
			'Color.Border': '#d3d0ca',
			'Color.Accent': '#d1321d',
			'Color.AccentSoft': '#fbe3de',
			'Color.Highlight': '#ffec8a',
			'Color.Selection': '#f5d0c8',
			'Color.Danger': '#b4161b',
			// plots in the Swiss palette: red, black, grey, yellow
			'Plot.Color2': '#111111',
			'Plot.Color3': '#8a8680',
			'Plot.Color4': '#e0a400',
		},
		Dark: {
			'Color.Gradient': 'linear-gradient(to right, #8c1a10 0%, #ff4a2c 50%, #ffc233 100%)',
			'Code.Keyword': '#ff6a50',
			'Code.String': '#d6d2ca',
			'Code.Comment': '#7d7972',
			'Code.Number': '#f2c230',
			'Code.Function': '#f1efea',
			'Code.Type': '#b5b0a8',
			'Code.Background': '#171717',
			'Color.Sidebar': '#0e0e0e',
			'Color.Card': '#171717',
			'Color.Text': '#f1efea',
			'Color.TextMuted': '#9b968e',
			'Color.Background': '#0e0e0e',
			'Color.Page': '#0e0e0e',
			'Color.Chrome': '#0e0e0e',
			'Color.Surface1': '#171717',
			'Color.Surface2': '#202020',
			'Color.Surface3': '#2b2a29',
			'Color.Border': '#383634',
			'Color.Accent': '#ff5a3c',
			'Color.AccentSoft': '#3b1610',
			'Color.Highlight': '#5a4800',
			'Color.Selection': '#5a2418',
			'Plot.Color2': '#f1efea',
			'Plot.Color3': '#9b968e',
			'Plot.Color4': '#f2c230',
		},
	},
	origin: 'BuiltIn',
};

/** Paper on a desk: the note is a sheet with a soft shadow, the sidebar and tabs float beside it. */
export const deskTheme: ThemeDefinition = {
	name: 'Desk',
	mode: 'Light',
	explain: 'A sheet of paper on a desk, with a floating sidebar and rounded tabs',
	layout: { Ribbon: 'Left', Sidebar: 'Float', Tab: 'Pill', Tree: 'Plain', Page: 'Sheet', Start: 'Sheet' },
	token: {
		// what the pens and the highlighter offer, in order
		'Ink.Pen': 'Text, #1f2f5c, #6e2a1f, #2f4f2f, #9b6a1c, #4b2e5a, #5a4632',
		'Ink.Highlighter': '#f3d77a, #d8e2a0, #efbe98, #bcd3db, #e2c2cc',
		'Color.Gradient': 'linear-gradient(to right, #1f2f5c 0%, #2f5fa8 33%, #4fa3c8 67%, #a8dce0 100%)',
		// code in ink on paper, a typewriter face; Python and JavaScript each on their own tint
		'Font.Code': "'Courier Prime', 'Courier New', ui-monospace, Menlo, Consolas, monospace",
		// the names each rule covers, as blocks write them (case-sensitive)
		'Code.Python.Language': 'Python, python, py',
		'Code.JavaScript.Language': 'JavaScript, javascript, js',
		// Chinese characters: a face to go with each Latin font
		'Font.Chinese.Body': "'Source Han Serif SC', 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun'",
		'Font.Chinese.Heading': "'Songti SC', 'STSong', 'Source Han Serif SC', 'Noto Serif SC', 'SimSun'",
		'Font.Chinese.UI': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.Code': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.UI': fontSystem,
		'Font.Heading': fontSerif,
		'Font.Body': fontSerif,
		'Radius.Inline': '4px',
		'Radius.Control': '8px',
		'Radius.Highlight': '8px',
		'Radius.Block': '10px',
		'Radius.Card': '14px',
		'Radius.Menu': '12px',
		'Radius.Window': '16px',
		'Radius.Tag': '999px',
		'Heading.Weight': '650',
		'Heading.Spacing': '-0.005em',
	},
	color: {
		Light: {
			'Code.Keyword': '#7a3b1e',
			'Code.String': '#4f6b2a',
			'Code.Comment': '#9a8f7f',
			'Code.Number': '#a0521a',
			'Code.Function': '#5a3f2a',
			'Code.Type': '#2f5e64',
			'Code.Background': '#f3ede2',
			'Code.Python.Background': '#eef1e4',
			'Code.Python.Label': '#4f6b2a',
			'Code.JavaScript.Background': '#f5ecd9',
			'Code.JavaScript.Label': '#a0521a',
			'Color.Sidebar': '#fffdf9',
			'Color.Card': '#f6f2ea',
			'Color.Text': '#2a241c',
			'Color.TextMuted': '#74695a',
			'Color.Background': '#fffdf9',
			'Color.Page': '#fffdf9',
			'Color.Chrome': '#ebe5da',
			'Color.Surface1': '#f6f2ea',
			'Color.Surface2': '#eee8dc',
			'Color.Surface3': '#e3dccd',
			'Color.Border': '#dcd3c2',
			'Color.Accent': '#8a5f14',
			'Color.AccentSoft': '#f5ead6',
			'Color.Highlight': '#fbe7a1',
			'Color.Selection': '#efdcb6',
			'Shadow.Page': '0 1px 2px rgba(60, 45, 20, 0.06), 0 14px 44px rgba(60, 45, 20, 0.1)',
		},
		Dark: {
			'Color.Gradient': 'linear-gradient(to right, #3d5fa8 0%, #4f8fd0 33%, #6fc3e0 67%, #c8eef0 100%)',
			'Code.Keyword': '#e0a272',
			'Code.String': '#b7c98a',
			'Code.Comment': '#8c8273',
			'Code.Number': '#e8b06a',
			'Code.Function': '#e6c79a',
			'Code.Type': '#8cc4bd',
			'Code.Background': '#2a241e',
			'Code.Python.Background': '#262b20',
			'Code.Python.Label': '#b7c98a',
			'Code.JavaScript.Background': '#2e2618',
			'Code.JavaScript.Label': '#e8b06a',
			'Color.Sidebar': '#1c1a17',
			'Color.Card': '#23211d',
			'Color.Text': '#ece6dc',
			'Color.TextMuted': '#a39a8c',
			'Color.Background': '#1c1a17',
			'Color.Page': '#1c1a17',
			'Color.Chrome': '#0f0e0c',
			'Color.Surface1': '#23211d',
			'Color.Surface2': '#2b2824',
			'Color.Surface3': '#36322c',
			'Color.Border': '#3f3a33',
			'Color.Accent': '#dcae55',
			'Color.AccentSoft': '#352b19',
			'Color.Highlight': '#574400',
			'Color.Selection': '#4a3b20',
			'Shadow.Page': '0 1px 2px rgba(0, 0, 0, 0.4), 0 18px 50px rgba(0, 0, 0, 0.4)',
		},
	},
	origin: 'BuiltIn',
};

/** One calm column: no tab row, the sidebar slides over the page, tools in a floating dock; sage and soft. */
export const dockTheme: ThemeDefinition = {
	name: 'Dock',
	mode: 'Light',
	explain: 'One calm column: tools in a floating dock, the sidebar slides over the page',
	layout: { Ribbon: 'Dock', Sidebar: 'Overlay', Tab: 'Breadcrumb', Tree: 'Plain', Page: 'Flat', Start: 'Tile' },
	token: {
		// what the pens and the highlighter offer, in order
		'Ink.Pen': 'Text, #4a7c59, #b5562f, #33658a, #c9a227, #8a4f7d, #2a9d8f',
		'Ink.Highlighter': '#eef08a, #bfe3c4, #f6cfa6, #bfe0ea, #ecc9e6',
		'Color.Gradient': 'linear-gradient(to right, #33658a 0%, #2a9d8f 33%, #8fc27a 67%, #e9d67a 100%)',
		// code in sage and clay, a rounded face
		'Font.Code': "'Fira Code', 'Cascadia Code', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
		// Chinese characters: a face to go with each Latin font
		'Font.Chinese.Body': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.Heading': "'Yuanti SC', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC'",
		'Font.Chinese.UI': "'Yuanti SC', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC'",
		'Font.Chinese.Code': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.UI': fontRounded,
		'Font.Heading': fontRounded,
		'Font.Body': fontSystem,
		'Radius.Inline': '7px',
		'Radius.Control': '12px',
		'Radius.Highlight': '12px',
		'Radius.Block': '16px',
		'Radius.Card': '22px',
		'Radius.Menu': '18px',
		'Radius.Window': '26px',
		'Radius.Tag': '999px',
		'Heading.Weight': '700',
		'Heading.Spacing': '-0.024em',
	},
	color: {
		Light: {
			'Code.Keyword': '#4e7a5a',
			'Code.String': '#7a6a3a',
			'Code.Comment': '#9aa39a',
			'Code.Number': '#a8673a',
			'Code.Function': '#3e6b78',
			'Code.Type': '#5d6f8a',
			'Code.Background': '#eef2ec',
			'Color.Sidebar': '#f8f9f6',
			'Color.Card': '#f1f3ef',
			'Color.Text': '#1d221e',
			'Color.TextMuted': '#66705f',
			'Color.Background': '#fbfcfa',
			'Color.Page': '#f8f9f6',
			'Color.Chrome': '#eef1ec',
			'Color.Surface1': '#f1f3ef',
			'Color.Surface2': '#e7ebe4',
			'Color.Surface3': '#dbe1d7',
			'Color.Border': '#d8ddd3',
			'Color.Accent': '#4a7c59',
			'Color.AccentSoft': '#e2eee5',
			'Color.Highlight': '#f2e9a0',
			'Color.Selection': '#cfe3d4',
		},
		Dark: {
			'Color.Gradient': 'linear-gradient(to right, #4f8bb8 0%, #3cbfae 33%, #a6d68e 67%, #f2e08a 100%)',
			'Code.Keyword': '#93c7a0',
			'Code.String': '#d6c48a',
			'Code.Comment': '#7f897f',
			'Code.Number': '#e3a477',
			'Code.Function': '#8cc3d0',
			'Code.Type': '#a9b8d4',
			'Code.Background': '#1c221d',
			'Color.Sidebar': '#121512',
			'Color.Card': '#1b201b',
			'Color.Text': '#e7ece5',
			'Color.TextMuted': '#9aa597',
			'Color.Background': '#151915',
			'Color.Page': '#121512',
			'Color.Chrome': '#1a1f1a',
			'Color.Surface1': '#1b201b',
			'Color.Surface2': '#232a23',
			'Color.Surface3': '#2d352d',
			'Color.Border': '#343d34',
			'Color.Accent': '#8cc79c',
			'Color.AccentSoft': '#1f3326',
			'Color.Highlight': '#4a4515',
			'Color.Selection': '#2c4a35',
		},
	},
	origin: 'BuiltIn',
};

/** OneNote: colored notebooks and sections in the sidebar, tabs tinted by their note's folder; raspberry. */
export const notebookTheme: ThemeDefinition = {
	name: 'Notebook',
	mode: 'Light',
	explain: 'As in OneNote: colored notebooks and sections, tabs in their folder’s color',
	layout: { Ribbon: 'Left', Sidebar: 'Left', Tab: 'Section', Tree: 'Notebook', Page: 'Flat', Start: 'Notebook' },
	token: {
		// what the pens and the highlighter offer, in order
		'Ink.Pen': 'Text, #e6007e, #00a0e9, #8fc31f, #f39800, #6f3d9e, #00a99d, #e60012',
		'Ink.Highlighter': '#fff100, #7dfc8a, #ff8ae2, #7fe7ff, #ffb84d, #c9a7ff',
		'Color.Gradient': 'linear-gradient(to right, #6f3d9e 0%, #e6007e 33%, #f39800 67%, #f5d000 100%)',
		// code as a notebook keeps it
		'Font.Code': "'Cascadia Mono', Consolas, ui-monospace, 'SF Mono', Menlo, monospace",
		// Chinese characters: a face to go with each Latin font
		'Font.Chinese.Body': "'DengXian', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC'",
		'Font.Chinese.Heading': "'DengXian', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC'",
		'Font.Chinese.UI': "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.Code': "'DengXian', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC'",
		'Font.UI': "'Segoe UI', system-ui, -apple-system, Roboto, 'Noto Sans', Arial, sans-serif",
		'Font.Body': fontOffice,
		'Font.Heading': fontOffice,
		'Radius.Inline': '2px',
		'Radius.Control': '3px',
		'Radius.Highlight': '2px',
		'Radius.Block': '4px',
		'Radius.Card': '4px',
		'Radius.Menu': '4px',
		'Radius.Window': '6px',
		'Radius.Tag': '3px',
		'Heading.Weight': '600',
	},
	color: {
		Light: {
			'Code.Keyword': '#b5472a',
			'Code.String': '#3d7a2c',
			'Code.Comment': '#8f8a82',
			'Code.Number': '#b06d00',
			'Code.Function': '#7a5a12',
			'Code.Type': '#2f6f6a',
			'Code.Background': '#f7f6f2',
			'Color.Sidebar': '#f4f0f2',
			'Color.Card': '#faf7f8',
			'Color.Text': '#231c20',
			'Color.TextMuted': '#6e5f67',
			'Color.Background': '#ffffff',
			'Color.Page': '#ffffff',
			'Color.Chrome': '#f4f0f2',
			'Color.Surface1': '#faf7f8',
			'Color.Surface2': '#f1ebee',
			'Color.Surface3': '#e6dde1',
			'Color.Border': '#e0d6db',
			'Color.Accent': '#a8325a',
			'Color.AccentSoft': '#f8e4eb',
			'Color.Highlight': '#ffe9a3',
			'Color.Selection': '#f1cad8',
		},
		Dark: {
			'Color.Gradient': 'linear-gradient(to right, #9b6ad0 0%, #ff3d9a 33%, #ffad33 67%, #ffe04d 100%)',
			'Code.Keyword': '#f08a6c',
			'Code.String': '#9fcf8a',
			'Code.Comment': '#8f8a82',
			'Code.Number': '#f0b25a',
			'Code.Function': '#e3c06b',
			'Code.Type': '#7fc4b8',
			'Code.Background': '#1e1d1b',
			'Color.Sidebar': '#211c1f',
			'Color.Card': '#221d20',
			'Color.Text': '#ede6ea',
			'Color.TextMuted': '#a6979f',
			'Color.Background': '#1a1618',
			'Color.Page': '#1a1618',
			'Color.Chrome': '#211c1f',
			'Color.Surface1': '#221d20',
			'Color.Surface2': '#2b2529',
			'Color.Surface3': '#362e33',
			'Color.Border': '#3e353a',
			'Color.Accent': '#f07ea3',
			'Color.AccentSoft': '#3c1c29',
			'Color.Highlight': '#574400',
			'Color.Selection': '#52263a',
		},
	},
	origin: 'BuiltIn',
};

/** Warm paper and ink by day, cocoa and candlelight by night. */
export const paperTheme: ThemeDefinition = {
	name: 'Paper',
	mode: 'Light',
	explain: 'Warm paper and ink by day, cocoa and candlelight by night',
	token: {
		// what the pens and the highlighter offer, in order
		'Ink.Pen': 'Text, #4a3726, #7d2a1e, #2b3f63, #55602f, #a2662a',
		'Ink.Highlighter': '#ecd58e, #d4dcaa, #e6bfa1, #c3d0d8',
		'Color.Gradient': 'linear-gradient(to right, #3a2a1e 0%, #7d2a1e 33%, #c0762f 67%, #e3c07a 100%)',
		// Chinese characters: a face to go with each Latin font
		'Font.Chinese.Body': "'Songti SC', 'STSong', 'Source Han Serif SC', 'Noto Serif SC', 'SimSun'",
		'Font.Chinese.Heading': "'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', 'SimSun'",
		'Font.Chinese.UI': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.Code': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Body': fontSerif,
		'Font.Heading': fontSerif,
		'Radius.Inline': '3px',
		'Radius.Control': '5px',
		'Radius.Highlight': '4px',
		'Radius.Block': '2px',
		'Radius.Card': '4px',
		'Radius.Menu': '6px',
		'Radius.Window': '10px',
		'Radius.Tag': '3px',
	},
	color: {
		Light: {
			'Code.Keyword': '#8b3a2b',
			'Code.String': '#5d6b2f',
			'Code.Comment': '#9b8f7d',
			'Code.Number': '#a86a2a',
			'Code.Function': '#6b4f1d',
			'Code.Type': '#3f6b62',
			'Color.Sidebar': '#f1e7d4',
			'Color.Card': '#f1e7d4',
			'Color.Text': '#3b3128',
			'Color.TextMuted': '#7a6a58',
			'Color.Background': '#f8f1e3',
			'Color.Page': '#f8f1e3',
			'Color.Chrome': '#f1e7d4',
			'Color.Surface1': '#f1e7d4',
			'Color.Surface2': '#eadcc2',
			'Color.Surface3': '#e0cfb0',
			'Color.Border': '#d6c3a1',
			'Color.Accent': '#8a4b16',
			'Color.AccentSoft': '#f1dfc9',
			'Color.Danger': '#b3261e',
			'Color.Success': '#3d7a2e',
			'Color.Warning': '#8c6a00',
			'Color.Highlight': '#f5e08a',
			'Color.Selection': '#e8cfa3',
			'Code.Background': '#f1e7d4',
		},
		Dark: {
			'Color.Gradient': 'linear-gradient(to right, #8a6040 0%, #b04a34 33%, #e3a35f 67%, #f2d59a 100%)',
			'Code.Keyword': '#e39a7c',
			'Code.String': '#c4cf8f',
			'Code.Comment': '#94897a',
			'Code.Number': '#e9b47a',
			'Code.Function': '#e6c98f',
			'Code.Type': '#93c2b6',
			'Color.Sidebar': '#1b1510',
			'Color.Card': '#2a2119',
			'Color.Text': '#eadcc4',
			'Color.TextMuted': '#b19d82',
			'Color.Background': '#231b14',
			'Color.Page': '#231b14',
			'Color.Chrome': '#1b1510',
			'Color.Surface1': '#2a2119',
			'Color.Surface2': '#33281e',
			'Color.Surface3': '#3e3125',
			'Color.Border': '#4a3b2d',
			'Color.Accent': '#e3a35f',
			'Color.AccentSoft': '#3d2a17',
			'Color.Danger': '#f07f6d',
			'Color.Success': '#9cc47e',
			'Color.Warning': '#e8b84f',
			'Color.Highlight': '#5d4510',
			'Color.Selection': '#54391d',
			'Code.Background': '#2a2119',
		},
	},
	origin: 'BuiltIn',
};

/** The most contrast there is: black on white by day, white on black by night. */
export const highContrastTheme: ThemeDefinition = {
	name: 'HighContrast',
	mode: 'Dark',
	explain: 'The most contrast: black on white, or white on black',
	token: {
		// what the pens and the highlighter offer, in order
		'Ink.Pen': 'Text, #d00000, #0033cc, #007a00, #b35900, #7a00b3',
		'Ink.Highlighter': '#ffff00, #00ff00, #00ffff, #ff66ff',
		'Color.Gradient': 'linear-gradient(to right, #0033cc 0%, #d00060 50%, #ffcc00 100%)',
		// Chinese characters: a face to go with each Latin font
		'Font.Chinese.Body': "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.Heading': "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.UI': "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.Code': "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Source Han Sans SC'",
		'Radius.Inline': '0px',
		'Radius.Control': '4px',
		'Radius.Highlight': '0px',
		'Radius.Block': '4px',
		'Radius.Card': '6px',
		'Radius.Menu': '4px',
		'Radius.Window': '8px',
		'Radius.Tag': '4px',
	},
	color: {
		// pure black and white, the surfaces the page itself (parted by black lines, not by grays), every color at
		// least 7:1 on the page (WCAG AAA); one vivid accent, blue by day and yellow by night, apart from the warnings
		Light: {
			'Code.Keyword': '#a00000',
			'Code.String': '#005a00',
			'Code.Comment': '#1f1f1f',
			'Code.Number': '#5a00a8',
			'Code.Function': '#000000',
			'Code.Type': '#003c78',
			'Color.Sidebar': '#ffffff',
			'Color.Card': '#ffffff',
			'Color.Text': '#000000',
			'Color.TextMuted': '#1f1f1f',
			'Color.Background': '#ffffff',
			'Color.Page': '#ffffff',
			'Color.Chrome': '#ffffff',
			'Color.Surface1': '#ffffff',
			'Color.Surface2': '#e0e0e0',
			'Color.Surface3': '#c2c2c2',
			'Color.Border': '#000000',
			'Color.Accent': '#0030c8',
			'Color.AccentSoft': '#d6deff',
			'Color.Danger': '#b00000',
			'Color.Success': '#005a14',
			'Color.Warning': '#8a3a00',
			'Color.Highlight': '#ffff00',
			'Color.Selection': '#9cc3ff',
			'Code.Background': '#ffffff',
		},
		Dark: {
			'Color.Gradient': 'linear-gradient(to right, #4d8dff 0%, #ff3d8b 50%, #ffe14d 100%)',
			'Code.Keyword': '#ff8a8a',
			'Code.String': '#7dff7d',
			'Code.Comment': '#e6e6e6',
			'Code.Number': '#d7b4ff',
			'Code.Function': '#ffffff',
			'Code.Type': '#6ee6ff',
			'Color.Sidebar': '#000000',
			'Color.Card': '#000000',
			'Color.Text': '#ffffff',
			'Color.TextMuted': '#e6e6e6',
			'Color.Background': '#000000',
			'Color.Page': '#000000',
			'Color.Chrome': '#000000',
			'Color.Surface1': '#000000',
			'Color.Surface2': '#2b2b2b',
			'Color.Surface3': '#454545',
			'Color.Border': '#ffffff',
			'Color.Accent': '#ffff00',
			'Color.AccentSoft': '#3a3a00',
			'Color.Danger': '#ff7a7a',
			'Color.Success': '#5dff8a',
			'Color.Warning': '#ffb340',
			'Color.Highlight': '#5c5c00',
			'Color.Selection': '#0047b3',
			'Code.Background': '#000000',
		},
	},
	origin: 'BuiltIn',
};

/** Liquid glass over a warm wallpaper: the frame and sidebar clear and bending it at their edges, the page a frosted sheet on it. */
export const glassTheme: ThemeDefinition = {
	name: 'Glass',
	mode: 'Light',
	explain: 'Liquid glass over a warm wallpaper: the frame and sidebar clear, the page a frosted sheet floating on it',
	layout: { Ribbon: 'Left', Sidebar: 'Float', Tab: 'Pill', Tree: 'Plain', Page: 'Sheet', Start: 'Tile' },
	token: {
		// what the pens and the highlighter offer, in order
		'Ink.Pen': 'Text, #ff375f, #0a84ff, #30d158, #ff9f0a, #bf5af2, #64d2ff',
		'Ink.Highlighter': '#ffd60a, #a6f0c6, #ffb3c7, #9fdcff, #d9c2ff',
		'Color.Gradient': 'linear-gradient(to right, #0a84ff 0%, #bf5af2 33%, #ff375f 67%, #ff9f0a 100%)',
		// code bright on glass; Python and JavaScript each in their own tint
		'Font.Code': "'JetBrains Mono', 'Cascadia Code', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
		// the names each rule covers, as blocks write them (case-sensitive)
		'Code.Python.Language': 'Python, python, py',
		'Code.JavaScript.Language': 'JavaScript, javascript, js',
		// Chinese characters: a face to go with each Latin font
		'Font.Chinese.Body': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.Heading': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.UI': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.Chinese.Code': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
		'Font.UI': fontSystem,
		'Font.Heading': fontSystem,
		'Font.Body': fontSystem,
		'Radius.Inline': '5px',
		'Radius.Control': '10px',
		'Radius.Highlight': '10px',
		'Radius.Block': '12px',
		'Radius.Card': '16px',
		'Radius.Menu': '14px',
		'Radius.Window': '18px',
		'Radius.Tag': '999px',
		'Heading.Weight': '650',
		'Glass.Style': 'Liquid',
		'Glass.Frame': '34%',
		'Glass.Sidebar': '38%',
		'Glass.Page': '76%',
		'Glass.Card': '72%',
		'Glass.Block': '78%',
		'Glass.FrameBlur': '6px',
		'Glass.SidebarBlur': '10px',
		'Glass.PageBlur': '16px',
	},
	color: {
		Light: {
			'Code.Keyword': '#c2410c',
			'Code.String': '#4d7c0f',
			'Code.Comment': '#78716c',
			'Code.Number': '#b45309',
			'Code.Function': '#a16207',
			'Code.Type': '#0f766e',
			'Code.Background': 'rgba(255, 255, 255, 0.55)',
			'Code.Python.Background': 'rgba(236, 252, 203, 0.55)',
			'Code.Python.Label': '#4d7c0f',
			'Code.JavaScript.Background': 'rgba(254, 243, 199, 0.6)',
			'Code.JavaScript.Label': '#b45309',
			'Color.Sidebar': '#fffcf7',
			'Color.Card': '#fbf6ee',
			'Color.Text': '#221d17',
			'Color.TextMuted': '#6f6455',
			'Color.Background': '#fffdf9',
			'Color.Page': '#fffcf7',
			'Color.Chrome': '#f6efe4',
			'Color.Surface1': '#fbf6ee',
			'Color.Surface2': '#f2e9db',
			'Color.Surface3': '#e9dcc8',
			'Color.Border': '#e2d5c1',
			'Color.Accent': '#a0661c',
			'Color.AccentSoft': '#f6e7cf',
			'Color.Highlight': '#ffe7a0',
			'Color.Selection': '#f2d9b0',
			'Shadow.Page': '0 1px 2px rgba(60, 40, 15, 0.06), 0 18px 50px rgba(60, 40, 15, 0.14)',
			'Wallpaper.Gradient': wallpaperGradient.Warm.Light,
		},
		Dark: {
			'Color.Gradient': 'linear-gradient(to right, #3a9bff 0%, #cf74ff 33%, #ff5a7a 67%, #ffb340 100%)',
			'Code.Keyword': '#fdba74',
			'Code.String': '#bef264',
			'Code.Comment': '#a8a29e',
			'Code.Number': '#fcd34d',
			'Code.Function': '#fde68a',
			'Code.Type': '#5eead4',
			'Code.Background': 'rgba(20, 18, 16, 0.55)',
			'Code.Python.Background': 'rgba(54, 83, 20, 0.4)',
			'Code.Python.Label': '#bef264',
			'Code.JavaScript.Background': 'rgba(120, 53, 15, 0.4)',
			'Code.JavaScript.Label': '#fcd34d',
			'Color.Sidebar': '#1a1612',
			'Color.Card': '#231e19',
			'Color.Text': '#efe7dc',
			'Color.TextMuted': '#a89a88',
			'Color.Background': '#1c1814',
			'Color.Page': '#1a1612',
			'Color.Chrome': '#221d17',
			'Color.Surface1': '#231e19',
			'Color.Surface2': '#2c261f',
			'Color.Surface3': '#383027',
			'Color.Border': '#403629',
			'Color.Accent': '#e0a44f',
			'Color.AccentSoft': '#3a2a14',
			'Color.Highlight': '#5a4500',
			'Color.Selection': '#4d3a1d',
			'Shadow.Page': '0 1px 2px rgba(0, 0, 0, 0.4), 0 20px 56px rgba(0, 0, 0, 0.45)',
			'Wallpaper.Gradient': wallpaperGradient.Warm.Dark,
		},
	},
	origin: 'BuiltIn',
};

export const builtInThemeList: readonly ThemeDefinition[] = [folioTheme, deskTheme, dockTheme, notebookTheme, glassTheme, paperTheme, highContrastTheme];

// ---------------------------------------------------------------- theme files

/** Token groups written as sections of their own; any other token goes under `Module:`. */
const groupList = ['Color', 'Font', 'Size', 'Radius', 'Heading', 'Shadow', 'Space', 'Glass', 'Wallpaper', 'Hover'];
const headKeySet = new Set(['Kind', 'Name', 'Mode', 'Format', 'Base', 'Explain', 'Layout', 'Status', 'Light', 'Dark', 'Module', 'FontFile', 'WallpaperFile', 'Hook', 'Option', 'Editor', 'RibbonButton', 'HeaderButton']);
/** A status bar item's id: `App.Save`, `Text.WordCount`. */
const statusIdPattern = /^[A-Z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)+$/;
const optionKindList: readonly ThemeOption['kind'][] = ['Toggle', 'Choice', 'Length', 'Color', 'Number', 'Picture'];
const base64Pattern = /^[A-Za-z0-9+/]+={0,2}$/;

function flatten(value: PropertyValue, prefix: string, into: Record<string, string>): void {
	if (value instanceof Map) {
		for (const [key, item] of value) flatten(item, prefix ? `${prefix}.${key}` : key, into);
	} else if (typeof value === 'string' || typeof value === 'number') {
		into[prefix] = String(value);
	}
}

export interface ThemeParseResult {
	theme: ThemeDefinition | undefined;
	problemList: string[];
}

/**
 * Reads a theme file (`Kind: Theme`). `Layout:` places the app's parts; `Color:`, `Font:`, `Radius:`,
 * `Heading:`, `Shadow:` maps become tokens (`Color.Text`); `Light:` and `Dark:` hold the colors of
 * each mode (a theme with neither, and a `Mode`, has one set); `Module:` holds module tokens
 * (`Table.HeaderBackground`); `Base:` names a theme it builds on; `FontFile:` holds font files the theme
 * brings (a family name → the file in base64); `WallpaperFile:` its wallpaper pictures (`Light`, `Dark`,
 * in base64). Values are checked when applied.
 */
export function parseThemeDocument(text: string): ThemeParseResult {
	const problemList: string[] = [];
	// `CSS:` at the end, alone on its line, then the CSS on tab-indented lines, as written (not read as properties)
	const { source, css } = splitThemeCss(text);
	const document = parseDocument(source);
	if (document.kind !== 'Property') return { theme: undefined, problemList: ['a theme file must start with "Kind: Theme"'] };
	problemList.push(...document.problemList.map((problem) => `line ${problem.line + 1}: ${problem.message}`));
	const map = sectionToMap(document.section);
	if (map.get('Kind') !== 'Theme') problemList.push('Kind must be Theme');
	const name = map.get('Name');
	if (typeof name !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(name)) problemList.push('Name must be PascalCase, e.g. Midnight');
	const modeValue = map.get('Mode');
	if (modeValue !== undefined && modeValue !== 'Light' && modeValue !== 'Dark') problemList.push('Mode must be Light or Dark');
	const layout: Record<string, string> = {};
	const layoutMap = map.get('Layout');
	if (layoutMap instanceof Map) {
		for (const [key, value] of layoutMap) {
			const choiceList = themeLayoutChoice[key];
			if (!choiceList) problemList.push(`Layout has no "${key}" (it has ${Object.keys(themeLayoutChoice).join(', ')})`);
			else if (typeof value !== 'string' || !choiceList.includes(value)) problemList.push(`Layout ${key} is one of ${choiceList.join(', ')}`);
			else layout[key] = value;
		}
	}
	// the status bar's items, left to right (`Status: [App.Cursor, Text.WordCount]`)
	const statusValue = map.get('Status');
	let status: string[] | undefined;
	if (Array.isArray(statusValue)) {
		status = statusValue.map(String);
		const bad = status.find((id) => !statusIdPattern.test(id));
		if (bad !== undefined) problemList.push(`Status lists items by id, such as App.Save, not "${bad}"`);
	} else if (statusValue !== undefined) problemList.push('Status is a list of the status bar’s items, such as [App.Cursor, App.Save]');
	// the ribbon's buttons by command, the view header's by name, the editor's parts: lists. A name the app
	// doesn't know (a plugin that is off) is kept, never a problem
	const listOf = (key: string, example: string): string[] | undefined => {
		const value = map.get(key);
		if (value === undefined) return undefined;
		if (!Array.isArray(value)) {
			problemList.push(`${key} is a list, such as ${example}`);
			return undefined;
		}
		return value.map(String).filter(Boolean);
	};
	const ribbon = listOf('RibbonButton', '[Note.Create, Search.Vault, Graph.Open]');
	const header = listOf('HeaderButton', '[Back, Forward, View, More]');
	const editor = listOf('Editor', '[Layout, Color, Type, ThisTheme]');
	// controls of its own: `Option: {BannerHeight: {Title: Banner height, Kind: Length, Default: 160px}}`
	const option: Record<string, ThemeOption> = {};
	const optionMap = map.get('Option');
	if (optionMap instanceof Map) {
		for (const [optionName, value] of optionMap) {
			if (!/^[A-Z][A-Za-z0-9]*$/.test(optionName) || !(value instanceof Map)) {
				problemList.push(`Option ${optionName}: a PascalCase name and {Title, Kind, Default}`);
				continue;
			}
			const kind = String(value.get('Kind') ?? 'Toggle');
			if (!optionKindList.includes(kind as ThemeOption['kind'])) {
				problemList.push(`Option ${optionName}: Kind is one of ${optionKindList.join(', ')}`);
				continue;
			}
			const title = value.get('Title');
			const text = (key: string): string | undefined => {
				const item = value.get(key);
				if (item === undefined || item === null) return undefined;
				return typeof item === 'boolean' ? (item ? 'True' : 'False') : String(item);
			};
			const number = (key: string): number | undefined => (typeof value.get(key) === 'number' ? (value.get(key) as number) : undefined);
			const choice = value.get('Choice');
			option[optionName] = {
				title: title instanceof Map ? Object.fromEntries([...title].map(([language, words]) => [language, String(words)])) : String(title ?? optionName),
				kind: kind as ThemeOption['kind'],
				...(text('Default') !== undefined ? { default: text('Default') } : {}),
				...(text('Value') !== undefined ? { value: text('Value') } : {}),
				...(Array.isArray(choice) ? { choice: choice.map(String) } : {}),
				...(number('Min') !== undefined ? { min: number('Min') } : {}),
				...(number('Max') !== undefined ? { max: number('Max') } : {}),
				...(text('Explain') !== undefined ? { explain: text('Explain') } : {}),
			};
		}
	} else if (optionMap !== undefined) problemList.push('Option is a map: {Name: {Title, Kind, Default}}');
	if (problemList.length > 0 || typeof name !== 'string') return { theme: undefined, problemList };
	const token: Record<string, string> = {};
	for (const [key, value] of map) {
		if (headKeySet.has(key)) continue;
		flatten(value, key, token);
	}
	const moduleMap = map.get('Module');
	if (moduleMap instanceof Map) flatten(moduleMap, '', token);
	const color: Partial<Record<ThemeMode, Record<string, string>>> = {};
	for (const mode of ['Light', 'Dark'] as const) {
		const section = map.get(mode);
		if (!(section instanceof Map)) continue;
		const into: Record<string, string> = {};
		// a mode's module tokens (`Module: {Plot.Color1: …}`) keep their own names
		for (const [key, value] of section) flatten(value, key === 'Module' ? '' : key, into);
		color[mode] = into;
	}
	// files of earlier versions, as this one writes them (migration.ts)
	migrateThemeFile({ token, color, layout });
	const hasColor = color.Light !== undefined || color.Dark !== undefined;
	const mode: ThemeMode = modeValue === 'Dark' || modeValue === 'Light' ? modeValue : color.Light || !color.Dark ? 'Light' : 'Dark';
	const base = map.get('Base');
	const explain = map.get('Explain');
	const font: Record<string, string> = {};
	const fontMap = map.get('FontFile');
	if (fontMap instanceof Map) {
		for (const [family, value] of fontMap) {
			if (typeof value === 'string' && base64Pattern.test(value)) font[family] = value;
			else problemList.push(`FontFile ${family} is not a font file in base64`);
		}
	}
	const wallpaper: Partial<Record<ThemeMode, string>> = {};
	const wallpaperMap = map.get('WallpaperFile');
	if (wallpaperMap instanceof Map) {
		for (const [key, value] of wallpaperMap) {
			if (key !== 'Light' && key !== 'Dark') problemList.push(`WallpaperFile has Light and Dark, not "${key}"`);
			else if (typeof value === 'string' && base64Pattern.test(value)) wallpaper[key] = value;
			else problemList.push(`WallpaperFile ${key} is not a picture in base64`);
		}
	}
	const theme: ThemeDefinition = {
		name,
		mode,
		token,
		// no colors of its own and no mode: it follows the Mode setting with its base's colors
		...(hasColor ? { color } : modeValue === undefined ? { color: { Light: {}, Dark: {} } } : {}),
		...(Object.keys(layout).length ? { layout } : {}),
		...(status ? { status } : {}),
		...(typeof base === 'string' && base ? { base } : {}),
		...(typeof explain === 'string' && explain ? { explain } : {}),
		...(Object.keys(font).length ? { font } : {}),
		...(Object.keys(wallpaper).length ? { wallpaper } : {}),
		...(ribbon ? { ribbon } : {}),
		...(header ? { header } : {}),
		...(editor ? { editor } : {}),
		...(Object.keys(option).length ? { option } : {}),
		...(css ? { css } : {}),
	};
	return { theme, problemList };
}

/** Tokens as the nested maps a theme file writes (`Color.Text` → `Color: {Text: …}`), groups first. */
function sectionOf(token: Readonly<Record<string, string>>): Map<string, PropertyValue> {
	const section = new Map<string, PropertyValue>();
	const moduleMap = new Map<string, PropertyValue>();
	for (const [key, value] of Object.entries(token)) {
		const at = key.indexOf('.');
		const group = at > 0 ? key.slice(0, at) : '';
		if (!groupList.includes(group)) {
			moduleMap.set(key, value);
			continue;
		}
		let inner = section.get(group);
		if (!(inner instanceof Map)) {
			inner = new Map<string, PropertyValue>();
			section.set(group, inner);
		}
		(inner as Map<string, PropertyValue>).set(key.slice(at + 1), value);
	}
	if (moduleMap.size) section.set('Module', moduleMap);
	return section;
}

/** A theme as the text of its theme file (reads back to the same theme). */
export function formatThemeDocument(theme: ThemeDefinition): string {
	const lineList = ['Kind: Theme', `Name: ${theme.name}`, 'Format: Oi 1'];
	const modeList = theme.color ? (['Light', 'Dark'] as const).filter((mode) => theme.color![mode]) : [];
	if (theme.base) lineList.push(...formatPairLineList('Base', theme.base, 0));
	// a theme with one mode says which; one with both, only when it starts dark
	if (modeList.length === 0 || theme.mode !== 'Light') lineList.push(`Mode: ${theme.mode}`);
	if (theme.explain) lineList.push(...formatPairLineList('Explain', theme.explain, 0));
	if (theme.layout && Object.keys(theme.layout).length) lineList.push('', ...formatPairLineList('Layout', new Map(Object.entries(theme.layout)), 0));
	if (theme.status) lineList.push(...formatPairLineList('Status', [...theme.status], 0));
	if (theme.ribbon) lineList.push(...formatPairLineList('RibbonButton', [...theme.ribbon], 0));
	if (theme.header) lineList.push(...formatPairLineList('HeaderButton', [...theme.header], 0));
	if (theme.editor) lineList.push(...formatPairLineList('Editor', [...theme.editor], 0));
	if (theme.option && Object.keys(theme.option).length) {
		const optionMap = new Map<string, PropertyValue>();
		for (const [optionName, item] of Object.entries(theme.option)) {
			const entry = new Map<string, PropertyValue>([['Title', typeof item.title === 'string' ? item.title : new Map(Object.entries(item.title))], ['Kind', item.kind]]);
			if (item.default !== undefined) entry.set('Default', item.default);
			if (item.value !== undefined) entry.set('Value', item.value);
			if (item.choice) entry.set('Choice', [...item.choice]);
			if (item.min !== undefined) entry.set('Min', item.min);
			if (item.max !== undefined) entry.set('Max', item.max);
			if (item.explain !== undefined) entry.set('Explain', item.explain);
			optionMap.set(optionName, entry);
		}
		lineList.push('', ...formatPairLineList('Option', optionMap, 0));
	}
	const shared = sectionOf(theme.token);
	if (shared.size) lineList.push('');
	for (const [key, value] of shared) lineList.push(...formatPairLineList(key, value, 0));
	for (const mode of modeList) {
		const section = sectionOf(theme.color![mode]!);
		lineList.push('', ...formatPairLineList(mode, section.size ? section : new Map(), 0));
	}
	// the font files last: long lines of base64 after everything there is to read
	if (theme.font && Object.keys(theme.font).length) lineList.push('', ...formatPairLineList('FontFile', new Map(Object.entries(theme.font)), 0));
	if (theme.wallpaper && Object.keys(theme.wallpaper).length) lineList.push('', ...formatPairLineList('WallpaperFile', new Map(Object.entries(theme.wallpaper)), 0));
	// its own CSS, last: tab-indented lines, as written
	if (theme.css?.trim()) lineList.push('', 'CSS:', ...theme.css.replace(/\s+$/, '').split('\n').map((line) => (line ? `\t${line}` : '')));
	return `${lineList.join('\n')}\n`;
}

/** A theme file's text before its `CSS:` line, and the CSS after it (one tab taken off each line). */
export function splitThemeCss(text: string): { source: string; css: string | undefined } {
	const lineList = text.replace(/\r\n?/g, '\n').split('\n');
	const at = lineList.findIndex((line) => /^CSS:\s*$/.test(line));
	if (at < 0) return { source: text, css: undefined };
	const cssLineList: string[] = [];
	let end = at + 1;
	for (; end < lineList.length; end++) {
		const line = lineList[end]!;
		if (line.trim() === '') cssLineList.push('');
		else if (line.startsWith('\t')) cssLineList.push(line.slice(1));
		else break;
	}
	const css = cssLineList.join('\n').trim();
	return { source: [...lineList.slice(0, at), ...lineList.slice(end)].join('\n'), css: css || undefined };
}

// ---------------------------------------------------------------- the library

const deviceKey = 'OctaetherInk.Theme';
const orderKey = 'OctaetherInk.ThemeOrder';
const vaultFolder = '.oi/Theme';

/** Where the device's themes are kept: the app's Storage once the plugin starts, the browser's before. */
let storage: StorageAccess = browserStorage();

function readOrder(): string[] {
	const value = readStoredJson<unknown>(storage, orderKey, []);
	return Array.isArray(value) ? value.map(String) : [];
}

function readDevice(): Record<string, string> {
	const value = readStoredJson<unknown>(storage, deviceKey, {});
	return value && typeof value === 'object' ? (value as Record<string, string>) : {};
}

/** False when the device keeps nothing (a private window) or has no room (a theme with big fonts): it lasts until the page closes. */
function writeDevice(map: Record<string, string>): boolean {
	return storage.write(deviceKey, JSON.stringify(map));
}

/** A font file in base64 as bytes. */
function bytesOf(base64: string): ArrayBuffer {
	const binary = atob(base64);
	const byteList = new Uint8Array(binary.length);
	for (let at = 0; at < binary.length; at++) byteList[at] = binary.charCodeAt(at);
	return byteList.buffer;
}

/** The themes of this device and of the open vault, kept registered with the app as they change. */
class Library implements ThemeLibrary {
	private readonly deviceMap = new Map<string, ThemeDefinition>();
	private readonly vaultMap = new Map<string, ThemeDefinition>();
	private readonly disposeMap = new Map<string, () => void>();
	/** What was registered last, and in what order (so a change registers only what changed). */
	private readonly registeredMap = new Map<string, ThemeDefinition>();
	private registeredOrder = '';
	/** The fonts your themes bring, added to the page by family (any block can name them too). */
	private readonly fontMap = new Map<string, { data: string; face: FontFace }>();

	constructor(private readonly context: HostContext) {
		for (const [name, text] of Object.entries(readDevice())) {
			const { theme } = parseThemeDocument(text);
			if (theme && theme.name === name) this.deviceMap.set(name, { ...theme, origin: 'Device' });
		}
		this.sync();
	}

	private vault(): VaultFile | undefined {
		return this.context.extension<VaultFile>(vaultFileExtension);
	}

	/** Registers what there is now (vault over device over built in, yours in your order) and takes away what went. */
	private sync(): void {
		const want = new Map<string, ThemeDefinition>();
		for (const theme of builtInThemeList) want.set(theme.name, theme);
		const own = new Map<string, ThemeDefinition>([...this.deviceMap, ...this.vaultMap]);
		for (const name of this.ownList()) {
			want.delete(name);
			want.set(name, own.get(name)!);
		}
		for (const [name, dispose] of this.disposeMap) {
			if (want.has(name)) continue;
			dispose();
			this.disposeMap.delete(name);
		}
		// the same names in the same order: only the themes that changed are registered again
		const order = [...want.keys()].join('|');
		const all = order !== this.registeredOrder;
		this.registeredOrder = order;
		for (const [name, theme] of want) {
			if (!all && this.registeredMap.get(name) === theme) continue;
			try {
				this.disposeMap.set(name, this.context.registerTheme(theme));
				this.registeredMap.set(name, theme);
			} catch {
				// a name the app keeps for itself (Classic): not registered
			}
		}
		for (const name of [...this.registeredMap.keys()]) if (!want.has(name)) this.registeredMap.delete(name);
		this.syncFont(own.values());
	}

	/** Adds the fonts your themes bring to the page, and takes away those no theme brings now. */
	private syncFont(themeList: Iterable<ThemeDefinition>): void {
		if (typeof FontFace !== 'function' || typeof document === 'undefined' || !document.fonts) return;
		const want = new Map<string, string>();
		for (const theme of themeList) for (const [family, data] of Object.entries(theme.font ?? {})) want.set(family, data);
		for (const [family, entry] of this.fontMap) {
			if (want.get(family) === entry.data) continue;
			document.fonts.delete(entry.face);
			this.fontMap.delete(family);
		}
		for (const [family, data] of want) {
			if (this.fontMap.has(family)) continue;
			try {
				const face = new FontFace(family, bytesOf(data));
				document.fonts.add(face);
				this.fontMap.set(family, { data, face });
				void face.load().catch(() => undefined);
			} catch {
				// not a font the browser can read: the theme's fonts fall back
			}
		}
	}

	async reload(source?: { list(): readonly { path: string; kind: 'File' | 'Folder' }[]; read(path: string): Promise<string | undefined> } | null): Promise<void> {
		this.vaultMap.clear();
		const open = this.vault();
		const vault = source === null ? undefined : (source ?? (open?.name() ? { list: () => open.list(vaultFolder), read: (path: string) => open.read(path) } : undefined));
		if (vault) {
			for (const entry of vault.list()) {
				if (!entry.path.startsWith(`${vaultFolder}/`)) continue;
				if (entry.kind !== 'File' || !entry.path.endsWith('.oi')) continue;
				const text = await vault.read(entry.path);
				const { theme } = text ? parseThemeDocument(text) : { theme: undefined };
				if (theme) this.vaultMap.set(theme.name, { ...theme, origin: 'Vault' });
			}
		}
		this.sync();
	}

	format(theme: ThemeDefinition): string {
		return formatThemeDocument(theme);
	}

	parse(text: string): ThemeParseResult {
		return parseThemeDocument(text);
	}

	/** Your themes, in your order (new ones last). */
	ownList(): string[] {
		const own = new Set([...this.deviceMap.keys(), ...this.vaultMap.keys()]);
		const order = readOrder().filter((name) => own.has(name));
		return [...order, ...[...own].filter((name) => !order.includes(name))];
	}

	order(nameList: readonly string[]): void {
		// not kept (a private window): until the page closes
		storage.write(orderKey, JSON.stringify(nameList));
		this.sync();
	}

	/** Shows a theme of yours as it is being changed, without writing it anywhere yet. */
	preview(theme: ThemeDefinition): void {
		const map = this.vaultMap.has(theme.name) ? this.vaultMap : this.deviceMap;
		map.set(theme.name, { ...theme, origin: map === this.vaultMap ? 'Vault' : 'Device' });
		this.sync();
	}

	async save(theme: ThemeDefinition, where: 'Device' | 'Vault'): Promise<void> {
		const text = formatThemeDocument(theme);
		if (where === 'Vault') {
			const vault = lastingVault(this.vault());
			if (!vault) throw new Error(t('Open a vault to keep a theme in it.'));
			await vault.write(`${vaultFolder}/${theme.name}.oi`, text);
			this.vaultMap.set(theme.name, { ...theme, origin: 'Vault' });
			// kept in the vault now: not on the device as well
			if (this.deviceMap.delete(theme.name)) {
				const map = readDevice();
				delete map[theme.name];
				writeDevice(map);
			}
		} else {
			const map = readDevice();
			map[theme.name] = text;
			// a theme with fonts in it can be more than the browser keeps for a site
			if (!writeDevice(map) && text.length > 200_000) throw new Error(t('This theme is too big to keep on this device with its fonts and wallpaper. Keep it in this vault instead, or use a smaller file.'));
			this.deviceMap.set(theme.name, { ...theme, origin: 'Device' });
		}
		this.sync();
	}

	async remove(name: string): Promise<void> {
		const map = readDevice();
		delete map[name];
		writeDevice(map);
		this.deviceMap.delete(name);
		if (this.vaultMap.has(name)) {
			await this.vault()?.remove?.(`${vaultFolder}/${name}.oi`);
			this.vaultMap.delete(name);
		}
		this.sync();
	}

	isOwn(name: string): boolean {
		return this.deviceMap.has(name) || this.vaultMap.has(name);
	}

	/** Where a theme of yours is kept (the vault's copy wins). */
	whereOf(name: string): 'Device' | 'Vault' | undefined {
		return this.vaultMap.has(name) ? 'Vault' : this.deviceMap.has(name) ? 'Device' : undefined;
	}

	ownTheme(name: string): ThemeDefinition | undefined {
		return this.vaultMap.get(name) ?? this.deviceMap.get(name);
	}

	async edit(container: HTMLElement, name: string, onChange: () => void, option: ThemeEditOption = {}): Promise<void> {
		const { mountThemeEditor } = await import('./editor');
		mountThemeEditor(container, { library: this, context: this.context, name, onChange, ...option });
	}
}

export type { Library };

export const themePlugin: PluginDefinition = {
	kind: 'Plugin',
	name: 'Theme',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.3.0',
	title: 'Theme',
	settingHome: 'Appearance',
	explain: 'More looks for the app: Folio (Swiss), Desk (paper on a desk), Dock (one calm column), Notebook (colored notebooks, as in OneNote), Glass (frosted glass over a wallpaper), Paper, and HighContrast, each in light and dark. Make your own in Setting → Appearance, keep it on this device or in the vault, and share it as a file.',
	use: ['VaultFile'],
	activate(context) {
		storage = storageOf(context);
		const library = new Library(context);
		const stop = context.registerExtension<ThemeLibrary>(themeLibraryExtension, library);
		void library.reload();
		return stop;
	},
};
