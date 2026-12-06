// @vitest-environment happy-dom
import { paletteChangeEvent, readGradient, writeGradient } from '@octaether/core-sdk';
import { afterEach, describe, expect, it } from 'vitest';
import { createGradientPicker, mountGradientList, readGradientFile, readSavedGradient } from '../src/gradient';
import { readAse, readPaletteText } from '../src/file';
import { fromHsv, readColor, toHsv } from '../src/field';
import { mountPanel, openPicker } from '../src/panel';
import { createPaletteAccess, readPaletteState, recentColorList, rememberColor, themeColorList, writePaletteState } from '../src';

afterEach(() => {
	document.body.innerHTML = '';
	localStorage.clear();
});

/** An Adobe swatch file with one RGB color and one gray. */
function aseFile(): ArrayBuffer {
	const part: number[] = [];
	const u16 = (value: number): void => void part.push((value >> 8) & 255, value & 255);
	const u32 = (value: number): void => void part.push((value >>> 24) & 255, (value >> 16) & 255, (value >> 8) & 255, value & 255);
	const f32 = (value: number): void => {
		const view = new DataView(new ArrayBuffer(4));
		view.setFloat32(0, value);
		part.push(...new Uint8Array(view.buffer));
	};
	const entry = (model: string, valueList: number[]): void => {
		const name = 'A\u0000';
		u16(1);
		u32(2 + name.length * 2 + 4 + valueList.length * 4 + 2);
		u16(name.length);
		for (const character of name) u16(character.charCodeAt(0));
		for (const character of model) part.push(character.charCodeAt(0));
		for (const value of valueList) f32(value);
		u16(0);
	};
	for (const character of 'ASEF') part.push(character.charCodeAt(0));
	u16(1);
	u16(0);
	u32(2);
	entry('RGB ', [1, 0, 0.5]);
	entry('Gray', [0.5]);
	return new Uint8Array(part).buffer;
}

