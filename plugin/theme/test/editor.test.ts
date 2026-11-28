// @vitest-environment happy-dom
import type { ColorPicker, GradientPicker, HostContext, ThemeDefinition } from '@octaether/core-sdk';
import { colorPickerExtension, gradientPickerExtension } from '@octaether/core-sdk';
import { afterEach, describe, expect, it } from 'vitest';
import { forgetEditorView, mountThemeEditor } from '../src/editor';
import type { Library } from '../src/index';

afterEach(() => {
	document.body.innerHTML = '';
});

let count = 0;

/** An editor on a theme of yours, with a color menu that answers with `answer` (outside the editor, as the Palette's is). Each gets its own theme unless `name` is given (the editor remembers where it was by theme). */
function mountEditor(
	option: {
		part?: string;
		block?: string;
		answer?: string;
		name?: string;
		start?: ThemeDefinition;
		history?: HostContext['history'];
		themeList?: ThemeDefinition[];
		builtIn?: ThemeDefinition;
		statusItemList?: { id: string; title: string; on: boolean }[];
		slot?: Record<string, (host: HTMLElement) => void>;
	} = {},
) {
	const name = option.builtIn?.name ?? option.name ?? `MyTheme${++count}`;
	let theme: ThemeDefinition = option.start ?? { name, mode: 'Light', base: 'Classic', token: {}, color: { Light: {}, Dark: {} } };
	/** The themes of yours there are: none at first when the editor opens on a built-in one. */
	const ownSet = new Set(option.builtIn ? [] : [name]);
	const openList: { title?: string; x: number; y: number }[] = [];
	const applyList: { name: string; history: boolean | undefined }[] = [];
	let modeNow: 'Light' | 'Dark' = 'Light';
	const picker: ColorPicker = {
		open(request) {
			openList.push({ title: request.title, x: request.x, y: request.y });
			// the menu sits outside the editor: a press there, then the pick
			const menu = document.createElement('div');
			document.body.append(menu);
			menu.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
			request.onPick(option.answer ?? '#123456');
			menu.remove();
		},
	} as ColorPicker;
	// the gradient picker answers with three colors, one of them the theme's Accent and one at its own place
	const gradientPicker = {
		open(request: { title?: string; x: number; y: number; onPick(list: string[] | undefined): void }) {
			openList.push({ title: request.title, x: request.x, y: request.y });
			request.onPick(['#112233', '#445566 40%', 'Accent']);
		},
	} as unknown as GradientPicker;
	const library = {
		ownTheme: (asked: string) => (ownSet.has(asked) ? theme : undefined),
		isOwn: (asked: string) => ownSet.has(asked),
		whereOf: () => 'Device',
		preview: (next: ThemeDefinition) => void (ownSet.add(next.name), (theme = next)),
		save: async (next: ThemeDefinition) => void (ownSet.add(next.name), (theme = next)),
		remove: async (gone: string) => void ownSet.delete(gone),
		format: () => '',
		ownList: () => [theme.name],
		order: () => undefined,
	} as unknown as Library;
	const context = {
		theme: () => ({ name: theme.name, mode: modeNow, token: {} }),
		applyTheme: (applied: string, how?: { history?: boolean }) => {
			applyList.push({ name: applied, history: how?.history });
			if (applied === 'Light' || applied === 'Dark') modeNow = applied;
		},
		themeList: () => [...(option.themeList ?? []), ...(option.builtIn ? [option.builtIn] : [])],
		extension: (extension: string) => (extension === colorPickerExtension ? picker : extension === gradientPickerExtension ? gradientPicker : undefined),
		...(option.history ? { history: option.history } : {}),
	} as unknown as HostContext;
	forgetEditorView();
	const container = document.createElement('div');
	document.body.append(container);
	const mount = (more: { part?: string; block?: string } = {}): void =>
		mountThemeEditor(container, {
			library,
			context,
			name,
			onChange: () => undefined,
			...(more.part ? { part: more.part } : {}),
			...(more.block ? { block: more.block } : {}),
			...(option.statusItemList ? { statusItemList: option.statusItemList } : {}),
			...(option.slot ? { slot: option.slot } : {}),
			blockGroupList: [
				{
					module: 'Plot',
					sample: '<svg><rect data-token="Plot.Grid"/><rect data-token="Plot.Color1"/></svg>',
					tokenList: [
						{ token: 'Plot.Grid', title: 'Grid', Light: '#dddddd', Dark: '#333333' },
						{ token: 'Plot.Color1', title: 'Color 1', Light: '#8a6a1c', Dark: '#d4a84b' },
						{ token: 'Plot.Gradient', title: 'Gradient', Light: 'var(--oi-color-gradient)', Dark: 'var(--oi-color-gradient)' },
						{ token: 'Plot.DotRadius', title: 'Dot and legend key', Light: 'var(--oi-radius-inline)', Dark: 'var(--oi-radius-inline)' },
					],
				},
				{ module: 'Table', sample: '<svg><rect data-token="Table.Stripe"/></svg>', tokenList: [{ token: 'Table.Stripe', title: 'Every other row', Light: 'transparent', Dark: 'transparent' }] },
				{ module: 'Chart', tokenList: [{ token: 'Chart.Ink', Light: '#111111', Dark: '#eeeeee' }] },
			],
		});
	mount({ ...(option.part ? { part: option.part } : {}), ...(option.block ? { block: option.block } : {}) });
	const key = (shift = false): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: shift, bubbles: true }));
	return { container, openList, applyList, mount, key, theme: () => theme, mode: () => modeNow, isOwn: (asked: string) => ownSet.has(asked) };
}

