// What the Palette keeps: your palettes and the one in use, the colors you used lately, and every change to the palettes as a
// step of Ctrl+Z. The plugin's entry and its panel (loaded when it first opens) both read it here.

import { type ColorPalette, type HostContext, type PaletteAccess, normalizeHex, paletteChangeEvent, themePaletteMark } from '@octaether/core-sdk';
import { readJson, writeJson } from './storage';

/** Theme colors: a name the note keeps (it follows the theme), and its CSS variable. */
export const themeColorList: readonly { name: string; title: string; variable: string }[] = [
	{ name: 'Accent', title: 'Accent', variable: '--oi-color-accent' },
	{ name: 'Danger', title: 'Red (Danger)', variable: '--oi-color-danger' },
	{ name: 'Success', title: 'Green (Success)', variable: '--oi-color-success' },
	{ name: 'Warning', title: 'Orange (Warning)', variable: '--oi-color-warning' },
	{ name: 'TextMuted', title: 'Muted', variable: '--oi-color-text-muted' },
];

/**
 * The theme's own colors as a palette, always there (all of yours deleted, still these): its pens' (the Ink module's token),
 * else the text's and its named colors. Named after the theme.
 */
export function themePalette(): ColorPalette {
	const root = document.documentElement;
	const list = getComputedStyle(root)
		.getPropertyValue('--oi-ink-pen')
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean);
	return { name: root.dataset.oiTheme || 'Theme', colorList: list.length > 0 ? list : ['Text', ...themeColorList.map((item) => item.name)] };
}

const recentKey = 'OctaetherInk.RecentColor';
const paletteKey = 'OctaetherInk.Palette';

/** Hex colors you used lately, newest first (at most 12). */
export function recentColorList(): string[] {
	const list = readJson<unknown>(recentKey, []);
	return Array.isArray(list) ? list.flatMap((item) => (typeof item === 'string' && normalizeHex(item) ? [normalizeHex(item)!] : [])).slice(0, 12) : [];
}

export function rememberColor(hex: string): void {
	writeJson(recentKey, [hex, ...recentColorList().filter((item) => item !== hex)].slice(0, 12));
}

export function forgetRecent(): void {
	writeJson(recentKey, []);
}

/** A color of a palette as CSS: a hex code, or one of the theme's by its name (`Text`). */
export const cssOf = (color: string): string => (color.startsWith('#') ? color : `var(--oi-color-${color.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()})`);

/** Your palettes and the one in use ('' the theme's, `Theme:Desk` another theme's; the themes' are always there, none of yours to start). */
export function readPaletteState(): { current: string; list: ColorPalette[] } {
	const state = readJson<{ current?: unknown; list?: unknown }>(paletteKey, {});
	const list = Array.isArray(state.list)
		? state.list.flatMap((item: unknown): ColorPalette[] => {
				const palette = item as { name?: unknown; colorList?: unknown };
				if (typeof palette.name !== 'string' || !Array.isArray(palette.colorList)) return [];
				return [{ name: palette.name, colorList: palette.colorList.flatMap((color) => (typeof color !== 'string' ? [] : /^[A-Z][A-Za-z]{1,30}$/.test(color) ? [color] : normalizeHex(color) ? [normalizeHex(color)!] : [])) }];
			})
		: [];
	const current = typeof state.current === 'string' && (state.current === '' || state.current.startsWith(themePaletteMark) || list.some((palette) => palette.name === state.current)) ? state.current : '';
	return { current, list };
}

export function writePaletteState(state: { current: string; list: ColorPalette[] }): void {
	writeJson(paletteKey, state);
}

/** A name not used yet: `Name`, `Name 2`, `Name 3`… */
export function freeName(name: string, list: readonly ColorPalette[]): string {
	const base = name.trim() || 'Palette';
	if (!list.some((palette) => palette.name === base)) return base;
	for (let number = 2; ; number++) if (!list.some((palette) => palette.name === `${base} ${number}`)) return `${base} ${number}`;
}

export type PaletteState = { current: string; list: ColorPalette[] };
export type OwnAccess = PaletteAccess & { change(next: PaletteState, renamed?: { from: string; to: string }): void };

/** Your palettes as another module uses them, each change a step of Ctrl+Z. */
export function createPaletteAccess(context: Pick<HostContext, 'history'>): OwnAccess {
	const write = (state: PaletteState, renamed?: { from: string; to: string }): void => {
		writePaletteState(state);
		document.dispatchEvent(new CustomEvent(paletteChangeEvent, { detail: renamed }));
	};
	const change = (next: PaletteState, renamed?: { from: string; to: string }): void => {
		const before = readPaletteState();
		write(next, renamed);
		context.history?.record(`Palette.${Date.now()}`, () => write(before, renamed && { from: renamed.to, to: renamed.from }), () => write(next, renamed));
	};
	return {
		change,
		list: () => readPaletteState().list,
		add(name, colorList) {
			const state = readPaletteState();
			const free = freeName(name, state.list);
			change({ ...state, list: [...state.list, { name: free, colorList: [...colorList] }] });
			return free;
		},
		set(name, colorList) {
			const state = readPaletteState();
			change({ ...state, list: state.list.map((item) => (item.name === name ? { name, colorList: [...colorList] } : item)) });
		},
	};
}
