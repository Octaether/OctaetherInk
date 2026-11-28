// @vitest-environment happy-dom
// The SDK's own code (most of it is types): colors from one color, what plugins keep on the device, code
// that loads on first use, gradients, and the small helpers every module uses.

import { afterEach, describe, expect, it } from 'vitest';
import {
	type StorageAccess,
	browserStorage,
	codeLoaded,
	escapeHtml,
	lazyCode,
	lazyRenderer,
	smoothRectPath,
	normalizeHex,
	gradientListOfCss,
	readGradient,
	readStoredJson,
	storageExtension,
	storageOf,
	writeGradient,
} from '../src';
import { accentToken, backgroundToken, hexToOklch, mixHex, oklchToHex } from '../src/color';

afterEach(() => localStorage.clear());

/** WCAG contrast of two `#rrggbb` colors. */
function contrast(first: string, second: string): number {
	const luminance = (hex: string): number => {
		const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)) as [number, number, number];
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const [high, low] = [luminance(first), luminance(second)].sort((a, b) => b - a) as [number, number];
	return (high + 0.05) / (low + 0.05);
}

describe('colors from one color', () => {
	it('hex to OKLCH and back is the same color', () => {
		for (const hex of ['#8a6a1c', '#2f5fd0', '#e0311f', '#777777', '#ffffff', '#000000']) {
			const [l, c, h] = hexToOklch(hex);
			expect(oklchToHex(l, c, h)).toBe(hex);
		}
		// grey has no chroma
		expect(hexToOklch('#808080')[1]).toBeLessThan(0.001);
	});

	it('a color outside sRGB is brought inside (its chroma lowered), not clipped wrong', () => {
		const hex = oklchToHex(0.7, 0.5, 145);
		expect(hex).toMatch(/^#[0-9a-f]{6}$/);
		expect(hexToOklch(hex)[2]).toBeCloseTo(145, -1);
	});

	it('mixes two colors by weight', () => {
		expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
		expect(mixHex('#ff0000', '#0000ff', 1)).toBe('#ff0000');
	});

	it('a background color tints every surface in its hue, and text stays readable in light and dark', () => {
		for (const seed of ['#e0311f', '#2f5fd0', '#1a1a1a', '#fff3c4']) {
			for (const mode of ['Light', 'Dark'] as const) {
				const token = backgroundToken(seed, { name: 'Test', mode, token: {} });
				expect(Object.keys(token)).toEqual(expect.arrayContaining(['Color.Background', 'Color.Page', 'Color.Sidebar', 'Color.Card', 'Color.Border']));
				const text = mode === 'Dark' ? '#e8e6e3' : '#1f1f1f';
				for (const key of ['Color.Background', 'Color.Page', 'Color.Sidebar', 'Color.Card']) expect(contrast(text, token[key]!), `${seed} ${mode} ${key}`).toBeGreaterThan(7);
			}
		}
	});

	it('an accent keeps its color and gets a soft one over the background', () => {
		const token = accentToken('#2f5fd0', { name: 'Test', mode: 'Light', token: { 'Color.Background': '#ffffff' } });
		expect(token['Color.Accent']).toBe('#2f5fd0');
		expect(contrast(token['Color.AccentSoft']!, '#ffffff')).toBeLessThan(1.3);
	});

	it('hex codes: three or six digits, any case, with or without #', () => {
		expect(normalizeHex('#ABC')).toBe('#aabbcc');
		expect(normalizeHex('a1b2c3')).toBe('#a1b2c3');
		expect(normalizeHex('red')).toBeUndefined();
		expect(normalizeHex('#12345')).toBeUndefined();
	});
});

describe('what plugins keep on the device', () => {
	it('a value and a secret, kept apart; undefined removes', () => {
		const storage = browserStorage();
		expect(storage.write('OctaetherInk.Test', 'value')).toBe(true);
		expect(storage.writeSecret('Key', 'sk-1')).toBe(true);
		expect(storage.read('OctaetherInk.Test')).toBe('value');
		expect(storage.readSecret('Key')).toBe('sk-1');
		expect(localStorage.getItem('OctaetherInk.Secret.Key')).toBe('sk-1');
		storage.write('OctaetherInk.Test', undefined);
		expect(storage.read('OctaetherInk.Test')).toBeUndefined();
	});

	it('JSON read back, or the fallback when it is missing or not JSON', () => {
		const storage = browserStorage();
		storage.write('A', '{"x":1}');
		storage.write('B', '{not json');
		expect(readStoredJson(storage, 'A', {})).toEqual({ x: 1 });
		expect(readStoredJson(storage, 'B', { fallback: true })).toEqual({ fallback: true });
		expect(readStoredJson(storage, 'C', [])).toEqual([]);
	});

	it('the app’s Storage when it gives one, else the browser’s', () => {
		const own: StorageAccess = { read: () => 'mine', write: () => true, readSecret: () => undefined, writeSecret: () => true };
		expect(storageOf({ extension: <T>(name: string) => (name === storageExtension ? (own as T) : undefined) }).read('x')).toBe('mine');
		const fallback = storageOf(undefined);
		fallback.write('OctaetherInk.Test', 'browser');
		expect(localStorage.getItem('OctaetherInk.Test')).toBe('browser');
	});
});

describe('code that loads on first use', () => {
	it('now() starts loading and is undefined until it has arrived; then the app is told, once', async () => {
		let told = 0;
		const listener = (): void => void told++;
		codeLoaded.addEventListener('loaded', listener);
		let loadCount = 0;
		const code = lazyCode(async () => {
			loadCount++;
			return { value: 42 };
		});
		expect(code.now()).toBeUndefined();
		expect(code.now()).toBeUndefined();
		expect((await code.load()).value).toBe(42);
		expect(code.now()?.value).toBe(42);
		expect(loadCount).toBe(1);
		expect(told).toBe(1);
		codeLoaded.removeEventListener('loaded', listener);
	});

	it('a load that fails can be tried again', async () => {
		let attempt = 0;
		const code = lazyCode(async () => {
			attempt++;
			if (attempt === 1) throw new Error('offline');
			return 'here';
		});
		await expect(code.load()).rejects.toThrow('offline');
		expect(await code.load()).toBe('here');
	});

	it('a renderer whose code is here already draws at once; else a placeholder, then the block', async () => {
		const frame = document.createElement('div');
		const drawn = { mount: (target: HTMLElement) => void (target.innerHTML = '<b>drawn</b>') };
		const ready = lazyRenderer(async () => drawn, '', () => drawn);
		ready.mount(frame, {} as never, {} as never);
		expect(frame.innerHTML).toBe('<b>drawn</b>');
		const later = document.createElement('div');
		const waiting = lazyRenderer(async () => drawn, 'Loading');
		waiting.mount(later, {} as never, {} as never);
		expect(later.querySelector('.oi-loading')?.textContent).toBe('Loading');
		await new Promise((done) => setTimeout(done, 0));
		expect(later.innerHTML).toBe('<b>drawn</b>');
	});
});

describe('gradients and text', () => {
	it('a gradient written and read back keeps its stops and places', () => {
		const stopList = readGradient(['Teal', '#c0643c 30%', 'Gold']);
		expect(stopList.map((stop) => stop.color)).toEqual(['Teal', '#c0643c', 'Gold']);
		expect(readGradient(writeGradient(stopList))).toEqual(stopList);
	});

	it('reads a CSS gradient a theme keeps back into its colors and places', () => {
		expect(gradientListOfCss('linear-gradient(to right, #112233 0.0%, rgb(1, 2, 3) 40%, var(--oi-color-accent) 100.0%)')).toEqual(['#112233 0%', 'rgb(1, 2, 3) 40%', 'var(--oi-color-accent) 100%']);
		expect(gradientListOfCss('linear-gradient(90deg, red, blue)')).toEqual(['red', 'blue']);
		expect(gradientListOfCss('radial-gradient(red, blue)')).toBeUndefined();
		expect(gradientListOfCss('#ff0000')).toBeUndefined();
	});

	it('escapes what HTML would read', () => {
		expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&#60;a href=&#34;x&#34;&#62;&#39;&#38;&#39;&#60;/a&#62;');
	});
});

describe('continuous corners in SVG', () => {
	it('draws a rectangle whose corners ease in, as CSS superellipse(1.5)', () => {
		const d = smoothRectPath(0, 0, 100, 40, 10);
		expect(d.startsWith('M10 0H90C')).toBe(true);
		// the handles reach further than a circle's (0.552 of the radius)
		const [, handle] = /H90C([\d.]+) 0/.exec(d)!;
		expect(Number(handle) - 90).toBeGreaterThan(5.6);
		expect(d.endsWith('Z')).toBe(true);
	});

	it('keeps each corner within half the shorter side, and leaves a corner of 0 square', () => {
		expect(smoothRectPath(0, 0, 10, 4, [9, 9, 0, 0])).toMatch(/^M2 0H8C.*V4H0V2C/);
	});
});
