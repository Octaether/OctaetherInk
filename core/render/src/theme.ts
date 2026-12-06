// Theme protocol, host side: token sets, CSS variables, safe value validation, and the registry
// that resolves a theme (its base, its colors for the mode in use, your own colors over it).

import { type ModuleToken, type ThemeContext, type ThemeDefinition, type ThemeMode, type ThemeOption, paintOn, themeLayoutChoice } from '@octaether/core-sdk';

const fontBody = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', 'Helvetica Neue', Arial, sans-serif";
const fontMath = "'Latin Modern Math', 'STIX Two Math', 'Cambria Math', 'Libertinus Math', 'Noto Sans Math', math";
const fontCode = "ui-monospace, 'Cascadia Code', 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

/** Colors of the Classic theme by day: warm greys, so the page sits with the gold instead of against it. */
const classicLight: Readonly<Record<string, string>> = {
	'Color.Sidebar': '#f7f6f3',
	'Color.Card': '#f7f6f3',
	'Color.Text': '#1f1d1a',
	'Color.TextMuted': '#66615a',
	'Color.Background': '#ffffff',
	'Color.Surface1': '#f7f6f3',
	'Color.Surface2': '#efede8',
	'Color.Surface3': '#e4e1da',
	'Color.Border': '#dbd6cc',
	// the ribbon, sidebar, and tab strip; and the page itself
	'Color.Chrome': '#f7f6f3',
	'Color.Page': '#ffffff',
	// Octaether gold: the brand color, dark enough for links on white
	'Color.Accent': '#8a6a1c',
	'Color.AccentSoft': '#f8f3e7',
	'Color.Danger': '#c4302b',
	'Color.Success': '#3f7d2c',
	'Color.Warning': '#b35a00',
	'Color.Highlight': '#fff1a8',
	'Color.Selection': '#f0e2bb',
};

/** Colors of the Classic theme by night: warm greys around Octaether gold, as on octaether.com. */
const classicDark: Readonly<Record<string, string>> = {
	'Color.Sidebar': '#1d1d1c',
	'Color.Card': '#1d1d1c',
	'Color.Text': '#e8e6e1',
	'Color.TextMuted': '#a19d94',
	'Color.Background': '#161616',
	'Color.Surface1': '#1d1d1c',
	'Color.Surface2': '#262625',
	'Color.Surface3': '#31302e',
	'Color.Border': '#3d3b37',
	'Color.Chrome': '#1d1d1c',
	'Color.Page': '#161616',
	'Color.Accent': '#d4a84b',
	'Color.AccentSoft': '#33291a',
	'Color.Danger': '#f47067',
	'Color.Success': '#57ab5a',
	'Color.Warning': '#e0823d',
	'Color.Highlight': '#5c4a00',
	'Color.Selection': '#4a3d22',
};

/** Tokens every theme starts from (fonts, shape, how headings look). */
const classicShared: Readonly<Record<string, string>> = {
	'Font.Body': fontBody,
	'Font.UI': fontBody,
	'Font.Heading': fontBody,
	'Font.Math': fontMath,
	'Font.Code': fontCode,
	// Chinese characters: a face to go with each Latin font
	'Font.Chinese.Body': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
	'Font.Chinese.Heading': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
	'Font.Chinese.UI': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
	'Font.Chinese.Code': "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC'",
	'Size.Body': '16px',
	'Radius.Inline': '4px',
	'Radius.Control': '6px',
	'Radius.Highlight': '6px',
	'Radius.Block': '8px',
	'Radius.Card': '10px',
	'Radius.Menu': '8px',
	'Radius.Window': '12px',
	'Radius.Tag': '999px',
	'Heading.Weight': '650',
	'Heading.Case': 'none',
	'Heading.Spacing': '-0.012em',
	'Heading.Rule': '0px',
	'Shadow.Page': 'none',
	// a wallpaper behind the window (Classic: none) and its blur; how opaque each glass part over it is, and
	// how much it frosts what is behind it
	'Wallpaper.Gradient': 'none',
	'Glass.Blur': '0px',
	'Glass.Frame': '100%',
	'Glass.Sidebar': '100%',
	'Glass.Page': '100%',
	'Glass.Card': '100%',
	'Glass.Block': '100%',
	'Glass.FrameBlur': '0px',
	'Glass.SidebarBlur': '0px',
	'Glass.PageBlur': '0px',
	'Glass.CardBlur': '0px',
	'Glass.BlockBlur': '0px',
	'Glass.TextShadow': '0px',
	'Glass.Style': 'Frosted',
	// what the pointer is over in the Edit view: the character lit, a bar where the caret will go, or nothing; in what color
	'Hover.Style': 'Character',
	'Color.Hover': 'var(--oi-color-accent)',
	// liquid glass: how deep its edge looks (how far in it bends, how bright its rim) and how far it floats
	'Glass.Depth': '50%',
	'Glass.Lift': '40%',
	'Color.TextShadow': 'var(--oi-color-page)',
	// the theme's gradient: what a plot's fields and surfaces are colored along, and for a theme's own CSS
	'Color.Gradient': 'linear-gradient(to right, var(--oi-color-success), var(--oi-color-accent))',
};

