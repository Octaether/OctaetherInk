// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { logoMark } from '../src/icon';
import { type MarkId, logoSvg, logoThemeList, logoThemeOf, markDraw, officialMark } from '../src/logo';

const color = { paper: '#fafaf8', ink: '#0d0d0d', accent: '#d1321d' };

describe('the logo', () => {
	it('draws every mark in every theme’s design, light and dark, as a whole SVG', () => {
		for (const theme of logoThemeList) {
			for (const mark of Object.keys(markDraw) as MarkId[]) {
				for (const mode of ['Light', 'Dark'] as const) {
					const svg = logoSvg(mark, theme, mode, color);
					expect(svg, `${mark} in ${theme}, ${mode}`).not.toMatch(/undefined|NaN/);
					const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
					expect(parsed.documentElement.nodeName, `${mark} in ${theme}`).toBe('svg');
				}
			}
		}
	});

	it('gives each theme a design of its own, not the same one recolored', () => {
		const shapeOf = (svg: string): string => svg.replace(/#[0-9a-f]{3,8}|rgb\([^)]*\)|url\(#[^)]*\)|id="[^"]*"/gi, '');
		const shapeList = logoThemeList.map((theme) => shapeOf(logoSvg(officialMark, theme, 'Light', color)));
		expect(new Set(shapeList).size).toBe(logoThemeList.length);
		// the official logo is Folio's: the theme's colors, nothing else
		expect(logoSvg('A', 'Folio', 'Light', color)).toContain(color.accent);
	});

	it('writes each attribute once (an SVG with a repeated one doesn’t draw as an icon)', () => {
		for (const theme of logoThemeList) {
			for (const mark of Object.keys(markDraw) as MarkId[]) {
				for (const tag of logoSvg(mark, theme, 'Light', color).match(/<[a-z][^>]*>/gi) ?? []) {
					const nameList = [...tag.matchAll(/\s([a-z-]+)=/gi)].map((match) => match[1]);
					expect(new Set(nameList).size, `${mark} in ${theme}: ${tag}`).toBe(nameList.length);
				}
			}
		}
	});

	it('shows the official mark on the start screen, as logoSvg draws it', () => {
		const drawn = logoSvg(officialMark, 'Folio', 'Light', { paper: 'var(--oi-color-background)', ink: 'var(--oi-color-text)', accent: 'var(--oi-color-accent)' });
		expect(logoMark).toBe(drawn.replace(/<rect[^>]*\/>/, '').replace('viewBox="0 0 512 512">', 'viewBox="0 0 512 512" aria-hidden="true">'));
	});

	it('takes a theme of yours in its base’s design, an unknown one in Folio’s', () => {
		const baseMap: Record<string, string> = { MyDesk: 'Desk', Night: 'MyDesk' };
		expect(logoThemeOf('Glass', () => undefined)).toBe('Glass');
		expect(logoThemeOf('Night', (name) => baseMap[name])).toBe('Desk');
		expect(logoThemeOf('Mine', () => undefined)).toBe('Folio');
	});
});
