// The looks you chose over every theme before themes had their own (or with the Theme plugin off):
// accent and background colors, the hover highlight, the text size. With the Theme plugin on, a theme
// holds them, so they go into the theme in use, once, and are cleared: a built-in theme gets a copy of
// yours that holds them (`MyGlass`); one of yours takes them itself. Loaded only when there are some.

import type { ThemeRegistry } from '@octaether/core-render';
import { type ThemeDefinition, type ThemeLibrary, normalizeHex, tr } from '@octaether/core-sdk';
import { accentToken, backgroundToken } from './color';
import type { SettingStore } from './setting-store';

export interface FoldOption {
	setting: SettingStore;
	themeRegistry: ThemeRegistry;
	library: ThemeLibrary;
	chooseTheme(name: string, option?: { history?: boolean }): void;
	toast(message: string): void;
}

export async function foldLook(option: FoldOption): Promise<void> {
	const { setting, themeRegistry, library } = option;
	const accent = normalizeHex(String(setting.get('Appearance.AccentColor') ?? ''));
	const background = normalizeHex(String(setting.get('Appearance.BackgroundColor') ?? ''));
	const hover = normalizeHex(String(setting.get('Appearance.HoverColor') ?? ''));
	const hoverOff = setting.get('Appearance.HoverHighlight') === false;
	const size = String(setting.get('Appearance.FontSize') ?? '16px');
	const sizeOwn = size !== '16px';
	if (!(accent || background || hover || hoverOff || sizeOwn)) return;
	try {
		const name = themeRegistry.current().name;
		const from = themeRegistry.get(name);
		const own = library.isOwn(name);
		let copyName = name;
		if (!own) {
			const stem = `My${name}`;
			copyName = stem;
			for (let index = 2; themeRegistry.get(copyName); index++) copyName = `${stem}${index}`;
		}
		const both = !from || from.color !== undefined;
		const copy: ThemeDefinition =
			own && from ? { ...structuredClone(from), origin: undefined } : { name: copyName, mode: from?.mode ?? 'Light', base: name, token: {}, ...(both ? { color: { Light: {}, Dark: {} } } : {}) };
		const modeList: ('Light' | 'Dark')[] = copy.color ? (['Light', 'Dark'] as const).filter((each) => copy.color![each]) : [copy.mode];
		for (const each of modeList) {
			const shown = themeRegistry.resolve(name, each);
			if (!shown) continue;
			const made: Record<string, string> = background ? backgroundToken(background, shown) : {};
			if (accent) Object.assign(made, accentToken(accent, { ...shown, token: { ...shown.token, ...made } }));
			if (hover) made['Color.Hover'] = hover;
			if (copy.color) copy.color[each] = { ...(copy.color[each] ?? {}), ...made };
			else copy.token = { ...copy.token, ...made };
		}
		if (hoverOff) copy.token = { ...copy.token, 'Hover.Style': 'None' };
		if (sizeOwn) copy.token = { ...copy.token, 'Size.Body': size };
		await library.save(copy, (own && library.whereOf(name)) || 'Device');
		setting.set('Appearance.AccentColor', '', { history: false });
		setting.set('Appearance.BackgroundColor', '', { history: false });
		setting.set('Appearance.HoverColor', '', { history: false });
		setting.set('Appearance.HoverHighlight', true, { history: false });
		setting.set('Appearance.FontSize', '16px', { history: false });
		option.chooseTheme(copyName, { history: false });
		option.toast(tr`Your colors, text size, and hover highlight are part of the theme “${copyName}” now. Change them in Setting → Appearance.`);
	} catch {
		// not kept (a browser that keeps nothing): they stay over every theme until it can
	}
}