/** How the app is laid out when a theme says nothing: as in Obsidian. */
export const classicLayout: Readonly<Record<string, string>> = { Ribbon: 'Left', Sidebar: 'Left', Tab: 'Line', Tree: 'Plain', Page: 'Flat', Start: 'Plain', Bar: 'Bottom', DockSide: 'Bottom', NewPaper: 'Blank' };

/** Every layout setting a theme can give, and its values (the first is Classic's). */
export const layoutChoice = themeLayoutChoice;

/** The built-in theme, always there (with or without the Theme plugin): Light and Dark colors. */
export const classicTheme: ThemeDefinition = {
	name: 'Classic',
	mode: 'Light',
	token: classicShared,
	color: { Light: classicLight, Dark: classicDark },
	layout: classicLayout,
	explain: 'A ribbon, a file sidebar, and tabs, as in Obsidian',
	origin: 'BuiltIn',
};

/** Names that mean Classic in a mode (theme settings of earlier versions). */
const aliasMode: Readonly<Record<string, ThemeMode | undefined>> = Object.assign(Object.create(null) as Record<string, ThemeMode | undefined>, { Light: 'Light', Dark: 'Dark' });

/** `Color.TextMuted` → `--oi-color-text-muted`. */
export function tokenVariable(token: string): string {
	return `--oi-${token
		.split('.')
		.map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase())
		.join('-')}`;
}

