// Colors made from one color: a theme's surfaces tinted by a background color, an accent and its soft
// background (the theme editor's Start from one color, and the app's own when the Theme plugin is off).
// Only `#rrggbb` hex is accepted, so what is saved is always a plain, portable value.

import { type ThemeDefinition, normalizeHex } from './index';

function channelList(hex: string): [number, number, number] {
	return [0, 2, 4].map((at) => Number.parseInt(hex.slice(1 + at, 3 + at), 16)) as [number, number, number];
}

/** Mixes two hex colors: `weight` of the first, the rest of the second. */
export function mixHex(first: string, second: string, weight: number): string {
	const a = channelList(first);
	const b = channelList(second);
	return `#${a.map((value, index) => Math.round(value * weight + b[index]! * (1 - weight)).toString(16).padStart(2, '0')).join('')}`;
}

// ---------------------------------------------------------------- OKLCH (for tints that keep text readable)

const toLinear = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const fromLinear = (value: number): number => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** `#rrggbb` → OKLCH (lightness 0…1, chroma, hue in degrees). */
export function hexToOklch(hex: string): [number, number, number] {
	const [r, g, b] = channelList(hex).map((value) => toLinear(value / 255)) as [number, number, number];
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
	const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
	const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
	return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}

/** OKLCH → `#rrggbb`, chroma lowered until the color fits sRGB. */
export function oklchToHex(lightness: number, chroma: number, hue: number): string {
	for (let c = chroma; ; c *= 0.85) {
		const a = c * Math.cos((hue * Math.PI) / 180);
		const b = c * Math.sin((hue * Math.PI) / 180);
		const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
		const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
		const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
		const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(fromLinear);
		if (c < 0.002 || rgb.every((value) => value >= -0.001 && value <= 1.001)) return `#${rgb.map((value) => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, '0')).join('')}`;
	}
}

/**
 * The tokens a background color sets on a theme: the page, the window around it (chrome), the
 * panels, and lines, all in the color's hue but at the lightness each part has in light or dark, so
 * text keeps its contrast whatever color is picked.
 */
export function backgroundToken(hex: string, theme: ThemeDefinition): Record<string, string> {
	const [, chroma, hue] = hexToOklch(hex);
	// a grey stays grey; a vivid color gives a gentle tint
	const tint = Math.min(chroma, 0.16);
	const dark = theme.mode === 'Dark';
	const part = (light: number, night: number, share: number): string => oklchToHex(dark ? night : light, tint * share, hue);
	return {
		'Color.Background': part(0.985, 0.18, 0.12),
		'Color.Page': part(0.99, 0.185, 0.1),
		'Color.Chrome': part(0.95, 0.155, 0.32),
		'Color.Sidebar': part(0.95, 0.155, 0.32),
		'Color.Card': part(0.965, 0.21, 0.22),
		'Color.Surface1': part(0.965, 0.21, 0.22),
		'Color.Surface2': part(0.935, 0.245, 0.28),
		'Color.Surface3': part(0.905, 0.29, 0.32),
		'Color.Border': part(0.86, 0.34, 0.3),
	};
}

/** The tokens an accent color sets on a theme: the accent and its soft background. */
export function accentToken(hex: string, theme: ThemeDefinition): Record<string, string> {
	const background = normalizeHex(theme.token['Color.Background'] ?? '') ?? (theme.mode === 'Dark' ? '#161616' : '#ffffff');
	return { 'Color.Accent': hex, 'Color.AccentSoft': mixHex(hex, background, theme.mode === 'Dark' ? 0.2 : 0.12) };
}
