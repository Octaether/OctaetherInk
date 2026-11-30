// @vitest-environment happy-dom
import type { PropertyMap } from '@octaether/core-format';
import type { BoardItem } from '@octaether/core-sdk';
import { afterEach, describe, expect, it } from 'vitest';
import { openStructureEditor } from '../src/editor';

const button = (action: string) => document.querySelector<HTMLButtonElement>(`.oi-draw [data-action="${action}"]`)!;
const source = () => document.querySelector<HTMLTextAreaElement>('.oi-draw-source')!;
const canvas = () => document.querySelector<SVGSVGElement>('.oi-draw-canvas')!;
const type = (text: string) => {
	source().value = text;
	source().dispatchEvent(new Event('input'));
};

/** Where the oxygen's label is on screen: the drawing is in em, scaled to the zoom by its group's transform. */
function oxygenAt(svg: SVGSVGElement): { x: number; y: number } {
	const label = [...svg.querySelectorAll('text')].find((element) => element.textContent!.startsWith('O') || element.textContent!.startsWith('H'))!;
	const [, x, y, k] = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(label.closest('.oi-draw-molecule')!.getAttribute('transform')!)!.map(Number) as [number, number, number, number];
	return { x: x + k * Number(label.getAttribute('x')) + 6, y: y + k * Number(label.getAttribute('y')) - 4 };
}

function item(kind: string, property: Record<string, unknown>, body = '', childList: BoardItem[] = []): BoardItem {
	return { type: kind, property: new Map(Object.entries(property)) as PropertyMap, body, childList };
}

afterEach(() => {
	document.body.innerHTML = '';
});

describe('drawing tool on one structure', () => {
	it('shows the structure and its text, and Done gives the text back', () => {
		const result: string[] = [];
		openStructureEditor({ body: 'O@o^-:3 -0 C', onDone: (text) => result.push(text) });
		expect(document.querySelector('.oi-draw-title')!.textContent).toBe('Structure');
		expect(source().value).toBe('O@o^-:3 -0 C');
		expect(canvas().querySelectorAll('[data-bond]')).toHaveLength(1);
		button('Done').click();
		expect(result).toEqual(['O@o^-:3 -0 C']);
		expect(document.querySelector('.oi-draw-backdrop')).toBeNull();
	});

	it('follows typing in the text, with Undo and Redo, and Ctrl+Enter is Done', () => {
		const result: string[] = [];
		openStructureEditor({ body: 'C', onDone: (text) => result.push(text) });
		type('C -0 O');
		expect(canvas().querySelectorAll('[data-bond]')).toHaveLength(1);
		button('Undo').click();
		expect(source().value).toBe('C');
		button('Redo').click();
		expect(source().value).toBe('C -0 O');
		source().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
		expect(result).toEqual(['C -0 O']);
	});

	it('shows mistakes, and Esc leaves the block as it was', () => {
		const result: string[] = [];
		openStructureEditor({ body: 'C', onDone: (text) => result.push(text) });
		type('C O');
		expect(document.querySelector('.oi-draw-text')!.textContent).toContain('two atoms need a bond');
		button('Clear').click();
		canvas().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(result).toEqual([]);
	});
});

