import { describe, expect, it } from 'vitest';
import { ThemeRegistry, composeFont, sanitizeTokenValue, withChineseFont } from '@octaether/core-render';
import { builtInThemeList, deskTheme, folioTheme, formatThemeDocument, highContrastTheme, parseThemeDocument } from '../src';

/** WCAG contrast between two #rrggbb colors. */
function contrast(a: string, b: string): number {
	const lum = (hex: string): number => {
		const [r, g, bl] = [1, 3, 5].map((at) => {
			const c = parseInt(hex.slice(at, at + 2), 16) / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
	};
	const [high, low] = [lum(a), lum(b)].sort((x, y) => y - x);
	return (high! + 0.05) / (low! + 0.05);
}

describe('HighContrast', () => {
	it('is black and white, every color at least 7:1 on the page, in both modes', () => {
		for (const mode of ['Light', 'Dark'] as const) {
			const color = highContrastTheme.color![mode]!;
			const page = color['Color.Background']!;
			expect(page, mode).toBe(mode === 'Light' ? '#ffffff' : '#000000');
			expect(contrast(color['Color.Text']!, page), mode).toBe(21);
			for (const name of ['Color.TextMuted', 'Color.Accent', 'Color.Danger', 'Color.Success', 'Color.Warning', 'Code.Keyword', 'Code.String', 'Code.Comment', 'Code.Number', 'Code.Type']) {
				expect(contrast(color[name]!, page), `${name} in ${mode}`).toBeGreaterThanOrEqual(7);
			}
			// text stays readable on a selection, a highlight, and a hovered row
			for (const name of ['Color.Selection', 'Color.Highlight', 'Color.Surface2', 'Color.AccentSoft']) {
				expect(contrast(color['Color.Text']!, color[name]!), `text on ${name} in ${mode}`).toBeGreaterThanOrEqual(7);
			}
		}
	});
});

describe('parseThemeDocument', () => {
	it('reads a one-mode theme file (as earlier versions wrote them) into tokens', () => {
		const source = [
			'Kind: Theme',
			'Name: Midnight',
			'Mode: Dark',
			'Format: Oi 1',
			'',
			'Color:',
			'\tAccent: oklch(0.72 0.14 250)',
			'\tBackground: #0f1115',
			'Font:',
			'\tBody: Inter',
			'Module:',
			'\tTable.HeaderBackground: #1b2130',
		].join('\n');
		const { theme, problemList } = parseThemeDocument(source);
		expect(problemList).toEqual([]);
		expect(theme).toEqual({
			name: 'Midnight',
			mode: 'Dark',
			token: {
				'Color.Background': '#0f1115',
				'Color.Accent': 'oklch(0.72 0.14 250)',
				'Font.Body': 'Inter',
				'Table.HeaderBackground': '#1b2130',
			},
		});
	});

	it('reads a layout, a base, and colors for light and dark', () => {
		const source = ['Kind: Theme', 'Name: MyFolio', 'Format: Oi 1', 'Base: Folio', '', 'Layout:', '\tRibbon: Dock', '\tPage: Sheet', 'Radius:', '\tCard: 4px', 'Light:', '\tColor:', '\t\tAccent: #8a4b16', 'Dark:', '\tColor:', '\t\tAccent: #e0b456'].join('\n');
		const { theme, problemList } = parseThemeDocument(source);
		expect(problemList).toEqual([]);
		expect(theme).toEqual({
			name: 'MyFolio',
			mode: 'Light',
			base: 'Folio',
			layout: { Ribbon: 'Dock', Page: 'Sheet' },
			token: { 'Radius.Card': '4px' },
			color: { Light: { 'Color.Accent': '#8a4b16' }, Dark: { 'Color.Accent': '#e0b456' } },
		});
	});

	it('explains what is wrong with a bad theme file', () => {
		const { theme, problemList } = parseThemeDocument('Kind: Theme\nName: midnight\nMode: Dusk\nLayout:\n\tRibbon: Middle\n');
		expect(theme).toBeUndefined();
		expect(problemList).toEqual(['Name must be PascalCase, e.g. Midnight', 'Mode must be Light or Dark', 'Layout Ribbon is one of Left, Right, Top, Bottom, Dock, Hidden']);
	});
});

describe('formatThemeDocument', () => {
	it('writes every built-in theme so it reads back the same', () => {
		for (const theme of builtInThemeList) {
			const { origin, ...rest } = theme;
			expect(origin).toBe('BuiltIn');
			const { theme: back, problemList } = parseThemeDocument(formatThemeDocument(theme));
			expect(problemList).toEqual([]);
			expect(back).toEqual(rest);
		}
	});
});

describe('themes with light and dark', () => {
	it('resolves a theme for the mode in use, over Classic, with its layout', () => {
		const registry = new ThemeRegistry();
		registry.register(folioTheme);
		registry.register(highContrastTheme);
		registry.apply('Folio', 'Dark');
		const dark = registry.current();
		expect(dark.mode).toBe('Dark');
		expect(dark.token['Color.Background']).toBe('#0e0e0e');
		// from Classic, which Folio leaves alone
		expect(dark.token['Color.Danger']).toBe('#f47067');
		expect(dark.layout).toEqual({ Ribbon: 'Top', Sidebar: 'Left', Tab: 'Underline', Tree: 'Index', Page: 'Flat', Start: 'Index', Bar: 'Bottom', DockSide: 'Bottom', NewPaper: 'Blank' });
		registry.apply('Folio', 'Light');
		expect(registry.current().token['Color.Background']).toBe('#fafaf8');
		// every built-in theme has both modes now
		registry.apply('HighContrast', 'Light');
		expect(registry.current().token['Color.Background']).toBe('#ffffff');
		expect(registry.current().layout?.Ribbon).toBe('Left');
		// a theme with one set of colors keeps its own mode
		registry.register({ name: 'Night', mode: 'Dark', token: { 'Color.Background': '#000001' } });
		registry.apply('Night', 'Light');
		expect(registry.current().mode).toBe('Dark');
		expect(registry.current().token['Color.Text']).toBe('#e8e6e1');
	});

	it('reads Light and Dark (the names of earlier versions) as Classic in that mode', () => {
		const registry = new ThemeRegistry();
		expect(registry.apply('Dark')).toBe(true);
		expect(registry.current().name).toBe('Classic');
		expect(registry.current().mode).toBe('Dark');
		expect(registry.current().token['Color.Background']).toBe('#161616');
	});

	it('builds a theme on its base', () => {
		const registry = new ThemeRegistry();
		registry.register(deskTheme);
		registry.register({ name: 'MyDesk', mode: 'Light', base: 'Desk', token: { 'Radius.Window': '4px' }, color: { Light: { 'Color.Accent': '#123456' }, Dark: {} } });
		const light = registry.resolve('MyDesk', 'Light')!;
		expect(light.token['Color.Accent']).toBe('#123456');
		expect(light.token['Color.Chrome']).toBe('#ebe5da');
		expect(light.token['Radius.Window']).toBe('4px');
		expect(light.layout?.Page).toBe('Sheet');
		expect(registry.resolve('MyDesk', 'Dark')!.token['Color.Accent']).toBe('#dcae55');
	});

	it('keeps the status bar’s items in its order, its own list or its base’s, in its file', () => {
		const registry = new ThemeRegistry();
		registry.register({ name: 'Calm', mode: 'Light', token: {}, status: ['Text.WordCount', 'App.Save'] });
		registry.register({ name: 'MyCalm', mode: 'Light', base: 'Calm', token: {} });
		registry.register({ name: 'Quiet', mode: 'Light', base: 'Calm', token: {}, status: [] });
		expect(registry.resolve('MyCalm')!.status).toEqual(['Text.WordCount', 'App.Save']);
		// an empty list shows nothing (not its base's)
		expect(registry.resolve('Quiet')!.status).toEqual([]);
		expect(registry.resolve('Classic')!.status).toBeUndefined();
		const text = formatThemeDocument({ name: 'Calm', mode: 'Light', token: {}, status: ['Text.WordCount', 'App.Save'] });
		expect(text).toContain('Status: [Text.WordCount, App.Save]');
		expect(parseThemeDocument(text).theme?.status).toEqual(['Text.WordCount', 'App.Save']);
		expect(parseThemeDocument(formatThemeDocument({ name: 'Quiet', mode: 'Light', token: {}, status: [] })).theme?.status).toEqual([]);
		expect(parseThemeDocument('Kind: Theme\nName: Bad\nFormat: Oi 1\nStatus: [App.Save, not an id]\n').problemList.join()).toContain('not an id');
	});
});

describe('Chinese text in a theme’s fonts', () => {
	it('goes to a Chinese font of the same kind, before the stack’s last word', () => {
		const sans = withChineseFont(folioTheme.token['Font.Body']!);
		expect(sans).toMatch(/'Microsoft YaHei', .*sans-serif$/);
		expect(sans).not.toContain('Songti');
		const serif = withChineseFont('Georgia, serif');
		expect(serif.indexOf('Songti SC')).toBeLessThan(serif.indexOf('Microsoft YaHei'));
		expect(serif.endsWith(', serif')).toBe(true);
		// one font alone (picked from the device), and one that names its own Chinese font
		expect(withChineseFont("'Inter'")).toContain("'Inter', 'PingFang SC'");
		expect(withChineseFont("'LXGW WenKai', 'Microsoft YaHei', sans-serif")).toBe("'LXGW WenKai', 'Microsoft YaHei', sans-serif");
		// a kind of text's own script fonts, each after its Latin ones
		expect(composeFont("Charter, serif", { Chinese: "'Kaiti SC'" })).toBe("Charter, 'Kaiti SC', serif");
		expect(composeFont('Menlo, monospace')).toMatch(/^Menlo, 'PingFang SC'.*monospace$/);
		// the theme's own Chinese font, whatever kind the stack is
		const kai = withChineseFont('Georgia, serif', "'Kaiti SC', 'KaiTi'");
		expect(kai).toBe("Georgia, 'Kaiti SC', 'KaiTi', serif");
	});
});

describe('the AI’s guide to theme files', () => {
	it('shows a theme the app reads with nothing wrong, every token in it one the app knows', async () => {
		const { themeGuide } = await import('../../ai/src/tool');
		const example = /<example>\n([\s\S]*?)<\/example>/.exec(themeGuide())![1]!;
		const { theme, problemList } = parseThemeDocument(example);
		expect(problemList).toEqual([]);
		expect(theme?.token['Font.Chinese.Heading']).toContain('Songti SC');
		// a group as a section of its own, a heading level as a map, a block's corner under Module
		expect(theme?.token['Text.LineHeight']).toBe('1.7');
		expect(theme?.token['Heading.H1.Size']).toBe('2.2em');
		expect(theme?.token['List.Bullet']).toBe('Dash');
		expect(theme?.token['Plot.BarRadius']).toBe('2px');
		expect(theme?.status).toEqual(['App.Cursor', 'Text.WordCount', 'App.Save']);
		expect(theme?.color?.Light?.['Color.Page']).toBe('#fbfcf8');
		expect(theme?.color?.Light?.['Color.Gradient']).toMatch(/^linear-gradient/);
		for (const [token, value] of [...Object.entries(theme!.token), ...Object.entries(theme!.color?.Light ?? {})]) expect(sanitizeTokenValue(token, value), token).toBeDefined();
	});
});

describe('Ink’s palettes', () => {
	it('are lists of colors in order, kept through a theme file, different in each built-in theme', () => {
		const list = { 'Ink.Pen': 'Text, #123456, #d1321d', 'Ink.Highlighter': '#ffe100' };
		const { theme, problemList } = parseThemeDocument(formatThemeDocument({ name: 'MyInk', mode: 'Light', token: list }));
		expect(problemList).toEqual([]);
		expect(theme?.token).toMatchObject(list);
		for (const value of Object.values(list)) expect(sanitizeTokenValue('Ink.Pen', value)).toBe(value);
		expect(sanitizeTokenValue('Ink.Pen', '#123456, url(x)')).toBeUndefined();
		const own = builtInThemeList;
		for (const token of ['Ink.Pen', 'Ink.Highlighter']) {
			const valueList = own.map((item) => item.token[token]!);
			for (const value of valueList) expect(sanitizeTokenValue(token, value)).toBe(value);
			expect(new Set(valueList).size).toBe(own.length);
		}
	});
});

describe('font files in a theme', () => {
	it('writes the fonts a theme brings last, and reads them back', () => {
		const data = btoa('wOF2 a font, more or less');
		const theme = { name: 'Inky', mode: 'Light' as const, token: { 'Font.Body': "'InterVar', system-ui, sans-serif" }, color: { Light: { 'Color.Accent': '#123456' }, Dark: {} }, font: { InterVar: data } };
		const text = formatThemeDocument(theme);
		expect(text.trimEnd().split('\n').slice(-2)).toEqual(['FontFile:', `\tInterVar: ${data}`]);
		const back = parseThemeDocument(text);
		expect(back.problemList).toEqual([]);
		expect(back.theme?.font).toEqual({ InterVar: data });
		expect(back.theme?.token['Font.Body']).toBe("'InterVar', system-ui, sans-serif");
		// the fonts are not tokens
		expect(Object.keys(back.theme!.token).some((key) => key.startsWith('FontFile'))).toBe(false);
	});

	it('says when a font file is not base64', () => {
		const { theme, problemList } = parseThemeDocument('Kind: Theme\nName: Inky\nFormat: Oi 1\nFontFile:\n\tInterVar: not base64!\n');
		expect(theme?.font).toBeUndefined();
		expect(problemList.join()).toContain('FontFile InterVar');
	});
});

describe('a wallpaper and glass', () => {
	it('keeps a picture per mode in the file, and a gradient and glass as tokens', () => {
		const light = btoa('RIFF....WEBPVP8 a picture');
		const theme = {
			name: 'Window',
			mode: 'Light' as const,
			base: 'Glass',
			token: { 'Glass.Frame': '40%', 'Glass.Sidebar': '52%', 'Glass.Blur': '2px', 'Glass.PageBlur': '12px' },
			color: { Light: { 'Wallpaper.Gradient': 'radial-gradient(at 12% 18%, #f2c27e 0, transparent 52%), #efe4d3' }, Dark: {} },
			wallpaper: { Light: light },
		};
		const text = formatThemeDocument(theme);
		expect(text.trimEnd().split('\n').slice(-2)).toEqual(['WallpaperFile:', `\tLight: ${light}`]);
		const back = parseThemeDocument(text);
		expect(back.problemList).toEqual([]);
		expect(back.theme?.wallpaper).toEqual({ Light: light });
		expect(back.theme?.token).toEqual(theme.token);
		expect(back.theme?.color?.Light?.['Wallpaper.Gradient']).toBe(theme.color.Light['Wallpaper.Gradient']);
		expect(parseThemeDocument('Kind: Theme\nName: Inky\nFormat: Oi 1\nWallpaperFile:\n\tNight: QUJD\n').problemList.join()).toContain('Light and Dark');
	});

	it('reads a theme made before each glass part had its own transparency and blur', () => {
		const token = (text: string): Record<string, string> | undefined => parseThemeDocument(['Kind: Theme', 'Name: Old', 'Format: Oi 1', ...text.split('|')].join('\n')).theme?.token;
		// the sidebar went with the frame, or with the page when it floated (a tab: one level in)
		expect(token('Glass:|	Frame: 40%|	Page: 80%')?.['Glass.Sidebar']).toBe('40%');
		expect(token('Layout:|	Sidebar: Float|Glass:|	Frame: 40%|	Page: 80%')?.['Glass.Sidebar']).toBe('80%');
		// liquid glass kept the wallpaper sharp and frosted the parts by its one blur
		expect(token('Glass:|	Style: Liquid|	Blur: 12px')).toMatchObject({ 'Glass.Blur': '0px', 'Glass.FrameBlur': '12px', 'Glass.SidebarBlur': '12px', 'Glass.PageBlur': '12px' });
		// frosted glass blurred the wallpaper: it still does
		expect(token('Glass:|	Blur: 12px')).toEqual({ 'Glass.Blur': '12px' });
		// a card's color was the Board's own: it is the theme's Card color now
		expect(token('Module:|	Board.Card: #fafafa')).toEqual({ 'Color.Card': '#fafafa' });
		// one Chinese font for every kind of text: each its own now
		expect(token('Font:|	Chinese: KaiTi')).toEqual({ 'Font.Chinese.Body': 'KaiTi', 'Font.Chinese.Heading': 'KaiTi', 'Font.Chinese.UI': 'KaiTi', 'Font.Chinese.Code': 'KaiTi' });
		// a kind of text's Chinese fonts kept in the file as they are
		const kai = { name: 'Kai', mode: 'Light' as const, token: { 'Font.Chinese.Heading': "'Kaiti SC', 'STKaiti', 'KaiTi'", 'Font.Body': "Charter, 'Bitstream Charter', serif" } };
		expect(parseThemeDocument(formatThemeDocument(kai)).theme?.token).toEqual(kai.token);
	});

	it('shows one picture in both modes until the other has its own, and Classic has none', () => {
		const registry = new ThemeRegistry();
		for (const theme of builtInThemeList) registry.register(theme);
		registry.register({ name: 'Window', mode: 'Light', base: 'Glass', token: {}, color: { Light: {}, Dark: {} }, wallpaper: { Light: 'QUJD' } });
		expect(registry.resolve('Window', 'Dark')?.wallpaper).toEqual({ Dark: 'QUJD' });
		expect(registry.resolve('Window', 'Dark')?.token['Wallpaper.Gradient']).toContain('radial-gradient');
		expect(registry.resolve('Classic', 'Light')?.wallpaper).toBeUndefined();
		expect(registry.resolve('Classic', 'Light')?.token['Wallpaper.Gradient']).toBe('none');
		expect(registry.resolve('Classic', 'Light')?.token['Glass.Frame']).toBe('100%');
	});

	it('takes a gradient or a color as a wallpaper, never anything that loads', () => {
		expect(sanitizeTokenValue('Wallpaper.Gradient', 'linear-gradient(160deg, #f1eee8 0%, #c9c1b3 100%)')).toBeDefined();
		expect(sanitizeTokenValue('Wallpaper.Gradient', '#efe4d3')).toBe('#efe4d3');
		expect(sanitizeTokenValue('Wallpaper.Gradient', 'url(https://example.com/a.png)')).toBeUndefined();
		expect(sanitizeTokenValue('Wallpaper.Gradient', 'linear-gradient(red, blue); color: red')).toBeUndefined();
		expect(sanitizeTokenValue('Glass.Frame', '62%')).toBe('62%');
		expect(sanitizeTokenValue('Glass.Frame', '140%')).toBeUndefined();
	});
});

describe('module tokens and the order of your themes', () => {
	it('reads a mode’s module tokens under its own name', () => {
		const source = ['Kind: Theme', 'Name: Chart', 'Format: Oi 1', 'Light:', '	Color:', '		Accent: #123456', '	Module:', '		Plot.Color2: #aa0000', 'Dark:', '	Module:', '		Plot.Color2: #ff6666'].join(String.fromCharCode(10));
		const { theme, problemList } = parseThemeDocument(source);
		expect(problemList).toEqual([]);
		expect(theme!.color).toEqual({ Light: { 'Color.Accent': '#123456', 'Plot.Color2': '#aa0000' }, Dark: { 'Plot.Color2': '#ff6666' } });
		// and writes them back the same way
		expect(parseThemeDocument(formatThemeDocument(theme!)).theme).toEqual(theme);
	});

	it('lists themes in the order they were registered last, so yours come in your order', () => {
		const registry = new ThemeRegistry();
		registry.register({ name: 'One', mode: 'Light', token: {} });
		registry.register({ name: 'Two', mode: 'Light', token: {} });
		registry.register({ name: 'One', mode: 'Light', token: {} });
		expect(registry.list().map((theme) => theme.name)).toEqual(['Classic', 'Two', 'One']);
	});
});

describe('a theme file’s CSS, options, and button lists', () => {
	const source = [
		'Kind: Theme',
		'Name: Atelier',
		'Format: Oi 1',
		'Base: Folio',
		'RibbonButton: [Note.Create, Pomodoro.Start, Graph.Open]',
		'HeaderButton: [Back, View]',
		'Editor: [Color, Type, ThisTheme]',
		'',
		'Option:',
		'\tHeadingNumber: {Title: Heading numbers, Kind: Toggle, Default: True}',
		'\tBannerHeight: {Title: {en: Banner height, zh-Hans: 横幅高度}, Kind: Length, Default: 160px}',
		'',
		'CSS:',
		'\t[data-oi-option-heading-number] .oi-text h2::before {',
		'\t\tcontent: "§ ";',
		'\t}',
		'',
	].join('\n');

	it('reads them, a plugin’s button it doesn’t know kept as it is, and writes them back the same', () => {
		const { theme, problemList } = parseThemeDocument(source);
		expect(problemList).toEqual([]);
		expect(theme!.ribbon).toEqual(['Note.Create', 'Pomodoro.Start', 'Graph.Open']);
		expect(theme!.header).toEqual(['Back', 'View']);
		expect(theme!.editor).toEqual(['Color', 'Type', 'ThisTheme']);
		expect(theme!.option!.HeadingNumber).toEqual({ title: 'Heading numbers', kind: 'Toggle', default: 'True' });
		expect(theme!.option!.BannerHeight!.title).toEqual({ en: 'Banner height', 'zh-Hans': '横幅高度' });
		expect(theme!.css).toBe('[data-oi-option-heading-number] .oi-text h2::before {\n\tcontent: "§ ";\n}');
		const again = parseThemeDocument(formatThemeDocument(theme!));
		expect(again.problemList).toEqual([]);
		expect(again.theme).toEqual(theme);
	});

	it('gives a copy its base’s CSS first, and its own options over its base’s', () => {
		const registry = new ThemeRegistry();
		const base = parseThemeDocument(source).theme!;
		registry.register(base);
		registry.register({ name: 'MyAtelier', mode: 'Light', base: 'Atelier', token: {}, css: '.a { color: red }', option: { HeadingNumber: { title: 'Heading numbers', kind: 'Toggle', default: 'True', value: 'False' } } });
		const resolved = registry.resolve('MyAtelier')!;
		expect(resolved.css).toBe(`${base.css}\n.a { color: red }`);
		expect(resolved.option!.HeadingNumber!.value).toBe('False');
		expect(resolved.option!.BannerHeight).toBeDefined();
		expect(resolved.ribbon).toEqual(base.ribbon);
	});
});