/** The app's history as the editor sees it: steps taken back and made again in order. */
function historyOf() {
	const undoList: { key: string; undo(): void; redo(): void }[] = [];
	const redoList: { key: string; undo(): void; redo(): void }[] = [];
	return {
		undoList,
		record: (key: string, undo: () => void, redo: () => void) => {
			undoList.push({ key, undo, redo });
			redoList.length = 0;
		},
		step: (kind: 'Undo' | 'Redo') => {
			const step = (kind === 'Undo' ? undoList : redoList).pop();
			if (!step) return false;
			(kind === 'Undo' ? step.undo : step.redo)();
			(kind === 'Undo' ? redoList : undoList).push(step);
			return true;
		},
		can: (kind: 'Undo' | 'Redo') => (kind === 'Undo' ? undoList : redoList).length > 0,
	};
}

describe('the theme editor', () => {
	it('names its parts in the singular', () => {
		const { container } = mountEditor();
		expect([...container.querySelectorAll<HTMLElement>('.theme-editor-nav [data-part]')].map((button) => button.dataset.part)).toEqual(['Layout', 'Surface', 'Color', 'Type', 'Shape', 'Block']);
	});

	it('puts each layer in a row: its color, then, over a wallpaper, how see-through it is and how much it frosts', () => {
		const { container, theme } = mountEditor({ part: 'Surface' });
		const rowList = (): (string | null)[] => [...container.querySelectorAll('.theme-glass-part b')].map((item) => item.textContent);
		// with no wallpaper: the colors, and the sliders there but not to be moved
		expect(rowList()).toEqual(['Wallpaper', 'Window', 'Sidebar', 'Page', 'Card', 'Block']);
		for (const token of ['Color.Chrome', 'Color.Sidebar', 'Color.Page', 'Color.Card']) expect(container.querySelector(`.theme-glass-grid [data-color="${token}"]`)).not.toBeNull();
		expect(container.querySelector<HTMLInputElement>('[data-glass="Glass.Sidebar"]')!.disabled).toBe(true);
		expect(container.querySelector('[data-token="Glass.Style"]')).toBeNull();
		// a block's colors are its kind's own: the way to them
		expect(container.querySelector('.theme-glass-grid [data-part="Block"]')).not.toBeNull();
		container.querySelector<HTMLElement>('[data-wallpaper][data-value="Ocean"]')!.click();
		expect(container.querySelector<HTMLInputElement>('[data-glass="Glass.Sidebar"]')!.disabled).toBe(false);
		// the wallpaper's own blur first, then each layer; then the text's shadow, its color and size in one row
		expect(rowList()).toEqual(['Wallpaper', 'Window', 'Sidebar', 'Page', 'Card', 'Block', 'Text shadow']);
		// liquid glass adds how deep its edge looks and how far it floats
		container.querySelector<HTMLElement>('[data-token="Glass.Style"][data-value="Liquid"]')!.click();
		expect(rowList()).toContain('Lens');
		expect(container.querySelector<HTMLInputElement>('[data-glass="Glass.Depth"]')!.value).toBe('50');
		// the sidebar lets the wallpaper through on its own, as the frame does
		expect(theme().token['Glass.Sidebar']).toBe('62%');
		const blur = container.querySelector<HTMLInputElement>('[data-glass="Glass.SidebarBlur"]')!;
		blur.value = '14';
		blur.dispatchEvent(new Event('input', { bubbles: true }));
		expect(theme().token['Glass.SidebarBlur']).toBe('14px');
		expect(theme().token['Glass.PageBlur']).toBeUndefined();
		expect(container.querySelector('[data-glass="Glass.Blur"]')!.getAttribute('aria-label')).toBe('Wallpaper blur');
	});

	it('takes another theme’s backdrop in one step, keeps its own layout and colors, and None takes it out', () => {
		const glassy: ThemeDefinition = { name: 'Glassy', mode: 'Light', token: { 'Glass.Style': 'Liquid', 'Glass.Frame': '34%' }, color: { Light: { 'Wallpaper.Gradient': 'linear-gradient(#ffeedd, #ddeeff)' }, Dark: { 'Wallpaper.Gradient': '#112233' } } };
		const child: ThemeDefinition = { name: 'Child', mode: 'Light', base: 'Glassy', token: { 'Glass.PageBlur': '16px' }, color: { Light: {}, Dark: {} } };
		const plain: ThemeDefinition = { name: 'Plain', mode: 'Light', token: {}, color: { Light: {}, Dark: {} } };
		const name = `MyTheme${++count}`;
		const start: ThemeDefinition = { name, mode: 'Light', base: 'Classic', layout: { Sidebar: 'Left' }, token: { 'Font.Body': 'Georgia, serif', 'Glass.Blur': '9px' }, color: { Light: { 'Color.Page': '#fafafa' }, Dark: {} } };
		const { container, theme, key } = mountEditor({ name, part: 'Surface', start, themeList: [glassy, child, plain] });
		const select = container.querySelector<HTMLSelectElement>('[data-backdrop-from]')!;
		// the themes with a wallpaper, its own base's too
		expect([...select.options].map((item) => item.value)).toEqual(['', 'Glassy', 'Child']);
		select.value = 'Child';
		select.dispatchEvent(new Event('change', { bubbles: true }));
		expect(theme().token).toMatchObject({ 'Glass.Style': 'Liquid', 'Glass.Frame': '34%', 'Glass.PageBlur': '16px', 'Font.Body': 'Georgia, serif' });
		// its own glass gone where the other has none
		expect(theme().token['Glass.Blur']).toBeUndefined();
		expect(theme().color?.Light).toEqual({ 'Color.Page': '#fafafa', 'Wallpaper.Gradient': 'linear-gradient(#ffeedd, #ddeeff)' });
		expect(theme().color?.Dark?.['Wallpaper.Gradient']).toBe('#112233');
		expect(theme().layout).toEqual({ Sidebar: 'Left' });
		key();
		expect(theme().token['Glass.Style']).toBeUndefined();
		// (the editor drawn again: its menu is a new one)
		const again = container.querySelector<HTMLSelectElement>('[data-backdrop-from]')!;
		again.value = 'Glassy';
		again.dispatchEvent(new Event('change', { bubbles: true }));
		expect(theme().token['Glass.Frame']).toBe('34%');
		const none = container.querySelector<HTMLSelectElement>('[data-backdrop-from]')!;
		none.value = 'None';
		none.dispatchEvent(new Event('change', { bubbles: true }));
		expect(theme().color?.Light?.['Wallpaper.Gradient']).toBe('none');
		expect(Object.keys(theme().token).filter((token) => token.startsWith('Glass.'))).toEqual([]);
	});

	it('gives each kind of text a font for each script, a cell each, and a script’s fonts by their own names', () => {
		const { container, theme } = mountEditor({ part: 'Type' });
		const cellList = [...container.querySelectorAll<HTMLElement>('.theme-type-grid [data-font-open]')].map((cell) => cell.dataset.fontOpen);
		expect(cellList).toEqual(['Font.Body', 'Font.Chinese.Body', 'Font.Heading', 'Font.Chinese.Heading', 'Font.UI', 'Font.Chinese.UI', 'Font.Code', 'Font.Chinese.Code']);
		container.querySelector<HTMLElement>('[data-font-open="Font.Chinese.Heading"]')!.click();
		const nameList = [...container.querySelectorAll('.theme-font-card.script b')].map((item) => item.textContent);
		// Chinese faces by their own names, none Auto: a theme has its own, as for Latin
		expect(nameList.slice(0, 3)).toEqual(['苹方', '微软雅黑', '等线']);
		expect(nameList).not.toContain('Auto');
		[...container.querySelectorAll<HTMLElement>('.theme-font-card.script')].find((card) => card.querySelector('b')!.textContent === '楷体')!.click();
		// only the headings' Chinese: their Latin font and the text's Chinese stay as they were
		expect(theme().token['Font.Chinese.Heading']).toContain('Kaiti SC');
		expect(theme().token['Font.Chinese.Body']).toBeUndefined();
		expect(theme().token['Font.Heading']).toBeUndefined();
		expect(container.querySelector('[data-font-open="Font.Chinese.Heading"] b')!.textContent).toBe('楷体');
		// another face: the cell says which
		[...container.querySelectorAll<HTMLElement>('.theme-font-card.script')][1]!.click();
		expect(theme().token['Font.Chinese.Heading']).toContain('Microsoft YaHei');
		expect(container.querySelector('[data-font-open="Font.Chinese.Heading"] b')!.textContent).toBe('微软雅黑');
	});

	it('starts the colors from one: a background tints every layer in light and dark, in one step', () => {
		const { container, theme, key } = mountEditor({ part: 'Color', answer: '#2f6f9f' });
		container.querySelector<HTMLElement>('[data-seed="Background"]')!.click();
		const light = theme().color?.Light ?? {};
		const dark = theme().color?.Dark ?? {};
		for (const token of ['Color.Page', 'Color.Chrome', 'Color.Background', 'Color.Border']) expect(light[token]).toMatch(/^#[0-9a-f]{6}$/);
		expect(light['Color.Page']).not.toBe(dark['Color.Page']);
		container.querySelector<HTMLElement>('[data-seed="Accent"]')!.click();
		expect(theme().color?.Dark?.['Color.Accent']).toBe('#2f6f9f');
		key();
		key();
		expect(theme().color?.Light?.['Color.Page']).toBeUndefined();
	});

	it('picks a wallpaper for both modes, lets the frame show it, and takes it away again in one step', () => {
		const { container, theme, key } = mountEditor({ part: 'Surface' });
		// with no wallpaper, nothing to see through yet
		expect(container.querySelector('[data-token="Glass.Frame"]')).toBeNull();
		container.querySelector<HTMLElement>('[data-wallpaper][data-value="Sage"]')!.click();
		expect(theme().color?.Light?.['Wallpaper.Gradient']).toContain('gradient');
		expect(theme().color?.Dark?.['Wallpaper.Gradient']).toContain('gradient');
		expect(theme().color?.Light?.['Wallpaper.Gradient']).not.toBe(theme().color?.Dark?.['Wallpaper.Gradient']);
		// a wallpaper behind a solid frame would not show: it turns frosted
		expect(theme().token['Glass.Frame']).toBe('62%');
		// Frame and Page on one scale: how much you see through them
		const page = container.querySelector<HTMLInputElement>('[data-glass="Glass.Page"]')!;
		expect(container.querySelector<HTMLInputElement>('[data-glass="Glass.Frame"]')!.value).toBe('38');
		page.value = '16';
		page.dispatchEvent(new Event('input', { bubbles: true }));
		expect(theme().token['Glass.Page']).toBe('84%');
		expect(page.nextElementSibling!.textContent).toBe('16%');
		key();
		key();
		expect(theme().color?.Light?.['Wallpaper.Gradient']).toBeUndefined();
		expect(theme().token['Glass.Frame']).toBeUndefined();
		// a picture of the theme's: None takes it out
		const name = `MyTheme${++count}`;
		const own = mountEditor({ name, part: 'Surface', start: { name, mode: 'Light', token: {}, color: { Light: {}, Dark: {} }, wallpaper: { Light: 'UklGRgAAAABXRUJQ' } } });
		expect(own.container.querySelector('[data-wallpaper][data-value="Picture"]')!.getAttribute('aria-pressed')).toBe('true');
		own.container.querySelector<HTMLElement>('[data-wallpaper-remove]')!.click();
		expect(own.theme().wallpaper).toBeUndefined();
	});

	it('groups the colors by what they are for, each saying where it shows, with Red, Green, and Orange', () => {
		const { container } = mountEditor({ part: 'Color' });
		expect([...container.querySelectorAll('.theme-editor-group')].map((heading) => heading.textContent)).toEqual(['Start from one color', 'Control', 'Text', 'Accent', 'Signal', 'Link and cursor', 'Gradient', 'Pointer']);
		// the layers' colors are in the Surface part
		expect(container.querySelector('[data-color="Color.Page"]')).toBeNull();
		const field = container.querySelector('[data-color="Color.Surface1"]')!;
		expect(field.querySelector('b')!.textContent).toBe('Field');
		expect(field.querySelector('span')!.textContent).toBe('Inputs, keys, quiet buttons');
		for (const token of ['Color.Danger', 'Color.Success', 'Color.Warning']) expect(container.querySelector(`[data-color="${token}"]`)).not.toBeNull();
	});

	it('keeps how the pointer shows where a click lands in the theme: the character, a caret bar, or nothing', () => {
		const { container, theme } = mountEditor({ part: 'Color' });
		expect([...container.querySelectorAll<HTMLElement>('[data-token="Hover.Style"]')].map((chip) => chip.dataset.value)).toEqual(['Character', 'Caret', 'None']);
		container.querySelector<HTMLElement>('[data-token="Hover.Style"][data-value="Caret"]')!.click();
		expect(theme().token['Hover.Style']).toBe('Caret');
		container.querySelector<HTMLElement>('[data-color="Color.Hover"]')!.click();
		expect(theme().color?.Light?.['Color.Hover']).toBe('#123456');
	});

	it('takes back a color picked in the color menu with Ctrl+Z, though the menu is outside the editor', () => {
		const { container, theme, key } = mountEditor({ part: 'Color' });
		container.querySelector<HTMLElement>('[data-color="Color.Accent"]')!.click();
		expect(theme().color?.Light?.['Color.Accent']).toBe('#123456');
		key();
		expect(theme().color?.Light?.['Color.Accent']).toBeUndefined();
		// and Ctrl+Shift+Z makes it again
		key(true);
		expect(theme().color?.Light?.['Color.Accent']).toBe('#123456');
	});

	it('names each kind of corner with where it shows, sets all of them at once, and rounds a tag fully at the end', () => {
		const { container, theme, key } = mountEditor({ part: 'Shape' });
		const rowList = [...container.querySelectorAll<HTMLElement>('.theme-corner')];
		expect(rowList.map((row) => row.dataset.corner)).toEqual(['Inline', 'Control', 'Highlight', 'Block', 'Card', 'Menu', 'Window', 'Tag']);
		for (const row of rowList) {
			expect(row.querySelector('small')!.textContent!.length).toBeGreaterThan(10);
			expect(row.querySelector('.theme-corner-picture')!.children.length).toBeGreaterThan(0);
		}
		// one look for every corner: one step back with Ctrl+Z
		container.querySelector<HTMLElement>('[data-corner-preset][data-value="Square"]')!.click();
		expect(Object.entries(theme().token).filter(([token]) => token.startsWith('Radius.')).map(([, value]) => value)).toEqual(Array(8).fill('0px'));
		key();
		expect(theme().token['Radius.Card']).toBeUndefined();
		// one kind alone; a tag's last step is round
		const slide = (kind: string, value: string): void => {
			const input = container.querySelector<HTMLInputElement>(`[data-radius="Radius.${kind}"]`)!;
			input.value = value;
			input.dispatchEvent(new Event('input', { bubbles: true }));
		};
		slide('Card', '16');
		expect(theme().token['Radius.Card']).toBe('16px');
		slide('Tag', '17');
		expect(theme().token['Radius.Tag']).toBe('999px');
		expect(container.querySelector('[data-radius="Radius.Tag"] + output')!.textContent).toBe('Round');
	});

	it('puts each change in the app’s history, so the page’s Ctrl+Z takes it back even with the editor closed', () => {
		const undoList: { undo(): void; redo(): void }[] = [];
		const redoList: { undo(): void; redo(): void }[] = [];
		const history = {
			record: (_key: string, undo: () => void, redo: () => void) => {
				undoList.push({ undo, redo });
				redoList.length = 0;
			},
			step: (kind: 'Undo' | 'Redo') => {
				const step = (kind === 'Undo' ? undoList : redoList).pop();
				if (!step) return false;
				(kind === 'Undo' ? step.undo : step.redo)();
				(kind === 'Undo' ? redoList : undoList).push(step);
				return true;
			},
			can: (kind: 'Undo' | 'Redo') => (kind === 'Undo' ? undoList : redoList).length > 0,
		};
		const { container, theme } = mountEditor({ part: 'Color', history });
		container.querySelector<HTMLElement>('[data-color="Color.Accent"]')!.click();
		expect(undoList).toHaveLength(1);
		// the editor's own arrow takes the same step
		container.querySelector<HTMLElement>('[data-history="Undo"]')!.click();
		expect(theme().color?.Light?.['Color.Accent']).toBeUndefined();
		history.step('Redo');
		expect(theme().color?.Light?.['Color.Accent']).toBe('#123456');
		// Setting closed: the page's Ctrl+Z still takes it back, where the theme lives
		container.remove();
		history.step('Undo');
		expect(theme().color?.Light?.['Color.Accent']).toBeUndefined();
	});

	it('shows a built-in theme as it is; the first change makes it yours, in use, one step that Ctrl+Z takes back', async () => {
		const builtIn: ThemeDefinition = { name: 'Folio', mode: 'Light', token: {}, color: { Light: {}, Dark: {} }, layout: { Ribbon: 'Top', Tab: 'Underline' }, origin: 'BuiltIn' };
		const history = historyOf();
		const { container, theme, applyList, isOwn } = mountEditor({ builtIn, history });
		// its own choices show; nothing of yours is made by looking
		expect(container.querySelector('[data-layout="Ribbon"][aria-pressed="true"]')!.getAttribute('data-value')).toBe('Top');
		expect(container.querySelector<HTMLInputElement>('[data-name]')!.disabled).toBe(true);
		expect(container.querySelector('.theme-editor-built-in')!.textContent).toContain('MyFolio');
		expect(container.querySelector('[data-action="Delete"]')).toBeNull();
		expect(isOwn('MyFolio')).toBe(false);
		container.querySelector<HTMLElement>('[data-layout="Ribbon"][data-value="Left"]')!.click();
		expect(theme()).toMatchObject({ name: 'MyFolio', base: 'Folio', layout: { Ribbon: 'Left' } });
		expect(theme().origin).toBeUndefined();
		expect(isOwn('MyFolio')).toBe(true);
		expect(applyList.at(-1)).toEqual({ name: 'MyFolio', history: false });
		expect(history.undoList).toHaveLength(1);
		// now a theme of yours: its name can be changed, and it can be deleted
		expect(container.querySelector<HTMLInputElement>('[data-name]')!.disabled).toBe(false);
		expect(container.querySelector('[data-action="Delete"]')).not.toBeNull();
		// a second change is a step of its own, on the copy
		container.querySelector<HTMLElement>('[data-layout="Tab"][data-value="Pill"]')!.click();
		expect(theme().layout).toEqual({ Ribbon: 'Left', Tab: 'Pill' });
		history.step('Undo');
		expect(theme().layout).toEqual({ Ribbon: 'Left' });
		// the copy's making taken back: it is gone, and the built-in theme is in use again
		history.step('Undo');
		await Promise.resolve();
		await Promise.resolve();
		expect(isOwn('MyFolio')).toBe(false);
		expect(applyList.at(-1)).toEqual({ name: 'Folio', history: false });
	});

	it('shows the status bar’s items as chips, as Setting has them at first: × takes one off, + adds one of the rest', () => {
		const statusItemList = [
			{ id: 'App.Cursor', title: 'Cursor position', on: true },
			{ id: 'Text.WordCount', title: 'Word count', on: false },
			{ id: 'App.Save', title: 'Saved or not', on: true },
		];
		const { container, theme } = mountEditor({ part: 'Layout', statusItemList });
		const chipList = (): (string | undefined)[] => [...container.querySelectorAll<HTMLElement>('.theme-status-chip')].map((chip) => chip.dataset.statusId);
		expect(chipList()).toEqual(['App.Cursor', 'App.Save']);
		container.querySelector<HTMLElement>('[data-status-remove="App.Cursor"]')!.click();
		expect(theme().status).toEqual(['App.Save']);
		// + lists the rest, and a pick goes last
		expect(container.querySelector('.theme-status-menu')).toBeNull();
		container.querySelector<HTMLElement>('[data-status-add]')!.click();
		expect([...container.querySelectorAll<HTMLElement>('[data-status-pick]')].map((item) => item.dataset.statusPick)).toEqual(['App.Cursor', 'Text.WordCount']);
		container.querySelector<HTMLElement>('[data-status-pick="Text.WordCount"]')!.click();
		expect(theme().status).toEqual(['App.Save', 'Text.WordCount']);
		expect(chipList()).toEqual(['App.Save', 'Text.WordCount']);
		expect(container.querySelector('.theme-status-menu')).toBeNull();
		// every one taken off: the bar shows nothing
		container.querySelector<HTMLElement>('[data-status-remove="App.Save"]')!.click();
		container.querySelector<HTMLElement>('[data-status-remove="Text.WordCount"]')!.click();
		expect(theme().status).toEqual([]);
		expect(container.querySelector('.theme-status-empty')).not.toBeNull();
	});

	it('moves a status chip where it is dragged', () => {
		const statusItemList = [
			{ id: 'App.Cursor', title: 'Cursor position', on: true },
			{ id: 'Text.WordCount', title: 'Word count', on: true },
			{ id: 'App.Save', title: 'Saved or not', on: true },
		];
		const { container, theme } = mountEditor({ part: 'Layout', statusItemList });
		const chip = (id: string): HTMLElement => container.querySelector<HTMLElement>(`[data-status-id="${id}"]`)!;
		// laid out in a row, 100px each
		for (const [index, id] of ['App.Cursor', 'Text.WordCount', 'App.Save'].entries()) chip(id).getBoundingClientRect = () => ({ left: index * 100, right: index * 100 + 90, top: 0, bottom: 26, width: 90, height: 26, x: index * 100, y: 0, toJSON: () => undefined }) as DOMRect;
		chip('App.Save').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: 245, clientY: 10 }));
		window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 120, clientY: 10 }));
		window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 20, clientY: 10 }));
		expect(container.querySelector('.theme-status-drop')).not.toBeNull();
		window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 20, clientY: 10 }));
		expect(theme().status).toEqual(['App.Save', 'App.Cursor', 'Text.WordCount']);
	});

	it('gives the app a row at the top of a part, for every theme (the language under Type)', () => {
		const { container } = mountEditor({ part: 'Type', slot: { Type: (host) => void (host.innerHTML = '<select data-language></select>') } });
		expect(container.querySelector('.theme-editor-part > .theme-editor-slot [data-language]')).not.toBeNull();
		container.querySelector<HTMLElement>('[data-part="Color"]')!.click();
		expect(container.querySelector('.theme-editor-slot')).toBeNull();
	});

	it('leaves Ctrl+Z to the page once you work elsewhere', () => {
		const { container, theme, key } = mountEditor({ part: 'Color' });
		container.querySelector<HTMLElement>('[data-color="Color.Accent"]')!.click();
		const elsewhere = document.createElement('button');
		document.body.append(elsewhere);
		elsewhere.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		key();
		expect(theme().color?.Light?.['Color.Accent']).toBe('#123456');
	});

	it('switches Light and Dark as a step of its own, not of Setting’s undo, and Ctrl+Z switches back', () => {
		const { container, applyList, key, mode } = mountEditor({ part: 'Color' });
		container.querySelector<HTMLElement>('[data-mode="Dark"]')!.click();
		expect(mode()).toBe('Dark');
		expect(applyList.at(-1)).toEqual({ name: 'Dark', history: false });
		const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
		document.body.dispatchEvent(event);
		// the editor took it: Setting's own undo (which would draw the page again without the editor) never sees it
		expect(event.defaultPrevented).toBe(true);
		expect(mode()).toBe('Light');
		expect(container.querySelector('[data-mode="Light"]')!.getAttribute('aria-pressed')).toBe('true');
		void key;
	});

	it('opens again as it was, its history kept, when Setting draws the page again', () => {
		const name = `MyTheme${++count}`;
		const first = mountEditor({ name, part: 'Color' });
		first.container.querySelector<HTMLElement>('[data-color="Color.Accent"]')!.click();
		first.container.querySelector<HTMLElement>('[data-part="Shape"]')!.click();
		// the page drawn again: a new editor in the same place
		first.container.replaceChildren();
		first.mount();
		expect(first.container.querySelector('[data-part="Shape"]')!.getAttribute('aria-pressed')).toBe('true');
		expect(first.container.querySelector<HTMLButtonElement>('[data-history="Undo"]')!.disabled).toBe(false);
		first.key();
		expect(first.theme().color?.Light?.['Color.Accent']).toBeUndefined();
	});

	it('shows each font in itself, and picks one for the role opened', () => {
		const { container, theme } = mountEditor({ part: 'Type' });
		const current = container.querySelector<HTMLElement>('[data-font-open="Font.Heading"]')!;
		current.click();
		const cardList = [...container.querySelectorAll<HTMLElement>('.theme-font-card')];
		expect(cardList.length).toBeGreaterThanOrEqual(8);
		const serif = cardList.find((card) => card.querySelector('b')!.textContent === 'Serif')!;
		expect(serif.getAttribute('style')).toContain('Palatino');
		serif.click();
		expect(theme().token['Font.Heading']).toContain('Palatino');
		// a font on this device, by name (here every name is taken to be there)
		const field = container.querySelector<HTMLInputElement>('[data-font-name]')!;
		field.value = 'Inter Display';
		container.querySelector<HTMLElement>('[data-font-use]')!.click();
		expect(theme().token['Font.Heading']).toBe("'Inter Display', system-ui, sans-serif");
		field.value = 'bad<name>';
		container.querySelector<HTMLElement>('[data-font-use]')!.click();
		expect(theme().token['Font.Heading']).toBe("'Inter Display', system-ui, sans-serif");
	});

	it('lists a font the theme brings, and takes it out with the roles that used it', () => {
		const name = `MyTheme${++count}`;
		const { container, theme } = mountEditor({ name, part: 'Type', start: { name, mode: 'Light', token: { 'Font.Body': "'InterVar', system-ui, sans-serif" }, color: { Light: {}, Dark: {} }, font: { InterVar: 'AAEAAA==' } } });
		container.querySelector<HTMLElement>('[data-font-open="Font.Body"]')!.click();
		expect(container.querySelector('[data-font-open="Font.Body"] b')!.textContent).toBe('InterVar');
		container.querySelector<HTMLElement>('[data-font-remove="InterVar"]')!.click();
		expect(theme().font).toBeUndefined();
		expect(theme().token['Font.Body']).toBeUndefined();
	});

	it('shows a kind of block as a picture: pointing at a part lights its row, clicking it picks its color', () => {
		const { container, openList, theme } = mountEditor({ part: 'Block', block: 'Plot' });
		expect(container.querySelector('[data-block="Plot"]')!.getAttribute('aria-pressed')).toBe('true');
		const grid = container.querySelector('.theme-block-sample [data-token="Plot.Grid"]')!;
		grid.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
		expect(container.querySelector<HTMLElement>('.theme-block-sample')!.dataset.lit).toBe('Plot.Grid');
		expect(container.querySelector('.theme-block-token[data-color="Plot.Grid"]')!.classList.contains('lit')).toBe(true);
		expect(container.querySelector('.theme-block-caption')!.textContent).toContain('Grid');
		grid.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 40, clientY: 50 }));
		expect(openList.at(-1)).toMatchObject({ title: 'Grid', x: 40 });
		expect(theme().color?.Light?.['Plot.Grid']).toBe('#123456');
		// another kind of block
		container.querySelector<HTMLElement>('[data-block="Table"]')!.click();
		expect(container.querySelector('.theme-block-sample [data-token="Table.Stripe"]')).not.toBeNull();
		expect(container.querySelector('.theme-block-token b')!.textContent).toBe('Every other row');
		// a module that draws no picture: its list alone
		container.querySelector<HTMLElement>('[data-block="Chart"]')!.click();
		expect(container.querySelector('.theme-block-stage')).toBeNull();
		expect(container.querySelector('.theme-block-token b')!.textContent).toBe('Ink');
	});

	it('says which colors it keeps for blocks whose module is off', () => {
		const name = `MyTheme${++count}`;
		const { container } = mountEditor({ name, part: 'Block', start: { name, mode: 'Light', token: { 'Chem.Bond': '#333333' }, color: { Light: { 'Plot.Grid': '#cccccc' }, Dark: {} } } });
		expect(container.querySelector('.theme-editor-explain')!.textContent).toContain('Chem');
		expect(container.querySelector('.theme-editor-explain')!.textContent).not.toContain('Plot');
	});
});