const tokenPattern = /^[A-Z][A-Za-z0-9]*(?:\.[A-Z][A-Za-z0-9]*)*$/;
const hexPattern = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const colorFunctionPattern = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([0-9a-z.,%\s/+-]*\)$/;
const namedColorPattern = /^[a-z]{3,20}$/;
const lengthPattern = /^-?(?:\d+|\d*\.\d+)(?:px|mm|cm|pt|pc|in|%|em|rem|ex|ch|vh|vw|fr)$/;
const fontPattern = /^[\p{L}\p{N}\s,'"._-]+$/u;

/** Another token's variable (`var(--oi-color-accent)`): a module token that follows a theme color. */
const variablePattern = /^var\(--oi-[a-z0-9-]+\)$/;
/** Two colors mixed (`color-mix(in srgb, var(--oi-color-accent) 55%, var(--oi-color-danger))`): nothing that loads. */
const colorMixPattern = /^color-mix\(in [a-z]+,[a-z0-9#%.,()\s-]+\)$/i;

export function isColorText(text: string): boolean {
	return hexPattern.test(text) || colorFunctionPattern.test(text) || namedColorPattern.test(text) || variablePattern.test(text) || (colorMixPattern.test(text) && !/url\(/i.test(text));
}

export function isLengthText(text: string): boolean {
	return lengthPattern.test(text) || text === '0';
}

/**
 * Tokens that are a choice among words: each on the page's root as `data-oi-link-underline="Dotted"`, for
 * the app's CSS (and a theme's) to draw it. The first is what a theme that says nothing gets.
 */
export const choiceTokenMap: Readonly<Record<string, readonly string[]>> = {
	'Link.Underline': ['Solid', 'Dotted', 'Hover', 'None'],
	'List.Checkbox': ['Square', 'Round', 'Check'],
	'List.Bullet': ['Dot', 'Dash', 'Square', 'Arrow'],
	'List.Number': ['Decimal', 'Alpha', 'Roman'],
	'Quote.Style': ['Bar', 'Fill', 'Card'],
	'Callout.Style': ['Fill', 'Bar', 'Card'],
	'Tag.Style': ['Fill', 'Outline', 'Text'],
	'Divider.Style': ['Line', 'Dotted', 'Ornament', 'Space'],
	'Space.Density': ['Normal', 'Compact', 'Roomy'],
	'Scrollbar.Style': ['Normal', 'Thin', 'Hidden'],
	Motion: ['Normal', 'Less', 'None'],
	'Title.Align': ['Start', 'Center'],
	// where big operators' scripts go (the Math module reads them; your Math settings come over them)
	'Math.LimitBlock': ['Above', 'Side'],
	'Math.LimitInline': ['Side', 'Above'],
	'Math.IntegralBlock': ['Side', 'Above'],
	'Math.IntegralInline': ['Side', 'Above'],
	// the shape of a plot's points, and of the dot that stands for a line of points in its list
	'Plot.PointShape': ['Round', 'Square'],
	// how a date shows (a table's; Setting → Table → Dates and a column's Format come over it)
	'Date.Format': ['Short', 'Long', 'DayMonth', 'ISO', 'US', 'DayFirst', 'Chinese'],
};

/** Rejects anything that could load resources or break out of a declaration (untrusted theme files). */
export function sanitizeTokenValue(token: string, value: string): string | undefined {
	const text = value.trim();
	if (text === '' || /url\(|expression|[;{}<>\\]/i.test(text)) return undefined;
	const choiceList = choiceTokenMap[token];
	if (choiceList) return choiceList.includes(text) ? text : undefined;
	// a heading level's weight (Heading.H2.Weight), the line height, an icon's line: plain numbers in a range
	if (/\.Weight$/.test(token) && token !== 'Heading.Weight') return /^[1-9]00$/.test(text) ? text : undefined;
	if (token === 'Text.LineHeight') return /^(?:1(?:\.\d{1,2})?|2(?:\.\d{1,2})?|3)$/.test(text) ? text : undefined;
	if (token === 'Icon.Stroke') return /^(?:0\.[5-9]\d?|[12](?:\.\d{1,2})?|3)$/.test(text) ? text : undefined;
	// the colors the pens and the highlighter offer, in order: hex codes, and the theme's own (Text)
	if (token === 'Ink.Pen' || token === 'Ink.Highlighter') return /^(?:#[0-9a-f]{6}|[A-Z][A-Za-z]{1,30})(?:\s*,\s*(?:#[0-9a-f]{6}|[A-Z][A-Za-z]{1,30})){0,59}$/.test(text) ? text : undefined;
	// a Code rule's names, as blocks write them after Code: (`Python, python, py`, `C++, cpp`)
	if (/^Code\.[A-Z][A-Za-z0-9]*\.Language$/.test(token)) return /^[A-Za-z0-9+#._-]{1,40}(?:[\s,]+[A-Za-z0-9+#._-]{1,40})*$/.test(text) && text.length <= 400 ? text : undefined;
	// a gradient a theme keeps (Color.Gradient, Plot.Gradient): a linear gradient of colors and places, or another's variable
	if (token !== 'Wallpaper.Gradient' && /\.Gradient$/.test(token)) return /^var\(--oi-[a-z0-9-]+\)$/.test(text) || (/^[a-z0-9#%.,()\s/-]+$/i.test(text) && /^(?:repeating-)?linear-gradient\(/i.test(text)) ? text : undefined;
	if (token.startsWith('Color.') || /(?:Color|Background)$/.test(token)) return isColorText(text) ? text : undefined;
	if (token.startsWith('Font.')) return fontPattern.test(text) ? text : undefined;
	if (token.startsWith('Size.') || token.startsWith('Radius.')) return isLengthText(text) ? text : undefined;
	// a block's own corner (Plot.DotRadius): a length, or one of the theme's kinds it follows
	if (/^[A-Z][A-Za-z0-9]*\.[A-Z][A-Za-z0-9]*Radius$/.test(token)) return isLengthText(text) || /^var\(--oi-radius-[a-z]+\)$/.test(text) ? text : undefined;
	// how opaque each glass part is (0% to 100%), and how blurred the wallpaper and each part
	if (token === 'Glass.Frame' || token === 'Glass.Sidebar' || token === 'Glass.Page' || token === 'Glass.Card' || token === 'Glass.Block' || token === 'Glass.Depth' || token === 'Glass.Lift') return /^(?:100|[1-9]?\d)%$/.test(text) ? text : undefined;
	if (token === 'Glass.Blur' || token === 'Glass.TextShadow' || /^Glass\.[A-Z][a-z]+Blur$/.test(token)) return isLengthText(text) ? text : undefined;
	if (token === 'Glass.Style') return text === 'Frosted' || text === 'Liquid' ? text : undefined;
	if (token === 'Hover.Style') return text === 'Character' || text === 'Caret' || text === 'None' ? text : undefined;
	// a wallpaper drawn in CSS: gradients of colors and positions, nothing that loads
	if (token === 'Wallpaper.Gradient') return text === 'none' || (/^[a-z0-9#%.,()\s/-]+$/i.test(text) && /^(?:(?:repeating-)?(?:linear|radial|conic)-gradient\(|#)/i.test(text)) ? text : undefined;
	// a shadow: lengths and colors only (`0 1px 3px rgba(0, 0, 0, 0.1), 0 8px 24px #0001`), or none
	if (token.startsWith('Shadow.')) return text === 'none' || /^[0-9a-z.,%#\s()/-]+$/i.test(text) ? text : undefined;
	return isColorText(text) || isLengthText(text) || fontPattern.test(text) ? text : undefined;
}

/**
 * Color property value → CSS color. `Accent` and `Color.Accent` are theme tokens (only known
 * ones), raw colors are validated; anything else returns undefined.
 */
export function resolveColor(value: string, isKnownToken: (token: string) => boolean): string | undefined {
	const text = value.trim();
	if (tokenPattern.test(text)) {
		const token = text.includes('.') ? text : `Color.${text}`;
		if (isKnownToken(token)) return `var(${tokenVariable(token)})`;
		// Red, Blue, …: a plain color no theme has a token for (it follows dark mode)
		return paintOn(text);
	}
	return isColorText(text) ? text : undefined;
}

/** Writes a theme (plus module tokens) as CSS variables on an element. */
export function applyThemeVariable(element: HTMLElement, theme: ThemeDefinition, moduleTokenList: readonly ModuleToken[]): void {
	const scriptFont = (script: string, role: string): string | undefined => {
		const value = theme.token[`Font.${script}.${role}`];
		return value ? sanitizeTokenValue(`Font.${script}.${role}`, value) : undefined;
	};
	const roleSet = new Set<string>(fontRoleList.map((role) => `Font.${role}`));
	for (const [token, value] of Object.entries(theme.token)) {
		const safe = sanitizeTokenValue(token, value);
		if (safe === undefined) continue;
		// a kind of text: its Latin fonts, then each script's
		if (roleSet.has(token)) {
			const role = token.slice(5);
			element.style.setProperty(tokenVariable(token), composeFont(safe, Object.fromEntries(fontScriptList.map((script) => [script.name, scriptFont(script.name, role)]))));
			// its Latin fonts alone: what a block or a language that gives only a Chinese font of its own puts first
			element.style.setProperty(`${tokenVariable(token)}-latin`, safe);
		} else element.style.setProperty(tokenVariable(token), safe);
	}
	// each script's font for each kind of text (the theme's, else by kind): what a block with a font of
	// its own (`Font: Georgia`) falls to for those characters
	for (const role of fontRoleList) {
		const kind = fontKindOf(theme.token[`Font.${role}`] ?? '');
		for (const script of fontScriptList) element.style.setProperty(tokenVariable(`Font.${script.name}.${role}`), scriptFont(script.name, role) ?? script.auto(kind));
	}
	for (const moduleToken of moduleTokenList) {
		for (const [token, pair] of Object.entries(moduleToken)) {
			const value = sanitizeTokenValue(token, theme.token[token] ?? pair[theme.mode]);
			if (value !== undefined) element.style.setProperty(tokenVariable(token), value);
		}
	}
	element.dataset.oiTheme = theme.name;
	element.dataset.oiMode = theme.mode;
	element.style.colorScheme = theme.mode === 'Dark' ? 'dark' : 'light';
}

/** Chinese fonts of each kind, on Apple, Windows, and Linux (a font a device lacks is passed over). */
const chineseSans = "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Noto Sans SC', 'Source Han Sans SC'";
const chineseSerif = "'Songti SC', 'STSong', 'Noto Serif CJK SC', 'Noto Serif SC', 'Source Han Serif SC'";
const chinesePattern = /PingFang|YaHei|Hiragino Sans GB|CJK|Source Han|Noto (?:Sans|Serif) [ST]C|Songti|STSong|SimSun|SimHei|KaiTi|FangSong|DengXian|LXGW|BiauKai|Yuanti/i;

/** The kinds of text a theme gives fonts: each a Latin font (`Font.Body`) and one for each script (`Font.Chinese.Body`). */
export const fontRoleList = ['Body', 'Heading', 'UI', 'Code'] as const;

/**
 * The scripts that have fonts of their own, as Word has a Latin and an East Asian font: each kind of
 * text's font for a script comes after its Latin font, so a character the Latin font has no shape for
 * (Chinese in English text) takes the script's, and Latin letters in Chinese text keep the Latin font.
 * `auto`: what a theme that names none gets, by the Latin font's kind. A new script (Japanese) is one
 * more entry here and a column in the theme editor.
 */
export const fontScriptList: readonly { name: string; pattern: RegExp; auto(kind: 'serif' | 'sans'): string }[] = [
	{ name: 'Chinese', pattern: chinesePattern, auto: (kind) => (kind === 'serif' ? `${chineseSerif}, ${chineseSans}` : chineseSans) },
];

const genericPattern = /,\s*(serif|sans-serif|monospace|system-ui|ui-sans-serif|ui-serif|ui-monospace)\s*$/i;

/** Whether a font stack is serif (its last word): its scripts' Auto fonts are serif too. */
function fontKindOf(stack: string): 'serif' | 'sans' {
	const kind = genericPattern.exec(stack)?.[1]?.toLowerCase();
	return kind === 'serif' || kind === 'ui-serif' ? 'serif' : 'sans';
}

/**
 * A kind of text's whole font stack: its Latin fonts, then each script's (`own[script]`, else by kind),
 * then its last word (`serif`). A script the stack names a font of already is left as it is.
 */
export function composeFont(stack: string, own: Readonly<Record<string, string | undefined>> = {}): string {
	const kind = fontKindOf(stack);
	const addList = fontScriptList.filter((script) => !script.pattern.test(stack)).map((script) => own[script.name] || script.auto(kind));
	if (!addList.length) return stack;
	const match = genericPattern.exec(stack);
	return match ? `${stack.slice(0, match.index)}, ${addList.join(', ')}, ${match[1]}` : `${stack}, ${addList.join(', ')}`;
}

/** A font stack with Chinese fonts before its last word: `own`, else of its kind (see `composeFont`). */
export function withChineseFont(stack: string, own?: string): string {
	return composeFont(stack, { Chinese: own });
}

/** Takes a theme's CSS variables off an element (it follows the theme around it again). */
export function clearThemeVariable(element: HTMLElement): void {
	for (const name of [...element.style].filter((item) => item.startsWith('--oi-'))) element.style.removeProperty(name);
	delete element.dataset.oiTheme;
	delete element.dataset.oiMode;
	element.style.colorScheme = '';
}

/** A picture in base64 as a `data:` URL, its type read from its first bytes (WebP, PNG, GIF, else JPEG). */
export function pictureUrl(base64: string): string | undefined {
	if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return undefined;
	const type = base64.startsWith('UklGR') ? 'webp' : base64.startsWith('iVBOR') ? 'png' : base64.startsWith('R0lGOD') ? 'gif' : 'jpeg';
	return `data:image/${type};base64,${base64}`;
}

export function themeContext(theme: ThemeDefinition): ThemeContext {
	return { name: theme.name, mode: theme.mode, token: theme.token };
}

/** The modes a theme has colors for (a theme without `color` has only its own mode). */
export function themeModeList(theme: ThemeDefinition): ThemeMode[] {
	const list = theme.color ? (['Light', 'Dark'] as const).filter((mode) => theme.color![mode]) : [];
	return list.length ? list : [theme.mode];
}

/** A theme with its base's parts taken in (see `flatten`). */
interface Flat {
	token: Record<string, string>;
	layout: Record<string, string>;
	status?: readonly string[];
	ribbon?: readonly string[];
	header?: readonly string[];
	editor?: readonly string[];
	option?: Readonly<Record<string, ThemeOption>>;
	wallpaper?: string;
	css?: string;
}

export class ThemeRegistry {
	private readonly themeMap = new Map<string, ThemeDefinition>([[classicTheme.name, classicTheme]]);
	private currentName = classicTheme.name;
	/** Light or Dark: what the Mode setting (or the device, for System) asks for now. */
	private mode: ThemeMode = 'Light';
	private readonly listenerSet = new Set<(theme: ThemeDefinition) => void>();
	/** Tokens you choose yourself (an accent color), laid over whichever theme is active. */
	private overrideOf: ((theme: ThemeDefinition) => Readonly<Record<string, string>>) | undefined;

	/** Lays your own tokens over every theme (undefined removes them); they may depend on the theme (light or dark). */
	setOverride(overrideOf: ((theme: ThemeDefinition) => Readonly<Record<string, string>>) | undefined): void {
		this.overrideOf = overrideOf;
		this.emit();
	}

	/** Registers a theme (again, to change it); what it leaves out comes from its base, else Classic. */
	register(theme: ThemeDefinition): () => void {
		if (theme.name === classicTheme.name || theme.name in aliasMode || theme.name === 'System') {
			throw new Error(`"${theme.name}" is a built-in theme`);
		}
		// registered again: it moves to the end, so whoever registers decides the order of the list
		this.themeMap.delete(theme.name);
		this.themeMap.set(theme.name, theme);
		this.emit();
		return () => {
			if (this.themeMap.get(theme.name) !== theme) return;
			this.themeMap.delete(theme.name);
			if (this.currentName === theme.name) this.currentName = classicTheme.name;
			this.emit();
		};
	}

	/** Every theme, as registered (Classic first). */
	list(): ThemeDefinition[] {
		return [...this.themeMap.values()];
	}

	/** A theme as registered; `Light` and `Dark` are Classic. */
	get(name: string): ThemeDefinition | undefined {
		return this.themeMap.get(name in aliasMode ? classicTheme.name : name);
	}

	/** The mode themes with both are drawn in now. */
	currentMode(): ThemeMode {
		return this.mode;
	}

	/**
	 * A theme ready to draw: its base's tokens, then its own, then its colors for `mode` (its own mode
	 * when it has only one), with flat tokens and the whole layout. Undefined for an unknown name.
	 */
	resolve(name: string, mode: ThemeMode = this.mode): ThemeDefinition | undefined {
		const theme = this.get(name);
		if (!theme) return undefined;
		const wanted = aliasMode[name] ?? mode;
		const flat = this.flatten(theme, wanted, 0);
		const { wallpaper: _, status: __, ribbon: ___, header: ____, editor: _____, option: ______, ...rest } = theme;
		return {
			...rest,
			mode: flat.mode,
			token: flat.token,
			layout: flat.layout,
			color: undefined,
			...(flat.wallpaper ? { wallpaper: { [flat.mode]: flat.wallpaper } } : {}),
			...(flat.status ? { status: flat.status } : {}),
			...(flat.ribbon ? { ribbon: flat.ribbon } : {}),
			...(flat.header ? { header: flat.header } : {}),
			...(flat.editor ? { editor: flat.editor } : {}),
			...(flat.option ? { option: flat.option } : {}),
			...(flat.css ? { css: flat.css } : {}),
		};
	}

	private flatten(theme: ThemeDefinition, mode: ThemeMode, depth: number): Flat & { mode: ThemeMode } {
		const modeList = themeModeList(theme);
		const use = modeList.includes(mode) ? mode : modeList[0]!;
		const base = theme === classicTheme ? undefined : depth < 8 && theme.base && theme.base !== theme.name ? (this.get(theme.base) ?? classicTheme) : classicTheme;
		const below: Flat = base ? this.flatten(base, use, depth + 1) : { token: {}, layout: {} };
		// the status bar's items: its own list, else its base's
		const status = theme.status ?? below.status;
		// a picture of its own for this mode, else its other mode's, else its base's
		const wallpaper = theme.wallpaper?.[use] ?? theme.wallpaper?.[use === 'Light' ? 'Dark' : 'Light'] ?? below.wallpaper;
		return {
			mode: use,
			token: { ...below.token, ...theme.token, ...(theme.color?.[use] ?? {}) },
			layout: { ...below.layout, ...(theme.layout ?? {}) },
			...(status ? { status } : {}),
			...(wallpaper ? { wallpaper } : {}),
			// the ribbon's and the view header's buttons, and the editor's parts: its own lists, else its base's
			...((theme.ribbon ?? below.ribbon) ? { ribbon: theme.ribbon ?? below.ribbon } : {}),
			...((theme.header ?? below.header) ? { header: theme.header ?? below.header } : {}),
			...((theme.editor ?? below.editor) ? { editor: theme.editor ?? below.editor } : {}),
			// its options: its base's, with its own over them (a value set on a copy is the copy's)
			...(below.option || theme.option ? { option: { ...(below.option ?? {}), ...(theme.option ?? {}) } } : {}),
			// its base's CSS, then its own (its own wins where both say something)
			...(below.css || theme.css ? { css: [below.css, theme.css].filter(Boolean).join('\n') } : {}),
		};
	}

	/** The theme in use, resolved, with your own colors laid over it. */
	current(): ThemeDefinition {
		const theme = this.resolve(this.currentName) ?? this.resolve(classicTheme.name)!;
		const token = this.overrideOf?.(theme);
		return token && Object.keys(token).length > 0 ? { ...theme, token: { ...theme.token, ...token } } : theme;
	}

	/** Another theme resolved for this moment's mode, with your own colors over it (a note's own theme). */
	resolveWithOverride(name: string): ThemeDefinition | undefined {
		const theme = this.resolve(name);
		if (!theme) return undefined;
		const token = this.overrideOf?.(theme);
		return token && Object.keys(token).length > 0 ? { ...theme, token: { ...theme.token, ...token } } : theme;
	}

	/** Uses a theme (`Light` and `Dark`: Classic in that mode); `mode` also sets the mode. */
	apply(name: string, mode?: ThemeMode): boolean {
		if (!this.get(name)) return false;
		const changed = this.currentName !== (name in aliasMode ? classicTheme.name : name) || (mode ?? aliasMode[name] ?? this.mode) !== this.mode;
		this.currentName = name in aliasMode ? classicTheme.name : name;
		this.mode = mode ?? aliasMode[name] ?? this.mode;
		if (changed) this.emit();
		return true;
	}

	subscribe(listener: (theme: ThemeDefinition) => void): () => void {
		this.listenerSet.add(listener);
		return () => this.listenerSet.delete(listener);
	}

	private emit(): void {
		const theme = this.current();
		for (const listener of this.listenerSet) listener(theme);
	}
}