describe('Palette', () => {
	it('reads palettes: Adobe .ase, GIMP .gpl, and text with hex codes', () => {
		expect(readAse(aseFile())).toEqual(['#ff0080', '#808080']);
		expect(readPaletteText('GIMP Palette\nName: Sea\n#\n  0 128 255\tBlue\n255 255 255 White\n')).toEqual(['#0080ff', '#ffffff']);
		expect(readPaletteText('ff5733-c70039-900c3f')).toEqual(['#ff5733', '#c70039', '#900c3f']);
		expect(readPaletteText('a { color: #ABC; } width: 123456px; ["#2f5fd0"]')).toEqual(['#aabbcc', '#2f5fd0']);
	});

	it('remembers the last twelve colors, newest first', () => {
		for (let index = 1; index <= 14; index++) rememberColor(`#0000${index.toString(16).padStart(2, '0')}`);
		expect(recentColorList()).toHaveLength(12);
		expect(recentColorList()[0]).toBe('#00000e');
	});

	const history = (stepList: { undo(): void }[]) => ({ history: { record: (_key: string, undo: () => void) => void stepList.push({ undo }), step: () => true, can: () => true } }) as never;
	const context = { extension: () => undefined } as never;

	it('is one panel: theme colors, a palette, recent colors, any color by its code, and No color', () => {
		rememberColor('#123456');
		const access = createPaletteAccess(history([]));
		const pickList: (string | undefined)[] = [];
		const open = (option: Partial<Parameters<typeof openPicker>[2]> = {}) => openPicker(context, access, { x: 10, y: 10, onPick: (color) => pickList.push(color), ...option });
		open({ current: 'Accent' });
		const swatchList = [...document.querySelectorAll<HTMLElement>('.oi-palette-swatch')];
		// (none of yours: the theme's own, here without Ink the text's and its named ones)
		expect(swatchList).toHaveLength(themeColorList.length + (themeColorList.length + 1) + 1);
		expect(document.querySelector('[data-color="Accent"]')!.getAttribute('aria-pressed')).toBe('true');
		document.querySelector<HTMLElement>('[data-color="Danger"]')!.click();
		expect(pickList).toEqual(['Danger']);
		expect(document.querySelector('.oi-palette')).toBeNull();
		// a typed code: checked, then given back lowercase and remembered (an rgb() reads too, where the browser says so)
		open();
		const hex = document.querySelector<HTMLInputElement>('.oi-palette-hex')!;
		hex.value = 'nope';
		hex.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(hex.getAttribute('aria-invalid')).toBe('true');
		hex.value = '#1E88E5';
		hex.dispatchEvent(new Event('input', { bubbles: true }));
		hex.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(pickList.at(-1)).toBe('#1e88e5');
		expect(recentColorList()[0]).toBe('#1e88e5');
		// No color, and Esc closes without a choice
		open();
		document.querySelector<HTMLElement>('.oi-palette-none')!.click();
		expect(pickList.at(-1)).toBeUndefined();
		expect(pickList).toHaveLength(3);
		open();
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(document.querySelector('.oi-palette')).toBeNull();
		expect(pickList).toHaveLength(3);
	});

	it('the field: its color as a code, hue kept, any CSS color read', () => {
		expect(fromHsv(toHsv('#4760e1'))).toBe('#4760e1');
		expect(toHsv('#ff0000')).toEqual({ hue: 0, strong: 1, value: 1 });
		expect(readColor('#ABC')).toBe('#aabbcc');
		expect(readColor('')).toBeUndefined();
	});

	it('switches palettes, adds the field’s color, and changes one in Edit, a step each', () => {
		writePaletteState({ current: 'Mine', list: [{ name: 'Mine', colorList: ['#111111'] }, { name: 'Other', colorList: ['#222222'] }] });
		const stepList: { undo(): void }[] = [];
		const access = createPaletteAccess(history(stepList));
		openPicker(context, access, { x: 10, y: 10, onPick: () => undefined });
		const hex = document.querySelector<HTMLInputElement>('.oi-palette-hex')!;
		hex.value = '#abcdef';
		hex.dispatchEvent(new Event('input', { bubbles: true }));
		document.querySelector<HTMLElement>('[data-do="Add"]')!.click();
		expect(readPaletteState().list[0]!.colorList).toEqual(['#111111', '#abcdef']);
		document.querySelector<HTMLElement>('[data-do="List"]')!.click();
		document.querySelector<HTMLElement>('.oi-palette-item[data-name="Other"]')!.click();
		expect(readPaletteState().current).toBe('Other');
		// Edit, then a click on a color: the field changes it (a click uses one no longer)
		document.querySelector<HTMLElement>('[data-do="Edit"]')!.click();
		expect(document.querySelector('.oi-palette-grid [data-color="#222222"] [data-take]')).not.toBeNull();
		document.querySelector<HTMLElement>('.oi-palette-grid [data-color="#222222"]')!.click();
		expect(document.querySelector('.oi-palette')).not.toBeNull();
		const field = document.querySelector<HTMLInputElement>('.oi-palette-hex')!;
		expect(field.value).toBe('#222222');
		field.value = '#333333';
		field.dispatchEvent(new Event('change', { bubbles: true }));
		expect(access.list()[1]!.colorList).toEqual(['#333333']);
		stepList.at(-1)!.undo();
		expect(access.list()[1]!.colorList).toEqual(['#222222']);
		// renamed from the list
		document.querySelector<HTMLElement>('[data-do="List"]')!.click();
		document.querySelector<HTMLElement>('[data-do="Rename"]')!.click();
		const name = document.querySelector<HTMLInputElement>('.oi-palette-name')!;
		name.value = 'Mine';
		name.dispatchEvent(new Event('change', { bubbles: true }));
		expect(access.list().map((item) => item.name)).toEqual(['Mine', 'Mine 2']);
	});

	it('for the pens: the theme’s colors, changed, become a palette of yours; in Setting several are taken away at once', () => {
		writePaletteState({ current: 'Mine', list: [{ name: 'Mine', colorList: ['#111111'] }] });
		const stepList: { undo(): void }[] = [];
		const access = createPaletteAccess(history(stepList));
		const renamed: unknown[] = [];
		document.addEventListener(paletteChangeEvent, (event) => (event as CustomEvent).detail && renamed.push((event as CustomEvent).detail));
		let used = '';
		const pickList: (string | undefined)[] = [];
		openPicker(context, access, { x: 10, y: 10, title: 'Pens', palette: { theme: () => ({ name: 'Folio', colorList: ['Text', '#aa0000', '#00aa00', '#0000aa'] }), token: 'Ink.Pen', used, onUse: (name) => void (used = name) }, onPick: (color) => pickList.push(color) });
		const chip = (color: string): HTMLElement => document.querySelector<HTMLElement>(`.oi-palette-grid [data-color="${color}"]`)!;
		// a right click: Edit, × on each
		chip('#aa0000').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		chip('#aa0000').querySelector<HTMLElement>('[data-take]')!.click();
		expect(used).toBe('Folio');
		expect(access.list()).toEqual([{ name: 'Mine', colorList: ['#111111'] }, { name: 'Folio', colorList: ['Text', '#00aa00', '#0000aa'] }]);
		stepList[0]!.undo();
		expect(access.list().map((item) => item.name)).toEqual(['Mine']);
		// (what was used is gone: the theme's are shown)
		expect(document.querySelector('.oi-palette-item[data-name=""]')!.getAttribute('aria-pressed')).toBe('true');
		// a click uses a color, the panel open; the field changes it, and what draws takes it
		chip('#00aa00').click();
		expect(pickList).toEqual(['#00aa00']);
		expect(chip('#00aa00').getAttribute('aria-pressed')).toBe('true');
		const hex = document.querySelector<HTMLInputElement>('.oi-palette-hex')!;
		expect(hex.value).toBe('#00aa00');
		hex.value = '#00bb00';
		hex.dispatchEvent(new Event('change', { bubbles: true }));
		expect(access.list().at(-1)).toEqual({ name: 'Folio', colorList: ['Text', '#aa0000', '#00bb00', '#0000aa'] });
		expect(pickList.at(-1)).toBe('#00bb00');
		// Esc: the color let go, Edit left, then closed
		for (let step = 0; step < 3; step++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(document.querySelector('.oi-palette')).toBeNull();
		// Setting: a click picks, Shift all between, Remove takes them away together; named anew there
		writePaletteState({ current: 'Many', list: [{ name: 'Many', colorList: ['#000001', '#000002', '#000003', '#000004'] }] });
		const element = document.createElement('div');
		document.body.append(element);
		const panel = mountPanel(element, context, access, undefined, () => undefined);
		element.querySelector<HTMLElement>('[data-color="#000002"]')!.click();
		element.querySelector<HTMLElement>('[data-color="#000004"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
		element.querySelector<HTMLElement>('[data-do="Remove"]')!.click();
		expect(access.list()[0]!.colorList).toEqual(['#000001']);
		const name = element.querySelector<HTMLInputElement>('.oi-palette-name')!;
		name.value = 'Few';
		name.dispatchEvent(new Event('change', { bubbles: true }));
		expect(renamed.at(-1)).toEqual({ from: 'Many', to: 'Few' });
		panel.destroy();
	});

	it('lists every theme’s colors, this one’s first, none of yours needed; another theme’s chosen, and changed into a palette of yours', () => {
		writePaletteState({ current: '', list: [] });
		const access = createPaletteAccess(history([]));
		const themed = {
			extension: () => undefined,
			theme: () => ({ name: 'Folio', mode: 'Light', token: {} }),
			themeList: () => [
				{ name: 'Folio', token: { 'Ink.Pen': '#111111, #222222' } },
				{ name: 'Desk', token: { 'Ink.Pen': '#333333, #444444' } },
				{ name: 'MyDesk', base: 'Desk', token: {} },
			],
		} as never;
		const element = document.createElement('div');
		document.body.append(element);
		const panel = mountPanel(element, themed, access, undefined, () => undefined);
		expect(element.querySelector('.oi-palette-item[data-name=""]')!.getAttribute('aria-pressed')).toBe('true');
		// (this theme once, and a theme with the same colors as its base not again)
		expect([...element.querySelectorAll<HTMLElement>('.oi-palette-item')].map((item) => item.dataset.name)).toEqual(['', 'Theme:Desk']);
		element.querySelector<HTMLElement>('.oi-palette-item[data-name="Theme:Desk"]')!.click();
		expect(readPaletteState().current).toBe('Theme:Desk');
		expect([...element.querySelectorAll<HTMLElement>('.oi-palette-grid > [data-color]')].map((chip) => chip.dataset.color)).toEqual(['#333333', '#444444']);
		element.querySelector<HTMLElement>('[data-color="#333333"]')!.click();
		const hex = element.querySelector<HTMLInputElement>('.oi-palette-hex')!;
		hex.value = '#555555';
		hex.dispatchEvent(new Event('change', { bubbles: true }));
		expect(access.list()).toEqual([{ name: 'Desk', colorList: ['#555555', '#444444'] }]);
		expect(readPaletteState().current).toBe('Desk');
		panel.destroy();
	});

	it('changes a list kept elsewhere in place (a theme’s pens): a click, the field; a palette chosen gives its colors', () => {
		writePaletteState({ current: 'Mine', list: [{ name: 'Mine', colorList: ['#111111', '#222222'] }] });
		const access = createPaletteAccess(history([]));
		let list = ['#aa0000', '#00aa00'];
		const element = document.createElement('div');
		document.body.append(element);
		const panel = mountPanel(element, context, access, undefined, () => undefined, { name: 'Folio', colorList: () => list, write: (next) => void (list = next) });
		expect(element.querySelector('.oi-palette-now')!.textContent).toContain('Folio');
		element.querySelector<HTMLElement>('[data-color="#00aa00"]')!.click();
		const hex = element.querySelector<HTMLInputElement>('.oi-palette-hex')!;
		hex.value = '#0000aa';
		hex.dispatchEvent(new Event('change', { bubbles: true }));
		expect(list).toEqual(['#aa0000', '#0000aa']);
		element.querySelector<HTMLElement>('.oi-palette-item[data-name="Mine"]')!.click();
		expect(list).toEqual(['#111111', '#222222']);
		element.querySelector<HTMLElement>('[data-do="Keep"]')!.click();
		expect(access.list().map((item) => item.name)).toEqual(['Mine', 'Folio']);
		panel.destroy();
	});
});

describe('gradients', () => {
	it('Setting has yours: a ready one kept as yours, named anew, deleted', () => {
		const element = document.createElement('div');
		document.body.append(element);
		const stop = mountGradientList(element, () => undefined);
		element.querySelector<HTMLElement>('[data-ready="0"]')!.click();
		expect(readSavedGradient().map((item) => item.name)).toEqual(['Viridis']);
		const name = element.querySelector<HTMLInputElement>('[data-rename="0"]')!;
		name.value = 'Mine';
		name.dispatchEvent(new Event('change', { bubbles: true }));
		expect(readSavedGradient()[0]!.name).toBe('Mine');
		element.querySelector<HTMLElement>('[data-forget="0"]')!.click();
		expect(readSavedGradient()).toEqual([]);
		stop();
	});

	it('reads and writes stops at their places: even ones as plain colors', () => {
		expect(readGradient(['Blue', 'Red'])).toEqual([{ color: 'Blue', at: 0 }, { color: 'Red', at: 1 }]);
		expect(readGradient(['Blue', 'Teal 25%', 'Gold', 'Red'])).toEqual([{ color: 'Blue', at: 0 }, { color: 'Teal', at: 0.25 }, { color: 'Gold', at: 0.625 }, { color: 'Red', at: 1 }]);
		expect(readGradient(['Red 100%', 'Blue 0%']).map((stop) => stop.color)).toEqual(['Blue', 'Red']);
		expect(writeGradient([{ color: 'Blue', at: 0 }, { color: 'Gold', at: 0.5 }, { color: 'Red', at: 1 }])).toEqual(['Blue', 'Gold', 'Red']);
		expect(writeGradient([{ color: '#440154', at: 0 }, { color: 'Teal', at: 0.4 }, { color: 'Red', at: 1 }])).toEqual(['#440154 0%', 'Teal 40%', 'Red 100%']);
	});

	it('imports gradients from GIMP, SVG, CSS, and hex codes', () => {
		const ggr = 'GIMP Gradient\nName: Sunset\n2\n0.000000 0.250000 0.500000 1.000000 0.000000 0.000000 1.000000 1.000000 0.500000 0.000000 1.000000 0 0\n0.500000 0.750000 1.000000 1.000000 0.500000 0.000000 1.000000 1.000000 1.000000 0.000000 1.000000 0 0\n';
		expect(readGradientFile('sun.ggr', ggr)).toEqual([{ name: 'Sunset', stopList: ['#ff0000', '#ff8000', '#ffff00'] }]);
		const svg = '<svg><defs><linearGradient id="Sea"><stop offset="0" stop-color="#001f3f"/><stop offset="30%" stop-color="#0074d9"/><stop offset="1" style="stop-color:#7fdbff"/></linearGradient></defs></svg>';
		expect(readGradientFile('sea.svg', svg)).toEqual([{ name: 'Sea', stopList: ['#001f3f 0%', '#0074d9 30%', '#7fdbff 100%'] }]);
		expect(readGradientFile('a.css', '.x { background: linear-gradient(to right, #000 0%, rgb(255, 0, 0) 50%, #fff); }')).toEqual([{ name: 'a', stopList: ['#000', 'rgb(255, 0, 0)', '#fff'] }]);
		expect(readGradientFile('hex.txt', '#111111 #222222\n#333333, #444444, #555555\n')).toEqual([
			{ name: 'hex 1', stopList: ['#111111', '#222222'] },
			{ name: 'hex 2', stopList: ['#333333', '#444444', '#555555'] },
		]);
		expect(readGradientFile('none.txt', 'nothing here')).toEqual([]);
	});

	it('edits as it goes: a color changed in its own field, a place typed, Ctrl+Z and Ctrl+Shift+Z, Save, Esc puts it back', () => {
		const picker = createGradientPicker();
		const changeList: (string[] | undefined)[] = [];
		const pickList: (string[] | undefined)[] = [];
		picker.open({ x: 0, y: 0, current: ['Blue', 'Red'], onChange: (list) => void changeList.push(list), onPick: (list) => void pickList.push(list) });
		const menu = document.querySelector<HTMLElement>('.oi-gradient')!;
		// the second color, chosen: the field under the bar changes it (no other window); its place typed
		menu.querySelector<HTMLElement>('.oi-gradient-track [data-stop="1"]')!.click();
		expect(menu.querySelector('[data-handle="1"]')!.getAttribute('aria-current')).toBe('true');
		expect(document.querySelectorAll('.oi-palette')).toHaveLength(1);
		const hex = menu.querySelector<HTMLInputElement>('.oi-palette-hex')!;
		hex.value = '#ffd700';
		hex.dispatchEvent(new Event('change', { bubbles: true }));
		expect(changeList.at(-1)).toEqual(['Blue', '#ffd700']);
		const place = menu.querySelector<HTMLInputElement>('[data-field="place"]')!;
		place.value = '60';
		place.dispatchEvent(new Event('change', { bubbles: true }));
		expect(changeList.at(-1)).toEqual(['Blue 0%', '#ffd700 60%']);
		expect(menu.querySelector('[aria-current="true"] .oi-gradient-pct')!.textContent).toBe('60%');
		// Ctrl+Z steps back, Ctrl+Shift+Z forward
		const key = (name: string, shift = false): void => void menu.dispatchEvent(new KeyboardEvent('keydown', { key: name, ctrlKey: true, shiftKey: shift, bubbles: true, cancelable: true }));
		key('z');
		expect(changeList.at(-1)).toEqual(['Blue', '#ffd700']);
		key('z');
		expect(changeList.at(-1)).toEqual(['Blue', 'Red']);
		key('Z', true);
		key('Z', true);
		expect(changeList.at(-1)).toEqual(['Blue 0%', '#ffd700 60%']);
		// kept to use again
		menu.querySelector<HTMLElement>('[data-action="Save"]')!.click();
		expect(readSavedGradient()).toEqual([{ name: 'My gradient', stopList: ['Blue 0%', '#ffd700 60%'] }]);
		// Esc puts back what was there
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		expect(document.querySelector('.oi-gradient')).toBeNull();
		expect(changeList.at(-1)).toEqual(['Blue', 'Red']);
		expect(pickList).toEqual([]);
	});
});