describe('gradients and corners of the theme and its blocks', () => {
	it('keeps the theme’s own gradient (Color part), made with the gradient picker, as CSS other parts and plots read', () => {
		const { container, theme } = mountEditor({ part: 'Color' });
		container.querySelector<HTMLElement>('[data-gradient="Color.Gradient"]')!.click();
		expect(theme().color!.Light!['Color.Gradient']).toBe('linear-gradient(to right, #112233 0.0%, #445566 40.0%, var(--oi-color-accent) 100.0%)');
	});

	it('puts a block’s gradient and corners beside its colors: the gradient its own with a click, a corner with its slider', () => {
		const { container, theme } = mountEditor({ part: 'Block', block: 'Plot' });
		const list = container.querySelector('.theme-block-token-list')!;
		expect([...list.querySelectorAll('.theme-block-token b')].map((title) => title.textContent)).toEqual(['Grid', 'Color 1', 'Gradient', 'Dot and legend key']);
		list.querySelector<HTMLElement>('[data-gradient="Plot.Gradient"]')!.click();
		expect(theme().color!.Light!['Plot.Gradient']).toContain('linear-gradient(to right, #112233');
		const slider = container.querySelector<HTMLInputElement>('input[data-block-radius="Plot.DotRadius"]')!;
		slider.value = '0';
		slider.dispatchEvent(new Event('input', { bubbles: true }));
		expect(theme().token['Plot.DotRadius']).toBe('0px');
		// a right-click takes it back: its kind of corner in Shape again
		container.querySelector('[data-row-token="Plot.DotRadius"]')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(theme().token['Plot.DotRadius']).toBeUndefined();
	});
});
