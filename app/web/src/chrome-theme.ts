// The app's theme on the window: the theme and mode the settings ask for, its colors and layout on <html>, the
// wallpaper and glass, a note's own theme on its page, and the settings the editor reads (text size, hover).

import { applyHeader, applyRibbon, applyThemeOption } from './theme-button';
import { applyThemeVariable, choiceTokenMap, classicLayout, clearThemeVariable, layoutChoice, pictureUrl, sanitizeTokenValue } from '@octaether/core-render';
import { t, tr, normalizeHex, readStoredJson, storageOf, type ThemeLibrary, themeLibraryExtension } from '@octaether/core-sdk';
import { layoutGrid } from './layout-grid';
import { applyTabLook } from './favicon';
import { bestFuzzyScore, openPicker } from './palette';
import { canBend } from './platform';
import { toast } from './ui';
import { defaultThemeName, dockPlaceKey, themeSetting } from './setting-definition';
import { holdsMode, modeMoved, themeChoiceOf } from './migration';
import type { AppContext } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface ChromeThemeApi {
	applyAccentColor(): void;
	/** The app's theme on the whole window: its colors, and its layout as `data-oi-ribbon`, `data-oi-tab`, … on <html>. */
	applyChromeTheme(): void;
	/** Settings the app itself reads: text size, line length, the edit outline, the hover highlight. */
	applyEditorSetting(): void;
	/** Shows the theme the settings name (after a setting, the device, or the list of themes changes). */
	applySavedTheme(): void;
	/** Picks a theme, or `System`, `Light`, `Dark` for the mode. `history: false`: not a step of Setting's undo (the theme editor keeps its own). */
	chooseTheme(name: string, option?: { history?: boolean }): void;
	/** How the pointer shows where a click lands (the theme's Hover.Style). */
	hoverStyleOf(value: string | undefined): 'Character' | 'Caret' | 'None';
	/** Switch theme without a name: every theme there is (from the app, plugins, and modules), and System. */
	openThemePicker(): void;
	paintPage(): void;
	/** Light ↔ dark (a theme with one set of colors stays as it is). */
	toggleMode(): void;
}