describe('drawing tool on a Board', () => {
	const board = (): { property: PropertyMap; itemList: BoardItem[] } => ({
		property: new Map(),
		itemList: [
			item('Chem', { X: 10, Y: 20 }, 'O@o^-:3'),
			item('Chem', { X: 120, Y: 0 }, 'C@c -0@cb Br@br'),
			item('Arrow', { From: 'o.lp', To: 'c' }),
			item('Text', { X: 0, Y: 90 }, 'backside attack'),
			item('Arrow', { X: 0, Y: 150, Length: 60 }, '', [item('Text', { Side: 'Below' }, 'slow')]),
		],
	});

	it('draws every block: structures and arrows on the canvas, text over it', () => {
		const result: string[] = [];
		openStructureEditor({ board: board(), renderBlock: (_type, body) => `<p>${body}</p>`, onDone: (text) => result.push(text) });
		expect(document.querySelector('.oi-draw-title')!.textContent).toBe('Board');
		expect(document.querySelectorAll('.oi-draw-tool [data-group="Arrow"], .oi-draw-tool [data-group="Text"]')).toHaveLength(2);
		expect(canvas().querySelectorAll('.oi-arrow-shape')).toHaveLength(2);
		expect([...document.querySelectorAll('.oi-draw-layer [data-block]')].map((element) => element.textContent)).toEqual(['backside attack', 'slow']);
		expect(source().value.split('\n')[0]).toBe('Board:');
		// untouched, Done changes nothing in the note
		button('Done').click();
		expect(result).toEqual([]);
	});

	it('writes a new Board even untouched (a chemfig block turned into one), with its notice shown', () => {
		const result: string[] = [];
		openStructureEditor({ board: { ...board(), notice: 'Now a Board', changed: true }, onDone: (text) => result.push(text) });
		expect(document.querySelector('.oi-draw-text')!.textContent).toBe('Now a Board');
		button('Done').click();
		expect(result).toHaveLength(1);
		expect(result[0]).toContain('\tChem {X: 120, Y: 0}: C@c -0@cb Br@br');
		expect(result[0]).toContain('\tArrow {From: o.lp, To: c}:');
	});

	it('reads the Board from its text, and Clear empties it', () => {
		const result: string[] = [];
		openStructureEditor({ board: board(), onDone: (text) => result.push(text) });
		type('Board:\n\tText {X: 5, Y: 6}: just text');
		expect([...document.querySelectorAll('.oi-draw-layer [data-block]')].map((element) => element.textContent)).toEqual(['just text']);
		type('not a board');
		expect(document.querySelector('.oi-draw-text')!.textContent).toContain('one Board');
		button('Clear').click();
		button('Done').click();
		expect(result).toEqual(['Board:']);
	});

	it('changes an arrow from its right-click menu: kind, head, shape', () => {
		const result: string[] = [];
		openStructureEditor({ board: board(), onDone: (text) => result.push(text) });
		const svg = canvas();
		// the straight arrow's middle (happy-dom has no layout: the canvas is 200 × 200 around 0, 0)
		const curve = svg.querySelector('[data-block="5"]')!;
		const line = curve.querySelector('path')!.getAttribute('d')!.split(/[ MC]+/).filter(Boolean).map(Number);
		const at = { x: (line[0]! + line[6]!) / 2, y: (line[1]! + line[7]!) / 2 };
		const choose = (label: string): void => {
			svg.dispatchEvent(new MouseEvent('contextmenu', { button: 2, clientX: at.x, clientY: at.y, bubbles: true }));
			const entry = [...document.querySelectorAll<HTMLButtonElement>('.oi-draw-menu button')].find((item) => item.textContent!.includes(label))!;
			expect(entry, label).toBeDefined();
			entry.click();
			expect(document.querySelector<HTMLElement>('.oi-draw-menu')!.hidden).toBe(true);
		};
		choose('Equilibrium');
		choose('At both ends');
		button('Done').click();
		expect(result[0]).toContain('Arrow {X: 0, Y: 150, Length: 60, Kind: Equilibrium, Head: Both}:');
		// the top bar keeps only Undo, Redo, Clear, Cancel, and Done: nothing pushes Done onto a second row
		expect(document.querySelector('.oi-draw-arrow')).toBeNull();
	});

	it('adds and takes away lone pairs with a left and a right click, with no cap but the 8 places', () => {
		const result: string[] = [];
		openStructureEditor({ board: board(), onDone: (text) => result.push(text) });
		const svg = canvas();
		document.querySelector<HTMLButtonElement>('[data-group="Electron"]')!.click();
		// O@o^-:3 sits at the Board's top left; find its label on the canvas
		const at = oxygenAt(svg);
		const click = (button: 0 | 2): void => {
			if (button === 2) {
				svg.dispatchEvent(new MouseEvent('contextmenu', { button: 2, clientX: at.x, clientY: at.y, bubbles: true }));
				return;
			}
			svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: at.x, clientY: at.y, pointerId: 1, bubbles: true }));
			svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: at.x, clientY: at.y, pointerId: 1, bubbles: true }));
		};
		click(0);
		click(0);
		expect(source().value).toContain('O@o^-:5');
		click(2);
		expect(source().value).toContain('O@o^-:4');
		for (let index = 0; index < 6; index++) click(0);
		// one oxygen with a hydrogen: 8 places, so 8 pairs at most
		expect(source().value).toContain('O@o^-:8');
		expect(document.querySelector('.oi-draw-text')!.textContent).toContain('no room');
	});

	it('colors what it clicks, and a right click takes the color away', () => {
		const result: string[] = [];
		const colorPicker = { open: (option: { onPick(color: string | undefined): void }) => option.onPick('Accent'), close: () => {} };
		openStructureEditor({ board: board(), colorPicker, onDone: (text) => result.push(text) });
		const svg = canvas();
		document.querySelector<HTMLButtonElement>('[data-group="Color"]')!.click();
		const at = oxygenAt(svg);
		svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: at.x, clientY: at.y, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: at.x, clientY: at.y, pointerId: 1, bubbles: true }));
		expect(source().value).toContain('O@o^-:3[Accent]');
		svg.dispatchEvent(new MouseEvent('contextmenu', { button: 2, clientX: at.x, clientY: at.y, bubbles: true }));
		expect(source().value).toContain('O@o^-:3\n');
	});

	it('opens a group of tools beside the bar, and Esc lets go of what is picked before it closes', () => {
		openStructureEditor({ board: board(), onDone: () => {} });
		const bond = document.querySelector<HTMLButtonElement>('[data-group="Bond"]')!;
		bond.click();
		expect(bond.classList.contains('active')).toBe(true);
		bond.click();
		const flyout = document.querySelector<HTMLElement>('.oi-draw-flyout')!;
		expect(flyout.hidden).toBe(false);
		flyout.querySelector<HTMLButtonElement>('[data-member="Double"]')!.click();
		expect(flyout.hidden).toBe(true);
		expect(bond.title).toBe('Double bond (2)');
		// Select, then a box over everything picks it; Esc lets go; a second Esc closes
		document.querySelector<HTMLButtonElement>('[data-group="Select"]')!.click();
		const svg = canvas();
		svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: -5000, clientY: -5000, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new PointerEvent('pointermove', { button: 0, clientX: 5000, clientY: 5000, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 5000, clientY: 5000, pointerId: 1, bubbles: true }));
		expect(svg.querySelectorAll('circle[opacity="0.25"]').length).toBeGreaterThan(0);
		svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(svg.querySelectorAll('circle[opacity="0.25"]')).toHaveLength(0);
		expect(document.querySelector('.oi-draw-backdrop')).not.toBeNull();
		svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(document.querySelector('.oi-draw-backdrop')).toBeNull();
	});

	it('writes new text with the Text tool', () => {
		const result: string[] = [];
		openStructureEditor({ board: board(), onDone: (text) => result.push(text) });
		document.querySelector<HTMLButtonElement>('.oi-draw-tool [data-group="Text"]')!.click();
		const svg = canvas();
		svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 150, clientY: 150, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 150, clientY: 150, pointerId: 1, bubbles: true }));
		const inline = document.querySelector<HTMLTextAreaElement>('.oi-draw-inline')!;
		expect(inline).not.toBeNull();
		inline.value = 'H₂O leaves';
		inline.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(document.querySelector('.oi-draw-inline')).toBeNull();
		button('Done').click();
		expect(result[0]).toMatch(/\tH₂O leaves \{X: -?[\d.]+, Y: -?[\d.]+\}/);
	});

	it('draws a reaction arrow in 15° steps, and at any angle with Alt', () => {
		const angleOf = (alt: boolean): number => {
			document.body.innerHTML = '';
			const result: string[] = [];
			openStructureEditor({ board: { property: new Map(), itemList: [] }, chemistry: false, onDone: (text) => result.push(text) });
			// the straight arrow: the second of the arrow group
			const arrow = document.querySelector<HTMLButtonElement>('[data-group="Arrow"]')!;
			arrow.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
			document.querySelector<HTMLButtonElement>('.oi-draw-flyout [data-member="Reaction"]')!.click();
			const svg = canvas();
			// dragged 100 px right and 75 px up: 36.9°
			svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, buttons: 1, clientX: 100, clientY: 200, pointerId: 1, bubbles: true }));
			svg.dispatchEvent(new PointerEvent('pointermove', { button: 0, buttons: 1, clientX: 150, clientY: 160, pointerId: 1, altKey: alt, bubbles: true }));
			svg.dispatchEvent(new PointerEvent('pointermove', { button: 0, buttons: 1, clientX: 200, clientY: 125, pointerId: 1, altKey: alt, bubbles: true }));
			svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 200, clientY: 125, pointerId: 1, altKey: alt, bubbles: true }));
			button('Done').click();
			return Number(/Angle: (-?[\d.]+)/.exec(result[0] ?? '')?.[1]);
		};
		expect(angleOf(false)).toBe(30);
		expect(angleOf(true)).toBe(37);
	});

	it('paints any color: the Color button asks the Palette, then colors what it clicks; no Color without it', () => {
		const result: string[] = [];
		const asked: (string | undefined)[] = [];
		const colorPicker = { open: (option: { current?: string; onPick(color: string | undefined): void }) => { asked.push(option.current); option.onPick('#1E88E5'); }, close: () => {} };
		openStructureEditor({ board: board(), colorPicker, onDone: (text) => result.push(text) });
		const group = document.querySelector<HTMLButtonElement>('[data-group="Color"]')!;
		group.click();
		expect(asked).toHaveLength(1);
		expect(group.innerHTML).toContain('#1e88e5');
		const svg = canvas();
		const at = oxygenAt(svg);
		svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: at.x, clientY: at.y, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: at.x, clientY: at.y, pointerId: 1, bubbles: true }));
		expect(source().value).toContain('O@o^-:3[#1e88e5]');
		// the pen keeps the color: a bond drawn next with another tool comes in it
		const before = source().value.split('#1e88e5').length;
		document.querySelector<HTMLButtonElement>('[data-group="Bond"]')!.click();
		svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 30, clientY: 30, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 30, clientY: 30, pointerId: 1, bubbles: true }));
		expect(source().value.split('#1e88e5').length).toBeGreaterThan(before);
	});

	it('asks for another element or a label in its own popover (no browser prompt), and draws with it', () => {
		const result: string[] = [];
		const prompt = window.prompt;
		window.prompt = () => {
			throw new Error('the browser prompt was used');
		};
		try {
			openStructureEditor({ body: 'C', onDone: (text) => result.push(text) });
			const other = document.querySelector<HTMLButtonElement>('[data-element="Other"]')!;
			const ask = document.querySelector<HTMLElement>('.oi-draw-ask')!;
			expect(ask.hidden).toBe(true);
			other.click();
			expect(ask.hidden).toBe(false);
			// a chip: an element, and the tool draws it
			ask.querySelector<HTMLButtonElement>('[data-chip="Si"]')!.click();
			expect(ask.hidden).toBe(true);
			expect(other.classList.contains('active')).toBe(true);
			const svg = canvas();
			const click = (x: number, y: number): void => {
				svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: x, clientY: y, pointerId: 1, bubbles: true }));
				svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: x, clientY: y, pointerId: 1, bubbles: true }));
			};
			click(10, 10);
			expect(source().value).toContain('Si');
			// typed: a group, drawn as written
			other.click();
			const input = ask.querySelector<HTMLInputElement>('input')!;
			input.value = 'Ph';
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
			click(190, 190);
			expect(source().value).toContain('Ph');
			// Esc in the field closes only the question
			other.click();
			ask.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			expect(ask.hidden).toBe(true);
			expect(document.querySelector('.oi-draw-backdrop')).not.toBeNull();
		} finally {
			window.prompt = prompt;
		}
	});

	it('shows the tool as the cursor', () => {
		openStructureEditor({ board: board(), onDone: () => {} });
		const svg = canvas();
		const key = (code: string, name: string): void => void svg.dispatchEvent(new KeyboardEvent('keydown', { code, key: name, bubbles: true }));
		key('KeyV', 'v');
		expect(svg.style.cursor).toBe('default');
		key('KeyT', 't');
		expect(svg.style.cursor).toBe('text');
		key('KeyA', 'a');
		const arrow = svg.style.cursor;
		expect(arrow).toMatch(/^url\("data:image\/svg\+xml,.+"\) 7 7, crosshair$/);
		key('KeyE', 'e');
		expect(svg.style.cursor).toMatch(/^url\(/);
		expect(svg.style.cursor).not.toBe(arrow);
	});

	it('lights up what a curved arrow end lands on: a lone pair when nearer its dots, else the atom', () => {
		openStructureEditor({ board: board(), onDone: () => {} });
		const svg = canvas();
		svg.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a', bubbles: true }));
		const molecule = svg.querySelector('.oi-draw-molecule')!;
		const [, x, y, k] = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(molecule.getAttribute('transform')!)!.map(Number) as [number, number, number, number];
		const toScreen = (element: Element, cx: string, cy: string): { x: number; y: number } => ({ x: x + k * Number(element.getAttribute(cx)), y: y + k * Number(element.getAttribute(cy)) });
		const move = (point: { x: number; y: number }): void => void svg.dispatchEvent(new PointerEvent('pointermove', { clientX: point.x, clientY: point.y, pointerId: 1, bubbles: true }));
		// the middle of one lone pair's two dots
		const [a, b] = [...molecule.querySelectorAll('.oi-chem-electron')][0]!.querySelectorAll('circle');
		const dotA = toScreen(a!, 'cx', 'cy');
		const dotB = toScreen(b!, 'cx', 'cy');
		move({ x: (dotA.x + dotB.x) / 2, y: (dotA.y + dotB.y) / 2 });
		expect(svg.querySelectorAll('line[opacity="0.32"]')).toHaveLength(1);
		expect(svg.querySelectorAll('circle[fill-opacity="0.16"]')).toHaveLength(0);
		// the oxygen itself
		move(oxygenAt(svg));
		expect(svg.querySelectorAll('line[opacity="0.32"]')).toHaveLength(0);
		expect(svg.querySelectorAll('circle[fill-opacity="0.16"]')).toHaveLength(1);
		// nothing there: nothing lit
		move({ x: 199, y: 5 });
		expect(svg.querySelectorAll('line[opacity="0.32"], circle[fill-opacity="0.16"]')).toHaveLength(0);
	});

	it('edits a plain Board without chemistry: arrows, text, and no elements, bonds, or Color without the Palette', () => {
		openStructureEditor({ board: { property: new Map(), itemList: [{ type: 'Text', property: new Map([['X', 0], ['Y', 0]]), body: 'Idea', childList: [] }] }, chemistry: false, onDone: () => {} });
		const groupList = [...document.querySelectorAll<HTMLElement>('[data-group]')].map((element) => element.dataset.group);
		expect(groupList).toEqual(['Select', 'Erase', 'Arrow', 'Text']);
		expect(document.querySelector<HTMLElement>('.oi-draw-element')!.hidden).toBe(true);
		// the arrow group: curved and straight only
		const arrow = document.querySelector<HTMLButtonElement>('[data-group="Arrow"]')!;
		arrow.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
		expect([...document.querySelectorAll<HTMLElement>('.oi-draw-flyout [data-member]')].map((element) => element.dataset.member)).toEqual(['Curved', 'Reaction']);
	});

	it('picks tools by key: the defaults, or your own keys from the app, shown in the titles', () => {
		openStructureEditor({ board: board(), onDone: () => {} });
		const key = (code: string, keyName: string, shiftKey = false): void =>
			void canvas().dispatchEvent(new KeyboardEvent('keydown', { code, key: keyName, shiftKey, bubbles: true }));
		key('KeyA', 'a');
		expect(document.querySelector('[data-group="Arrow"]')!.classList.contains('active')).toBe(true);
		key('KeyW', 'W', true);
		expect(document.querySelector<HTMLElement>('[data-group="Bond"]')!.title).toMatch(/^Hashed wedge/);
		key('KeyV', 'v');
		expect(document.querySelector('[data-group="Select"]')!.classList.contains('active')).toBe(true);
		expect(document.querySelector<HTMLElement>('[data-group="Select"]')!.title.endsWith('(V)')).toBe(true);
		canvas().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		// your keys: Q is the text tool
		const hotkey = { commandFor: (event: KeyboardEvent) => (event.code === 'KeyQ' ? 'Drawing.Text' : undefined), keyText: (command: string) => (command === 'Drawing.Text' ? 'Q' : '') };
		openStructureEditor({ board: board(), hotkey, onDone: () => {} });
		key('KeyA', 'a');
		expect(document.querySelector('[data-group="Arrow"]')!.classList.contains('active')).toBe(false);
		key('KeyQ', 'q');
		expect(document.querySelector('[data-group="Text"]')!.classList.contains('active')).toBe(true);
		expect(document.querySelector<HTMLElement>('[data-group="Text"]')!.title.endsWith('(Q)')).toBe(true);
	});

	it('undoes and redoes with your keys for Undo and Redo from Setting → Hotkey, shown on the buttons', () => {
		// yours: Alt+Z undoes, Alt+X redoes; Ctrl+Z is nothing here then
		const hotkey = {
			commandFor: (event: KeyboardEvent, when: string) => (when === 'GlobalUndo' && event.altKey ? (event.code === 'KeyZ' ? 'Edit.Undo' : event.code === 'KeyX' ? 'Edit.Redo' : undefined) : undefined),
			keyText: (command: string) => (command === 'Edit.Undo' ? 'Alt+Z' : command === 'Edit.Redo' ? 'Alt+X' : ''),
		};
		openStructureEditor({ board: board(), hotkey, onDone: () => {} });
		expect(document.querySelector<HTMLElement>('[data-action="Undo"]')!.title).toBe('Undo (Alt+Z)');
		expect(document.querySelector<HTMLElement>('[data-action="Redo"]')!.title).toBe('Redo (Alt+X)');
		const before = source().value;
		// everything picked with a box, then deleted
		document.querySelector<HTMLButtonElement>('[data-group="Select"]')!.click();
		const svg = canvas();
		svg.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: -5000, clientY: -5000, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new PointerEvent('pointermove', { button: 0, clientX: 5000, clientY: 5000, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 5000, clientY: 5000, pointerId: 1, bubbles: true }));
		svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
		const after = source().value;
		expect(after).not.toBe(before);
		const press = (code: string, option: KeyboardEventInit): void => void canvas().dispatchEvent(new KeyboardEvent('keydown', { code, key: code.slice(3).toLowerCase(), bubbles: true, cancelable: true, ...option }));
		press('KeyZ', { ctrlKey: true });
		expect(source().value).toBe(after);
		press('KeyZ', { altKey: true });
		expect(source().value).toBe(before);
		press('KeyX', { altKey: true });
		expect(source().value).toBe(after);
	});
});