export function installChromeTheme(app: AppContext): ChromeThemeApi {
	const { registry, setting, themeRegistry } = app;
	/** The wallpaper picture on the window now (painted again only when it changes). */
	let wallpaperData: string | undefined;
	/** Whether glass.ts (the liquid lens, the page's frost) was loaded: once it is, it is told when it goes off. */
	let glassLoaded = false;
	/** The glass parts, each as see-through and as blurred as its own tokens say (`Glass.Page`, `Glass.PageBlur`). */
	const glassPartList = ['Frame', 'Sidebar', 'Page', 'Card', 'Block'] as const;

	// The setting is the one source of truth: whatever sets Theme.Active (Appearance, Switch theme,
	// a macro, a vault's Setting.oi, a plugin) shows that theme at once. System follows the device's
	// light or dark appearance, as on phones and in Obsidian's "Adapt to system".
	const systemDark = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : undefined;

	/**
	 * The theme and mode the settings ask for. Earlier versions kept the mode in the theme's name
	 * (System, Light, Dark): those read as the default theme in that mode. A theme whose plugin is
	 * off falls back to the default theme.
	 */
	function wantedTheme(): { name: string; mode: 'Light' | 'Dark' } {
		const choice = themeChoiceOf(String(setting.get('Theme.Active') ?? defaultThemeName), String(setting.get('Theme.Mode') ?? 'System'));
		const mode = choice.mode === 'System' ? (systemDark?.matches ? 'Dark' : 'Light') : choice.mode;
		// a mode saved as the theme (an earlier version's) is Classic in that mode, as it was then
		const name = choice.name === undefined ? 'Classic' : themeRegistry.get(choice.name) ? choice.name : themeRegistry.get(defaultThemeName) ? defaultThemeName : 'Classic';
		return { name, mode };
	}

	/** Shows the theme the settings name (after a setting, the device, or the list of themes changes). */
	function applySavedTheme(): void {
		const { name, mode } = wantedTheme();
		themeRegistry.apply(name, mode);
	}

	/** Picks a theme, or `System`, `Light`, `Dark` for the mode. `history: false`: not a step of Setting's undo (the theme editor keeps its own). */
	function chooseTheme(name: string, option: { history?: boolean } = {}): void {
		const how = option.history === false ? { history: false } : {};
		if (!holdsMode(name) && !themeRegistry.get(name)) {
			toast(tr`No theme “${name}”. The themes are: ${themeRegistry.list().map((theme) => theme.name).join(', ')}.`);
			return;
		}
		// a mode kept in Theme.Active by an earlier version moves to Theme.Mode first (migration.ts)
		const write = modeMoved(String(setting.get('Theme.Active') ?? ''), name);
		if (write['Theme.Mode'] !== undefined) setting.set('Theme.Mode', write['Theme.Mode'], how);
		if (write['Theme.Active'] !== undefined) setting.set('Theme.Active', write['Theme.Active'], how);
		applySavedTheme();
	}

	/** Light ↔ dark (a theme with one set of colors stays as it is). */
	function toggleMode(): void {
		chooseTheme(themeRegistry.currentMode() === 'Dark' ? 'Light' : 'Dark');
	}

	themeRegistry.subscribe(() => {
		// the setting's list is every theme there is now; a theme just added that the setting names shows
		themeSetting.choiceList = themeRegistry.list().map((theme) => theme.name);
		applySavedTheme();
		applyChromeTheme();
	});
	/**
	 * Your own colors laid over every theme: the background color first (the page, chrome, and panels
	 * tinted from it, for light or dark), then the accent (with a soft version mixed for light or dark).
	 */
	function applyAccentColor(): void {
		const accent = normalizeHex(String(setting.get('Appearance.AccentColor') ?? ''));
		const background = normalizeHex(String(setting.get('Appearance.BackgroundColor') ?? ''));
		// with the Theme plugin on, a theme has its own (its editor's Start from one color): these go into one
		const library = registry.extension<ThemeLibrary>(themeLibraryExtension);
		if (library && (accent || background || normalizeHex(String(setting.get('Appearance.HoverColor') ?? '')) || setting.get('Appearance.HoverHighlight') === false || String(setting.get('Appearance.FontSize') ?? '16px') !== '16px')) foldQuickColor(library);
		if (library || !(accent || background)) {
			themeRegistry.setOverride(undefined);
			return;
		}
		// the colors made from them load only when there are some (most never set them)
		void import('./color').then(({ accentToken, backgroundToken }) =>
			themeRegistry.setOverride((theme) => {
				const tinted = background ? { ...theme, token: { ...theme.token, ...backgroundToken(background, theme) } } : theme;
				return { ...(background ? backgroundToken(background, theme) : {}), ...(accent ? accentToken(accent, tinted) : {}) };
			}),
		);
	}
	/** Whether the looks chosen over every theme are going into one now (one at a time). */
	let folding = false;

	/** The looks chosen over every theme, into the theme in use, once (fold-look.ts, loaded only then). */
	function foldQuickColor(library: ThemeLibrary): void {
		if (folding) return;
		folding = true;
		void import('./fold-look')
			.then((module) => module.foldLook({ setting, themeRegistry, library, chooseTheme, toast: (message) => toast(message) }))
			.finally(() => (folding = false));
	}

	systemDark?.addEventListener('change', applySavedTheme);
	/** The app's theme on the whole window: its colors, and its layout as `data-oi-ribbon`, `data-oi-tab`, … on <html>. */
	function applyChromeTheme(): void {
		const theme = themeRegistry.current();
		applyThemeVariable(document.documentElement, theme, registry.moduleTokenList());
		document.documentElement.dataset.oiHover = hoverStyleOf(theme.token['Hover.Style']);
		for (const [key, choiceList] of Object.entries(layoutChoice)) {
			const value = theme.layout?.[key] ?? classicLayout[key]!;
			document.documentElement.setAttribute(`data-oi-${key.toLowerCase()}`, choiceList.includes(value) ? value : choiceList[0]!);
		}
		// where you moved the dock to in this theme, over the theme's own place
		const dock = readStoredJson<Record<string, string>>(storageOf({ extension: (name: string) => registry.extension(name) }), dockPlaceKey, {})[theme.name];
		if (typeof dock === 'string' && layoutChoice.DockSide!.includes(dock)) document.documentElement.dataset.oiDockside = dock;
		// where the ribbon and the sidebar sit: the window's grid (layout.css)
		const grid = layoutGrid(document.documentElement.dataset.oiRibbon ?? 'Left', document.documentElement.dataset.oiSidebar ?? 'Left', { ribbon: 'auto', sidebar: 'auto', main: 'minmax(0, 1fr)' });
		document.documentElement.style.setProperty('--oi-app-columns', grid.columns);
		document.documentElement.style.setProperty('--oi-app-rows', grid.rows);
		document.documentElement.style.setProperty('--oi-app-areas', grid.areas);
		paintWallpaper(theme);
		paintPage();
		// its choices (Link.Underline: Dotted) as markers the CSS draws, and whether it gives icons a line of their own
		for (const [token, choiceList] of Object.entries(choiceTokenMap)) {
			const value = theme.token[token];
			const name = `data-oi-${token.split('.').map((part) => part.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()).join('-')}`;
			if (value && choiceList.includes(value)) document.documentElement.setAttribute(name, value);
			else document.documentElement.removeAttribute(name);
		}
		document.documentElement.toggleAttribute('data-oi-icon-stroke', sanitizeTokenValue('Icon.Stroke', theme.token['Icon.Stroke'] ?? '') !== undefined);
		// its ribbon's buttons and order, its view header's buttons, its options' values for its CSS
		applyRibbon(theme);
		applyHeader(theme);
		applyThemeOption(theme);
		keepPaint(theme.mode);
		// the tab's icon (the mark in this theme's design) and the browser's bar, in its colors
		applyTabLook(theme, (name) => themeRegistry.get(name)?.base);
	}

	/** How the pointer shows where a click lands (the theme's Hover.Style). */
	function hoverStyleOf(value: string | undefined): 'Character' | 'Caret' | 'None' {
		return value === 'Caret' || value === 'None' ? value : 'Character';
	}

	/** The window's color, kept for the next start: paint-1.js paints it before the app draws (no white flash). */
	function keepPaint(mode: 'Light' | 'Dark'): void {
		const root = document.documentElement;
		root.style.removeProperty('background-color');
		const body = getComputedStyle(document.body).backgroundColor;
		const background = /^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(body) ? getComputedStyle(root).backgroundColor : body;
		try {
			// the browser's own storage: paint-1.js reads it before the app (and platform.ts) loads
			localStorage.setItem('OctaetherInk.Paint', JSON.stringify({ background, scheme: mode === 'Dark' ? 'dark' : 'light' }));
		} catch {
			// a browser that keeps nothing: the next start paints white first
		}
	}

	/** The theme's wallpaper behind the window (a picture, or a gradient), and `data-oi-wallpaper` for the glass over it. */
	function paintWallpaper(theme: ReturnType<typeof themeRegistry.current>): void {
		const root = document.documentElement;
		const data = theme.wallpaper?.[theme.mode];
		if (data !== wallpaperData) {
			wallpaperData = data;
			const url = data ? pictureUrl(data) : undefined;
			if (url) root.style.setProperty('--oi-wallpaper-picture', `url("${url}")`);
			else root.style.removeProperty('--oi-wallpaper-picture');
		}
		const gradient = theme.token['Wallpaper.Gradient'];
		// a text shadow only when there is one: one of no size still shows its color at the letters' edges
		root.toggleAttribute('data-oi-text-shadow', (Number.parseFloat(theme.token['Glass.TextShadow'] ?? '') || 0) > 0);
		const wallpaperOn = Boolean(wallpaperData && pictureUrl(wallpaperData)) || (gradient !== undefined && gradient !== 'none' && gradient.trim() !== '');
		// the glass parts that frost what is behind them (each a layer of its own, only when it blurs)
		const blurList = wallpaperOn ? glassPartList.filter((part) => (Number.parseFloat(theme.token[`Glass.${part}Blur`] ?? '') || 0) > 0) : [];
		if (blurList.length) root.dataset.oiBlur = blurList.join(' ');
		else delete root.dataset.oiBlur;
		// liquid glass: each floating glass part bends what is behind it (Chromium; elsewhere it stays frosted)
		const liquid = wallpaperOn && theme.token['Glass.Style'] === 'Liquid' && canBend();
		if (liquid) root.dataset.oiGlass = 'Liquid';
		else delete root.dataset.oiGlass;
		// the page's frost under a workspace (not a sheet) starts below the tab row, which glass.ts measures
		const pageTop = blurList.includes('Page') && theme.layout?.Page !== 'Sheet';
		// glass.ts loads the first time it is wanted
		if (liquid || pageTop || glassLoaded) {
			glassLoaded = true;
			const depth = (Number.parseFloat(theme.token['Glass.Depth'] ?? '') || 0) / 100;
			void import('./glass').then((module) => module.setGlass({ lens: liquid, pageTop, depth }));
		}
		root.toggleAttribute('data-oi-wallpaper', wallpaperOn);
	}

	/**
	 * A note with a theme of its own (`Theme:` in its header) shows its page in it: the note, the
	 * page around it, its background. The window around (sidebar, tabs) keeps the app's theme.
	 */
	function paintPage(): void {
		const view = document.getElementById('viewContent');
		if (!view || !app.pageReady) return;
		const tab = app.workspace.tab;
		const theme = tab?.view === 'Note' && !app.workspace.file ? app.host.noteTheme() : undefined;
		if (theme) {
			applyThemeVariable(view, theme, registry.moduleTokenList());
			view.classList.add('own-theme');
		} else if (view.classList.contains('own-theme')) {
			clearThemeVariable(view);
			view.classList.remove('own-theme');
		}
	}

	/** Switch theme without a name: every theme there is (from the app, plugins, and modules), and System. */
	function openThemePicker(): void {
		const saved = themeRegistry.current().name;
		const itemList = [
			...themeRegistry.list().map((theme) => ({ name: theme.name, hint: theme.explain ? t(theme.explain) : '' })),
			{ name: 'Light', hint: t('Light colors') },
			{ name: 'Dark', hint: t('Dark colors') },
			{ name: 'System', hint: systemDark?.matches ? t('Follows the device: dark now') : t('Follows the device: light now') },
		];
		openPicker({
			placeholder: 'Switch to a theme',
			emptyText: 'No theme matches',
			itemList: (query) =>
				itemList
					.map((item) => ({ item, score: bestFuzzyScore(query, [[item.name, 0]]) }))
					.filter((entry) => entry.score >= 0)
					.sort((left, right) => left.score - right.score)
					.map(({ item }) => ({ title: item.name, hint: item.name === saved ? `✓ ${item.hint}` : item.hint, run: () => chooseTheme(item.name) })),
		});
	}
	/** Settings the app itself reads: text size, line length, the edit outline, the hover highlight. */
	function applyEditorSetting(): void {
		const root = document.documentElement.style;
		// the note's own theme sets --oi-size-body on the note, so the app's size goes through its own variable
		// the theme's (Size.Body); with the Theme plugin off, Setting's
		root.setProperty('--app-note-size', registry.extension(themeLibraryExtension) ? 'var(--oi-size-body, 16px)' : String(setting.get('Appearance.FontSize') ?? '16px'));
		app.pageElement.classList.toggle('readable', setting.get('Editor.ReadableWidth') !== false);
		document.body.classList.toggle('no-block-outline', setting.get('Editor.BlockOutline') === false);
		// one color for every hover highlight (text, code, math, chemistry, diagrams), drawn see-through: the
		// theme's (Color.Hover, Hover.Style); with the Theme plugin off, Setting's
		if (registry.extension(themeLibraryExtension)) root.removeProperty('--oi-hover');
		else {
			const hover = normalizeHex(String(setting.get('Appearance.HoverColor') ?? ''));
			root.setProperty('--oi-hover', setting.get('Appearance.HoverHighlight') === false ? 'transparent' : `color-mix(in srgb, ${hover ?? 'var(--oi-color-accent)'} ${hover ? 40 : 32}%, transparent)`);
		}
	}
	return { applyAccentColor, applyChromeTheme, applyEditorSetting, applySavedTheme, chooseTheme, hoverStyleOf, openThemePicker, paintPage, toggleMode };
}
