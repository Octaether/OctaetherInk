// @vitest-environment happy-dom
import { NoteModel } from '@octaether/core-model';
import { Registry, RenderHost, ThemeRegistry } from '@octaether/core-render';
import { type MenuEntry, type TableSnapshot, colorPickerExtension, gradientPickerExtension, menuExtension } from '@octaether/core-sdk';
import { tableModule } from '@octaether/module-table';
import { textModule } from '@octaether/module-text';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { plotModule } from '../src';
import { dateTickList, numberTickList } from '../src/axis';
import { cachedSliderReference, gridArrowList } from '../src/field';
import { fitTrend, trendText } from '../src/fit';
import { implicitMesh, multiply, orbitMatrix, perspective, project, surfaceMesh } from '../src/mesh';
import { parsePlot, splitStyle } from '../src/parse';
import { evaluateProgram, pointListOf, seriesOf } from '../src/program';
import { joinSegment, marchSquare, sampleFunction } from '../src/sample';
import { insertLine, moveLines, removeLine, replaceSpan, setLine, setLineStyle, setSliderRange } from '../src/source';
import { toTex } from '../src/tex';
import { radiusCss } from '../src/view';

const view = { xMin: -10, xMax: 10, yMin: -5, yMax: 5, width: 400, height: 200 };

describe('reading a plot', () => {
	it('tells each line apart, as Desmos does', () => {
		const program = parsePlot(['y = a sin(x)', 'a = 1 {Slider: [0, 5, 0.5]}', 'f(x) = x^2', 'x^2 + y^2 = 4', 'y < f(x)', 'r = 1 + cos(θ)', '(cos t, sin t)', '(1, 2)', '(Date, Weight)', 'z = x y', '# a comment', 'mean([1, 2, 3])'].join('\n'));
		expect(program.problemList).toEqual([]);
		expect(program.itemList.map((item) => item.kind)).toEqual(['Explicit', 'Define', 'Function', 'Implicit', 'Implicit', 'Polar', 'Parametric', 'Point', 'Data', 'Explicit', 'Value']);
		expect(program.itemList[1]!.slider).toEqual({ min: 0, max: 5, step: 0.5 });
		expect(program.space).toBe(true);
	});

	it('gives plain numbers a slider and keeps where the number is', () => {
		const body = 'y = k x\nk = 2';
		const item = parsePlot(body).itemList[1]!;
		expect(item.slider).toBeDefined();
		expect(body.slice(item.valueSpan!.start, item.valueSpan!.end)).toBe('2');
	});

	it('reads a style at the end of a line, but not a piecewise', () => {
		expect(splitStyle('y = x {Color: Accent, Style: Dashed}').style.get('Style')).toBe('Dashed');
		expect(splitStyle('y = {x < 0: -x, x}').style.size).toBe(0);
	});

	it('names a point, whose name is its label, and reads functions in it', () => {
		const program = parsePlot('f(x) = x^2\nP = (2, f(2))');
		const point = program.itemList[1]!;
		expect(point.kind).toBe('Point');
		expect(point.name).toBe('P');
		expect(pointListOf(point, evaluateProgram(program, new Map(), new Map()))).toEqual([[2, 4]]);
		expect(parsePlot('C = (cos t, sin t)').itemList[0]!.kind).toBe('Parametric');
	});

	it('says where a mistake is', () => {
		const program = parsePlot('y = x\ny = 2 *');
		expect(program.problemList[0]!.line).toBe(1);
		expect(parsePlot('y = q x').problemList).toEqual([]);
	});
});

describe('sampling', () => {
	it('breaks tan at its asymptotes', () => {
		const lineList = sampleFunction(Math.tan, view, 'x');
		// tan crosses −10…10 in seven pieces
		expect(lineList.length).toBeGreaterThanOrEqual(6);
		expect(lineList.length).toBeLessThanOrEqual(8);
	});

	it('joins the pieces of a curve, so a dashed one dashes along it', () => {
		const square = { xMin: -3, xMax: 3, yMin: -3, yMax: 3, width: 300, height: 300 };
		const segmentList = marchSquare((x, y) => x * x + y * y - 4, square, 5);
		const lineList = joinSegment(segmentList);
		expect(lineList).toHaveLength(1);
		// a closed loop: back where it started
		const line = lineList[0]!;
		expect(line.length).toBeGreaterThan(200);
		expect(Math.hypot(line[0]! - line.at(-2)!, line[1]! - line.at(-1)!)).toBeLessThan(0.01);
	});

	it('finds a circle with marching squares', () => {
		const square = { xMin: -3, xMax: 3, yMin: -3, yMax: 3, width: 300, height: 300 };
		const segmentList = marchSquare((x, y) => x * x + y * y - 4, square, 5);
		expect(segmentList.length).toBeGreaterThan(40);
		for (let index = 0; index < segmentList.length; index += 2) {
			const x = (segmentList[index]! / 300) * 6 - 3;
			const y = 3 - (segmentList[index + 1]! / 300) * 6;
			expect(Math.hypot(x, y)).toBeCloseTo(2, 1);
		}
	});

	it('does not draw 1/x across its jump', () => {
		const segmentList = marchSquare((x, y) => y - 1 / x, view, 5);
		for (let index = 0; index < segmentList.length; index += 4) expect(Math.abs(segmentList[index + 1]! - segmentList[index + 3]!)).toBeLessThan(40);
	});
});

describe('axes', () => {
	it('puts ticks at nice numbers', () => {
		expect(numberTickList(-10, 10, 400).map((tick) => tick.label)).toEqual(['−10', '−5', '0', '5', '10']);
		expect(numberTickList(0, 1, 400).map((tick) => tick.value)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
	});

	it('puts date ticks at months', () => {
		const start = Date.UTC(2026, 0, 15) / 86_400_000;
		const end = Date.UTC(2026, 6, 15) / 86_400_000;
		expect(dateTickList(start, end, 600).map((tick) => tick.label)).toEqual(['Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul']);
	});
});

describe('trend lines', () => {
	it('fits a line and says how well', () => {
		const trend = fitTrend('Linear', [1, 2, 3, 4], [3, 5, 7, 9])!;
		expect(trend.coefficientList[0]).toBeCloseTo(2);
		expect(trend.coefficientList[1]).toBeCloseTo(1);
		expect(trend.r2).toBeCloseTo(1);
		expect(trendText(trend, false)).toBe('y = 2x + 1, R² = 1.00');
	});

	it('fits a quadratic and an exponential, even on dates', () => {
		const quadratic = fitTrend('Quadratic', [20000, 20001, 20002, 20003], [1, 2, 5, 10])!;
		expect(quadratic.at(20004)).toBeCloseTo(17);
		const exponential = fitTrend('Exponential', [0, 1, 2], [1, Math.E, Math.E ** 2])!;
		expect(exponential.coefficientList[0]).toBeCloseTo(1);
		expect(exponential.coefficientList[1]).toBeCloseTo(1);
	});
});

describe('working a plot out', () => {
	it('reads sliders (or what is being dragged) and functions of your own', () => {
		const program = parsePlot('f(x) = a x^2\na = 3\n(2, f(2))');
		expect(pointListOf(program.itemList[2]!, evaluateProgram(program, new Map(), new Map()))).toEqual([[2, 12]]);
		expect(pointListOf(program.itemList[2]!, evaluateProgram(program, new Map([['a', 1]]), new Map()))).toEqual([[2, 4]]);
	});

	it('turns table columns into a series, totals by month', () => {
		const day = (text: string): number => Date.parse(`${text}T00:00:00Z`) / 86_400_000;
		const snapshot: TableSnapshot = {
			rowCount: 3,
			columnList: [
				{ name: 'Date', type: 'Date', valueList: [day('2026-10-03'), day('2026-10-20'), day('2026-11-02')] },
				{ name: 'Amount', type: 'Number', valueList: [10, 5, 7] },
				{ name: 'Category', type: 'Choice', valueList: ['Food', 'Bus', 'Food'] },
			],
		};
		const program = parsePlot('(Date, Amount) {Kind: Bar, Group: Month, Combine: Sum}\n(Category, Amount)');
		const evaluated = evaluateProgram(program, new Map(), new Map([['Spending', snapshot]]), ['Spending']);
		const month = seriesOf(program.itemList[0]!, evaluated);
		expect(month.dateAxis).toBe(true);
		expect(month.yList).toEqual([15, 7]);
		const category = seriesOf(program.itemList[1]!, evaluated);
		expect(category.categoryList).toEqual(['Food', 'Bus']);
		expect(category.yList).toEqual([17, 5]);
	});
});

describe('3D geometry', () => {
	const box = { x: [-2, 2] as [number, number], y: [-2, 2] as [number, number], z: [-2, 2] as [number, number] };

	it('makes a surface of a function, leaving gaps out', () => {
		const mesh = surfaceMesh((x, y) => (x * y) / 4, box, 10);
		expect(mesh.vertexCount).toBe(10 * 10 * 6);
		const holed = surfaceMesh((x, y) => (x * x + y * y < 0.5 ? Number.NaN : 0), box, 10);
		expect(holed.vertexCount).toBeLessThan(600);
	});

	it('finds a sphere with marching tetrahedra', () => {
		const mesh = implicitMesh((x, y, z) => x * x + y * y + z * z - 1, box, 16);
		expect(mesh.vertexCount).toBeGreaterThan(300);
		for (let index = 0; index < mesh.vertexCount * 3; index += 3) {
			// box space is half the size: the unit sphere has radius 0.5 there
			expect(Math.hypot(mesh.position[index]!, mesh.position[index + 1]!, mesh.position[index + 2]!)).toBeCloseTo(0.5, 1);
		}
	});

	it('projects the middle of the box to the middle of the picture', () => {
		const matrix = multiply(perspective(0.6, 2, 0.1, 50), orbitMatrix(35, 25, 4));
		const spot = project(matrix, [0, 0, 0], 400, 200)!;
		expect(spot.x).toBeCloseTo(200);
		expect(spot.y).toBeCloseTo(100);
	});
});

describe('the Plot block', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	async function mount(text: string) {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(tableModule, true);
		registry.add(plotModule, true);
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText(text, registry.formatOption());
		const host = new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry());
		host.mount(model);
		for (let tries = 0; tries < 50 && !document.querySelector('.oi-plot svg'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		return { model, root: document.querySelector<HTMLElement>('.oi-plot')! };
	}

	it('draws curves and lists the lines with their colors', async () => {
		const { root } = await mount('Plot:\n\ty = x^2\n\tmean([1, 2, 3])\n');
		expect(root.querySelectorAll('svg path[stroke]').length).toBeGreaterThan(0);
		const rowList = [...root.querySelectorAll('.oi-plot-row:not(.oi-plot-row-new)')].map((row) => row.textContent);
		expect(rowList).toEqual(['y = x^2', 'mean([1, 2, 3])= 2']);
	});

	it('writes a slider into the text when you let go', async () => {
		const { model, root } = await mount('Plot:\n\ty = a x\n\ta = 1 {Slider: [0, 4]}\n');
		const input = root.querySelector<HTMLInputElement>('.oi-plot-row-slider input[type="range"]')!;
		input.value = '2.5';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		expect(model.document.itemList[0]!.body).toContain('a = 1 ');
		input.dispatchEvent(new Event('change', { bubbles: true }));
		expect(model.document.itemList[0]!.body).toBe('y = a x\na = 2.5 {Slider: [0, 4]}');
	});

	it('draws a table’s column, and again when the table changes', async () => {
		const { model, root } = await mount('Table {Title: Gym log}:\n\tDate,Weight\n\t2026-11-01,72\n\t2026-11-02,71\n\nPlot {Data: Gym log}:\n\t(Date, Weight) {Kind: Scatter}\n');
		for (let tries = 0; tries < 50 && root.querySelectorAll('.oi-plot-svg circle').length < 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		expect(root.querySelectorAll('.oi-plot-svg circle').length).toBe(2);
		const table = model.document.itemList[0]!;
		model.setBody(table.key, 'Date,Weight\n2026-11-01,72\n2026-11-02,71\n2026-11-03,70.5');
		for (let tries = 0; tries < 50 && root.querySelectorAll('.oi-plot-svg circle').length < 3; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		expect(root.querySelectorAll('.oi-plot-svg circle').length).toBe(3);
	});

	it('marks a fixed plot as not interactive, and an interactive one as interactive', async () => {
		const { root } = await mount('Plot {Interactive: False}:\n\ty = x\n');
		expect(root.querySelector('.oi-plot-frame')!.hasAttribute('data-oi-interactive')).toBe(false);
		expect(root.querySelector('.oi-plot-tool')!.innerHTML).toBe('');
		document.body.innerHTML = '';
		const other = await mount('Plot:\n\ty = x\n');
		expect(other.root.querySelector('.oi-plot-frame')!.hasAttribute('data-oi-interactive')).toBe(true);
	});
});

describe('the list under a plot', () => {
	it('writes lines as TeX', () => {
		const tex = (text: string): string => toTex(parsePlot(text).itemList[0]!.node);
		expect(tex('y = a sin(b x)')).toBe('y = a\\,\\sin\\left(b\\,x\\right)');
		expect(tex('y = x^2 / 4 - 2')).toBe('y = \\frac{x^{2}}{4} - 2');
		expect(tex('r = 1 + cos(θ)')).toBe('r = 1 + \\cos \\theta');
		expect(tex('y = sqrt(x) + |x|')).toBe('y = \\sqrt{x} + \\left|x\\right|');
	});
});

describe('plots of tables, pies, colors, and sliders', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	async function mountWith(text: string, picked?: string, menuList?: MenuEntry[][]) {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(tableModule, true);
		registry.add(plotModule, true);
		registry.registerExtension(colorPickerExtension, { open: ({ onPick }: { onPick(color: string | undefined): void }) => onPick(picked), close: () => undefined });
		if (menuList) registry.registerExtension(menuExtension, { open: ({ itemList }: { itemList: MenuEntry[] }) => menuList.push(itemList), close: () => undefined, prompt: async () => undefined });
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText(text, registry.formatOption());
		const host = new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry());
		host.mount(model);
		for (let tries = 0; tries < 60 && !document.querySelector('.oi-plot svg'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		return { model, root: document.querySelector<HTMLElement>('.oi-plot')! };
	}

	const table = 'Table {Title: Spending}:\n\tDate,Category,Amount\n\t2026-10-03,Food,10\n\t2026-10-20,Bus,5\n\t2026-11-02,Food,7\n\n';

	it('names the axes after the columns and says how they are combined; the list reads as words', async () => {
		const { root } = await mountWith(`${table}Plot {Data: Spending}:\n\t(Date, Amount) {Kind: Bar, Group: Month}\n`);
		for (let tries = 0; tries < 60 && root.querySelectorAll('svg path[data-bar]').length < 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		const axis = [...root.querySelectorAll('.oi-plot-axis-name')].map((element) => element.textContent);
		expect(axis).toEqual(['Date', 'Amount (sum by month)']);
		expect(root.querySelector('.oi-plot-row')!.textContent).toBe('Amount by Datebar, sum by month');
		expect(root.querySelector('.oi-plot-row')!.textContent).not.toContain('(Date');
	});

	it('draws a pie by category, with shares', async () => {
		const { root } = await mountWith(`${table}Plot {Data: Spending}:\n\t(Category, Amount) {Kind: Pie}\n`);
		for (let tries = 0; tries < 60 && !root.querySelector('.oi-plot-pie path'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		expect(root.querySelectorAll('.oi-plot-slice path')).toHaveLength(2);
		expect([...root.querySelectorAll('.oi-plot-pie-share')].map((element) => element.textContent)).toEqual(['77%', '23%']);
	});

	it('gives a pie a legend with shares, lights a slice on a click, and has no zoom', async () => {
		const { root } = await mountWith(`${table}Plot {Data: Spending}:\n\t(Category, Amount) {Kind: Pie}\n`);
		for (let tries = 0; tries < 60 && !root.querySelector('.oi-plot-pie path'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		expect([...root.querySelectorAll('.oi-plot-pie-percent')].map((element) => element.textContent)).toEqual(['77%', '23%']);
		expect(root.querySelector('[data-action="ZoomIn"]')).toBeNull();
		const slice = root.querySelector('.oi-plot-slice[data-slice="1"] path')!;
		slice.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
		expect(root.querySelector('.oi-plot-pie')!.hasAttribute('data-active')).toBe(true);
		expect(root.querySelector('.oi-plot-slice[data-slice="1"]')!.hasAttribute('data-on')).toBe(true);
		expect(root.querySelector('.oi-plot-hover-label')!.textContent).toBe('Bus · 5 · 23%');
		// a click elsewhere lets it go
		root.querySelector('.oi-plot-pie')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
		expect(root.querySelector('.oi-plot-pie')!.hasAttribute('data-active')).toBe(false);
	});

	it('lights a bar under the pointer, with its value', async () => {
		const { root } = await mountWith(`${table}Plot {Data: Spending}:\n\t(Category, Amount) {Kind: Bar}\n`);
		for (let tries = 0; tries < 60 && root.querySelectorAll('path[data-bar]').length < 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		const bar = root.querySelector<SVGPathElement>('path[data-bar="0"]')!;
		// the path starts after its left corner and runs to before its right one: the middle is between
		const [, from, to] = /^M([\d.]+) [\d.]+H([\d.]+)/.exec(bar.getAttribute('d')!)!;
		const x = (Number(from) + Number(to)) / 2;
		root.querySelector('.oi-plot-stage')!.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: 5 }));
		expect(bar.hasAttribute('data-on')).toBe(true);
		expect(root.querySelector('.oi-plot-hover-label')!.textContent).toBe('Food · 17');
		expect(root.querySelector('.oi-plot-hover-dot')).toBeNull();
	});

	it('hides a line with a click on its dot, and sets its color with a right-click', async () => {
		const { model, root } = await mountWith('Plot:\n\ty = x {Width: 3}\n\ty = 2x\n', '#c0643c');
		const dot = (): HTMLElement => root.querySelector('button.oi-plot-dot[data-dot="0"]') as HTMLElement;
		dot().click();
		expect(model.document.itemList[0]!.body).toBe('y = x {Width: 3, Hidden: True}\ny = 2x');
		dot().click();
		expect(model.document.itemList[0]!.body).toBe('y = x {Width: 3}\ny = 2x');
		dot().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(model.document.itemList[0]!.body).toBe('y = x {Width: 3, Color: #c0643c}\ny = 2x');
		// and it reads back as that color
		expect(parsePlot(model.document.itemList[0]!.body).itemList[0]!.style.get('Color')).toBe('#c0643c');
	});

	it('gives a slice its own color from the legend, and bars a color by their value', async () => {
		const { model, root } = await mountWith(`${table}Plot {Data: Spending}:
	(Category, Amount) {Kind: Pie, CategoryColor: {Bus: #3d8a7a}}
`, '#b5546a');
		for (let tries = 0; tries < 60 && !root.querySelector('.oi-plot-pie path'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		expect(root.querySelector('.oi-plot-slice[data-slice="1"] path')!.getAttribute('fill')).toBe('#3d8a7a');
		root.querySelector('.oi-plot-pie-swatch[data-swatch="0"]')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
		expect(model.document.itemList[1]!.body).toBe('(Category, Amount) {Kind: Pie, CategoryColor: {Bus: #3d8a7a, Food: #b5546a}}');
		const bar = await mountWith(`${table}Plot {Data: Spending}:
	(Category, Amount) {Kind: Bar, Gradient: [#000000, #ffffff]}
`);
		for (let tries = 0; tries < 60 && bar.root.querySelectorAll('path[data-bar]').length < 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		// Food (17) is the highest, Bus (5) the lowest
		expect([...bar.root.querySelectorAll('path[data-bar]')].map((rect) => rect.getAttribute('fill'))).toEqual(['#ffffff', '#000000']);
	});

	it('gives a bar of months its own color with a right-click, over the line’s gradient', async () => {
		const { model, root } = await mountWith(`Table {Title: Money}:\n\tDate,Amount\n\t2026-10-03,61\n\t2026-10-09,35\n\t2026-11-02,20\nPlot {Data: Money}:\n\t(Date, Amount) {Kind: Bar, Group: Month, Combine: Sum, Gradient: [#000000, #ffffff]}\n`, '#b5546a');
		for (let tries = 0; tries < 60 && root.querySelectorAll('path[data-bar]').length < 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		const fillList = (): (string | null)[] => [...root.querySelectorAll('path[data-bar]')].map((rect) => rect.getAttribute('fill'));
		expect(fillList()).toEqual(['#ffffff', '#000000']);
		// the right-click is the palette, at once; that bar keeps its color, the other its gradient one
		root.querySelector('path[data-bar="0"]')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
		expect(model.document.itemList[1]!.body).toContain('CategoryColor: {');
		for (let tries = 0; tries < 60 && fillList()[0] !== '#b5546a'; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		expect(fillList()).toEqual(['#b5546a', '#000000']);
	});

	it('offers a bar line a gradient from its dot, and one color back from the gradient', async () => {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(tableModule, true);
		registry.add(plotModule, true);
		const asked: string[] = [];
		let gradientOpen: (() => void) | undefined;
		registry.registerExtension(colorPickerExtension, { open: (option: { gradient?: { open(): void } }) => { asked.push('Color'); gradientOpen = option.gradient?.open; }, close: () => undefined });
		registry.registerExtension(gradientPickerExtension, { open: (option: { onPick(list: string[] | undefined): void }) => { asked.push('Gradient'); option.onPick(['#000000', '#ffffff']); }, close: () => undefined });
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText(`${table}Plot {Data: Spending}:\n\t(Category, Amount) {Kind: Bar}\n`, registry.formatOption());
		new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry()).mount(model);
		for (let tries = 0; tries < 60 && !document.querySelector('button.oi-plot-dot[data-dot="0"]'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		(document.querySelector('button.oi-plot-dot[data-dot="0"]') as HTMLElement).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(asked).toEqual(['Color']);
		gradientOpen!();
		expect(asked).toEqual(['Color', 'Gradient']);
		expect(model.document.itemList[1]!.body).toContain('Gradient: [#000000, #ffffff]');
	});

	it('switches a field between its gradient and one color without closing: the theme’s gradient, None, or its own', async () => {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(plotModule, true);
		const asked: string[] = [];
		let colorOption: { gradient?: { open(): void }; onPick(color: string | undefined): void } | undefined;
		let gradientOption: { color?: { open(): void }; noneTitle?: string; onPick(list: string[] | undefined): void } | undefined;
		registry.registerExtension(colorPickerExtension, { open: (option: typeof colorOption) => (asked.push('Color'), (colorOption = option)), close: () => undefined });
		registry.registerExtension(gradientPickerExtension, { open: (option: typeof gradientOption) => (asked.push('Gradient'), (gradientOption = option)), close: () => undefined });
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText('Plot:\n\tF(x, y) = (-y, x)\n', registry.formatOption());
		new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry()).mount(model);
		const body = (): string => model.document.itemList[0]!.body;
		const dot = async (): Promise<void> => {
			for (let tries = 0; tries < 60 && !document.querySelector('button.oi-plot-dot[data-dot="0"]'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
			(document.querySelector('button.oi-plot-dot[data-dot="0"]') as HTMLElement).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		};
		// colored along the theme's gradient: its dot opens the gradient, whose One color opens the color picker in its place
		await dot();
		expect(asked).toEqual(['Gradient']);
		expect(gradientOption!.noneTitle).toBe('The theme’s gradient');
		gradientOption!.color!.open();
		expect(asked).toEqual(['Gradient', 'Color']);
		// No color there: one color, the theme's for the line
		colorOption!.onPick(undefined);
		expect(body()).toBe('F(x, y) = (-y, x) {Gradient: None}');
		// in one color, its dot is the color picker, whose Gradient goes back to a gradient of its own
		await dot();
		expect(asked.at(-1)).toBe('Color');
		colorOption!.gradient!.open();
		gradientOption!.onPick(['#000000', '#ffffff']);
		expect(body()).toBe('F(x, y) = (-y, x) {Gradient: [#000000, #ffffff]}');
		// and the theme's gradient again
		await dot();
		gradientOption!.onPick(undefined);
		expect(body()).toBe('F(x, y) = (-y, x)');
	});

	it('draws again when its width was only passing (a Grid column mid-layout) and the observer never said', async () => {
		const { root } = await mountWith(`${table}Plot {Data: Spending}:\n\t(Category, Amount) {Kind: Bar}\n`);
		for (let tries = 0; tries < 60 && root.querySelectorAll('path[data-bar]').length < 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		const stage = root.querySelector<HTMLElement>('.oi-plot-stage')!;
		// narrow while it draws (a double-click draws it again), its full width right after
		let narrow = true;
		Object.defineProperty(stage, 'clientWidth', { configurable: true, get: () => (narrow ? ((narrow = false), 200) : 480) });
		stage.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		expect(root.querySelector('.oi-plot-svg')!.getAttribute('width')).toBe('200');
		for (let tries = 0; tries < 20 && root.querySelector('.oi-plot-svg')!.getAttribute('width') !== '480'; tries++) await new Promise((resolve) => setTimeout(resolve, 20));
		expect(root.querySelector('.oi-plot-svg')!.getAttribute('width')).toBe('480');
	});

	it('makes each move of the view one step of the note’s Undo, and Redo moves it again', async () => {
		const { model, root } = await mountWith('Plot:\n\ty = x\n');
		const tool = (): HTMLElement => root.querySelector<HTMLElement>('.oi-plot-tool')!;
		expect(tool().querySelector('[data-action="Reset"]')).toBeNull();
		tool().querySelector<HTMLElement>('[data-action="ZoomIn"]')!.click();
		expect(tool().querySelector('[data-action="Reset"]')).not.toBeNull();
		expect(model.undoAction()).toBe('Move the plot');
		model.undo();
		expect(tool().querySelector('[data-action="Reset"]')).toBeNull();
		model.redo();
		expect(tool().querySelector('[data-action="Reset"]')).not.toBeNull();
		// Reset is a step too
		tool().querySelector<HTMLElement>('[data-action="Reset"]')!.click();
		expect(tool().querySelector('[data-action="Reset"]')).toBeNull();
		model.undo();
		expect(tool().querySelector('[data-action="Reset"]')).not.toBeNull();
	});

	it('takes corners for its dots and bars from the plot, then from a line (a length, a kind of the theme’s, or Round)', async () => {
		expect([radiusCss(3), radiusCss('2px'), radiusCss('Card'), radiusCss('Round'), radiusCss('big'), radiusCss(-1)]).toEqual(['3px', '2px', 'var(--oi-radius-card)', '999px', undefined, undefined]);
		const { root } = await mountWith('Plot {DotRadius: 0, BarRadius: Card}:\n\ty = x\n\ty = 2x {DotRadius: Round}\n');
		expect(root.style.getPropertyValue('--oi-plot-dot-radius')).toBe('0px');
		expect(root.style.getPropertyValue('--oi-plot-bar-radius')).toBe('var(--oi-radius-card)');
		const dotList = [...root.querySelectorAll<HTMLElement>('.oi-plot-dot:not([data-empty])')];
		expect(dotList[0]!.getAttribute('style')).not.toContain('--oi-plot-dot-radius');
		expect(dotList[1]!.getAttribute('style')).toContain('--oi-plot-dot-radius:999px');
	});

	it('shows a surface’s colors by height on its dot: its own Gradient, else the theme’s', async () => {
		const { root } = await mountWith('Plot {Dimension: 3}:\n\tz = x y\n\tz = x + y {Gradient: [Blue, Red]}\n\tz = x - y {Color: Green}\n');
		for (let tries = 0; tries < 60 && root.querySelectorAll('.oi-plot-dot:not([data-empty])').length < 3; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		const [theme, own, one] = [...root.querySelectorAll<HTMLElement>('.oi-plot-dot:not([data-empty])')];
		expect(theme!.classList.contains('oi-plot-dot-field')).toBe(true);
		expect(theme!.getAttribute('style')).toContain('--oi-plot-dot:var(--oi-plot-gradient)');
		expect(own!.classList.contains('oi-plot-dot-field')).toBe(true);
		expect(own!.getAttribute('style')).not.toContain('var(--oi-plot-gradient)');
		expect(one!.classList.contains('oi-plot-dot-field')).toBe(false);
	});

	it('colors a field by strength along the theme’s gradient until it has its own, or one color (a Color, or Gradient: None)', async () => {
		const { root } = await mountWith('Plot:\n\tF(x, y) = (-y, x)\n\tG(x, y) = (y, x) {Gradient: None}\n\tH(x, y) = (1, y) {Color: Red}\n');
		const [theme, none, red] = [...root.querySelectorAll<HTMLElement>('.oi-plot-dot:not([data-empty])')];
		expect(theme!.classList.contains('oi-plot-dot-field')).toBe(true);
		expect(theme!.getAttribute('style')).toContain('var(--oi-plot-gradient)');
		// one color: a dot again, the theme's color for the line when it names none
		expect(none!.classList.contains('oi-plot-dot-field')).toBe(false);
		expect(red!.classList.contains('oi-plot-dot-field')).toBe(false);
	});

	it('plays a slider: it moves however small each frame’s step', async () => {
		const original = globalThis.requestAnimationFrame;
		let time = 0;
		const queue: FrameRequestCallback[] = [];
		globalThis.requestAnimationFrame = (callback) => queue.push(callback);
		vi.spyOn(performance, 'now').mockImplementation(() => time);
		try {
			const { root } = await mountWith('Plot:\n\ty = a x\n\ta = 0 {Slider: [0, 10, 1]}\n');
			(root.querySelector('[data-action="Play"]') as HTMLElement).click();
			for (let frame = 0; frame < 120; frame++) {
				time += 16;
				queue.splice(0).forEach((callback) => callback(time));
			}
			expect(Number(root.querySelector('.oi-plot-slider-value')!.textContent)).toBeGreaterThan(3);
		} finally {
			globalThis.requestAnimationFrame = original;
			vi.restoreAllMocks();
		}
	});
});

describe('the data layer: edits of the text', () => {
	it('sets, inserts, and removes lines, and a line’s style', () => {
		expect(setLine('a\nb', 1, 'c')).toBe('a\nc');
		expect(insertLine('a\nb', 0, 'x')).toBe('a\nx\nb');
		expect(insertLine('', -1, 'x')).toBe('x');
		expect(removeLine('a\nb\nc', 1)).toBe('a\nc');
		expect(setLineStyle('y = x {Width: 3}', 0, 'Width', undefined)).toBe('y = x');
		expect(setSliderRange('a = 1', 0, 5, 0, 0.5)).toBe('a = 1 {Slider: [0, 5, 0.5]}');
		expect(setSliderRange('a = 1 {Slider: [0, 5, 0.5]}', 0, -2, 2, undefined)).toBe('a = 1 {Slider: [-2, 2]}');
		expect(replaceSpan('(1, 2)', [{ start: 1, end: 2, text: '3.5' }, { start: 4, end: 5, text: '-1' }])).toBe('(3.5, -1)');
	});
});

describe('the editing layer', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	async function mountPlot(text: string, menu?: unknown) {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(tableModule, true);
		registry.add(plotModule, true);
		if (menu) registry.registerExtension(menuExtension, menu);
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText(text, registry.formatOption());
		const host = new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry());
		host.mount(model);
		for (let tries = 0; tries < 60 && !document.querySelector('.oi-plot svg'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		return { model, root: document.querySelector<HTMLElement>('.oi-plot')! };
	}
	const key = (element: Element, value: string): void => {
		element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
	};

	it('edits a line in place; Enter writes it and starts a new line below', async () => {
		const { model, root } = await mountPlot('Plot:\n\ty = x\n');
		(root.querySelector('.oi-plot-row[data-line="0"]') as HTMLElement).click();
		const input = root.querySelector<HTMLInputElement>('input[data-field="line"]')!;
		expect(input.value).toBe('y = x');
		input.value = 'y = x^2';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		// drawn already, written only on Enter
		expect(model.document.itemList[0]!.body).toBe('y = x');
		key(input, 'Enter');
		expect(model.document.itemList[0]!.body).toBe('y = x^2');
		const next = root.querySelector<HTMLInputElement>('input[data-field="line"]')!;
		expect(next.dataset.line).toBe('1');
		next.value = 'a = 2';
		key(next, 'Enter');
		expect(model.document.itemList[0]!.body).toBe('y = x^2\na = 2');
		// an empty new line goes away on Escape
		key(root.querySelector('input[data-field="line"]')!, 'Escape');
		expect(root.querySelector('input[data-field="line"]')).toBeNull();
		expect(model.document.itemList[0]!.body).toBe('y = x^2\na = 2');
	});

	it('adds a line in the blank line at the end, and an emptied line goes', async () => {
		const { model, root } = await mountPlot('Plot:\n\ty = x\n\ty = 2x\n');
		root.querySelector<HTMLInputElement>('input[data-field="newLine"]')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
		const input = root.querySelector<HTMLInputElement>('input[data-field="line"]')!;
		expect(input.dataset.line).toBe('2');
		input.value = '(1, 2)';
		key(input, 'Escape');
		expect(model.document.itemList[0]!.body).toBe('y = x\ny = 2x');
		(root.querySelector('.oi-plot-row[data-line="1"]') as HTMLElement).click();
		const second = root.querySelector<HTMLInputElement>('input[data-field="line"]')!;
		second.value = '';
		key(second, 'Backspace');
		expect(model.document.itemList[0]!.body).toBe('y = x');
	});

	it('types a slider’s value, and its range and step', async () => {
		const { model, root } = await mountPlot('Plot:\n\ty = a x\n\ta = 1 {Slider: [0, 4]}\n');
		(root.querySelector('[data-action="EditValue"]') as HTMLElement).click();
		const value = root.querySelector<HTMLInputElement>('input[data-field="value"]')!;
		value.value = '6';
		key(value, 'Enter');
		// beyond the range: the range grows to hold it
		expect(model.document.itemList[0]!.body).toBe('y = a x\na = 6 {Slider: [0, 6]}');
		(root.querySelector('[data-action="EditRange"]') as HTMLElement).click();
		const row = root.querySelector('.oi-plot-range')!;
		row.querySelector<HTMLInputElement>('[data-field="min"]')!.value = '-10';
		row.querySelector<HTMLInputElement>('[data-field="max"]')!.value = '10';
		row.querySelector<HTMLInputElement>('[data-field="step"]')!.value = '0.5';
		key(row.querySelector('[data-field="step"]')!, 'Enter');
		expect(model.document.itemList[0]!.body).toBe('y = a x\na = 6 {Slider: [-10, 10, 0.5]}');
	});

	it('offers a line’s options in its menu: dashed, hidden, deleted', async () => {
		const opened: MenuEntry[][] = [];
		const { model, root } = await mountPlot('Plot:\n\tx^2 + y^2 = 9\n\ty = x\n', { open: ({ itemList }: { itemList: MenuEntry[] }) => opened.push(itemList), close: () => undefined, prompt: async () => 'Circle' });
		const pick = (title: string, child?: string): void => {
			const entry = opened.at(-1)!.find((item) => item.title === title)!;
			(child ? entry.childList!.find((item) => item.title === child)! : entry).run!();
		};
		(root.querySelector('[data-more="0"]') as HTMLElement).click();
		pick('Line', 'Dashed');
		expect(model.document.itemList[0]!.body).toBe('x^2 + y^2 = 9 {Style: Dashed}\ny = x');
		(root.querySelector('[data-more="0"]') as HTMLElement).click();
		pick('Hide');
		expect(model.document.itemList[0]!.body).toBe('x^2 + y^2 = 9 {Style: Dashed, Hidden: True}\ny = x');
		(root.querySelector('[data-more="0"]') as HTMLElement).click();
		pick('Label');
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(model.document.itemList[0]!.body).toContain('Label: Circle');
		(root.querySelector('[data-more="1"]') as HTMLElement).click();
		pick('Delete');
		expect(model.document.itemList[0]!.body).not.toContain('y = x');
	});

	it('adds from a menu of what can be added, also by typing /', async () => {
		// the "/" menu: it filters by what is typed after the / while the line keeps the keys
		const opened: { itemList: MenuEntry[]; query: string[]; onClose?(): void }[] = [];
		const queryMenu = {
			open: () => undefined,
			close: () => undefined,
			prompt: async () => undefined,
			openQuery: ({ itemList, onClose }: { itemList: MenuEntry[]; onClose?(): void }) => {
				const entry = { itemList, query: [] as string[], onClose };
				opened.push(entry);
				return { setQuery: (query: string) => entry.query.push(query), place: () => undefined, close: () => entry.onClose?.() };
			},
		};
		const { model, root } = await mountPlot('Plot:\n\ty = x\n', queryMenu);
		root.querySelector<HTMLInputElement>('input[data-field="newLine"]')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
		const input = root.querySelector<HTMLInputElement>('input[data-field="line"]')!;
		input.value = '/po';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		const titleList = opened.at(-1)!.itemList.map((item) => item.title);
		expect(opened.at(-1)!.query).toEqual(['po']);
		// a graph: its own lines, a comment, and the switch to 3D (no chart of a table)
		expect(titleList).toEqual(expect.arrayContaining(['Function', 'Number with a slider', 'Point', 'Curve in x and y', 'Vector field', 'Comment', 'Make it 3D']));
		expect(titleList).not.toContain('Chart a table');
		opened.at(-1)!.itemList.find((item) => item.title === 'Point')!.run!();
		const picked = root.querySelector<HTMLInputElement>('input[data-field="line"]')!;
		expect(picked.value).toBe('P = (1, 2)');
		key(picked, 'Enter');
		expect(model.document.itemList[0]!.body).toBe('y = x\nP = (1, 2)');
		// Esc closes the menu, and the / goes
		const next = root.querySelector<HTMLInputElement>('input[data-field="line"]')!;
		next.value = '/';
		next.dispatchEvent(new Event('input', { bubbles: true }));
		opened.at(-1)!.onClose!();
		expect(root.querySelector<HTMLInputElement>('input[data-field="line"]')!.value).toBe('');
		key(root.querySelector<HTMLInputElement>('input[data-field="line"]')!, 'Escape');
		expect(model.document.itemList[0]!.body).toBe('y = x\nP = (1, 2)');
	});

	it('plays two sliders at once, each stopped on its own', async () => {
		const { model, root } = await mountPlot('Plot:\n\ty = a x + b\n\ta = 1 {Slider: [0, 4]}\n\tb = 0 {Slider: [0, 4]}\n');
		const play = (name: string): HTMLElement => root.querySelector<HTMLElement>(`.oi-plot-row-slider[data-name="${name}"] [data-action="Play"]`)!;
		play('a').click();
		play('b').click();
		await new Promise((resolve) => setTimeout(resolve, 120));
		expect(play('a').getAttribute('aria-label')).toBe('Pause a');
		expect(play('b').getAttribute('aria-label')).toBe('Pause b');
		const moved = (name: string): number => Number(root.querySelector<HTMLInputElement>(`.oi-plot-row-slider[data-name="${name}"] input[type="range"]`)!.value);
		expect(moved('b')).toBeGreaterThan(0);
		// stopping one writes where it stopped; the other plays on
		play('b').click();
		expect(play('b').getAttribute('aria-label')).toBe('Play b');
		expect(play('a').getAttribute('aria-label')).toBe('Pause a');
		expect(model.document.itemList[0]!.body).not.toContain('b = 0 ');
		play('a').click();
	});

	it('shows a comment, draws a field, and sorts out what a plot of one kind can’t draw', async () => {
		const { model, root } = await mountPlot('Plot:\n\t# the flow around a point\n\tF(x, y) = (-y, x) {Gradient: [Blue, Red]}\n\t(1, 2, 3)\n');
		expect(root.querySelector('.oi-plot-comment')!.textContent).toBe('the flow around a point');
		// a 3D point made the plot 3D; Make it 2D leaves it in the list, saying so
		model.setProperty(model.document.itemList[0]!.key, 'Dimension', 2);
		for (let tries = 0; tries < 40 && !root.querySelector('.oi-plot-row-misfit'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		const misfit = document.querySelector('.oi-plot-row-misfit')!;
		expect(misfit.getAttribute('data-line')).toBe('2');
		expect(misfit.querySelector('.oi-plot-misfit')!.textContent).toBe('Drawn in 3D only');
		expect(misfit.querySelector('[data-fix="Space"]')!.textContent).toBe('Make it 3D');
		// the field's arrows, in the gradient's colors
		const arrowPath = [...document.querySelectorAll<SVGPathElement>('.oi-plot svg path[style]')];
		expect(arrowPath.length).toBeGreaterThan(1);
		expect(arrowPath.some((path) => path.getAttribute('style')!.includes('color-mix'))).toBe(true);
		expect(parsePlot('(-y, x)').itemList[0]!.kind).toBe('Field');
		expect(parsePlot('F(x, y, z) = (-y, x, 1)').itemList[0]).toMatchObject({ kind: 'Field', space: true });
		// a chart and a graph line: the line goes into a plot of its own
		const chart = await mountPlot('Table {Title: Gym log}:\n\tDate,Weight\n\t2026-11-01,72\n\t2026-11-02,71\n\nPlot {Data: Gym log}:\n\t(Date, Weight) {Kind: Line}\n\ty = x\n');
		for (let tries = 0; tries < 60 && !document.querySelector('[data-fix="Split"]'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		document.querySelector<HTMLElement>('[data-fix="Split"]')!.click();
		const plotList = chart.model.document.itemList.filter((item) => item.type === 'Plot');
		expect(plotList.map((item) => item.body)).toEqual(['(Date, Weight) {Kind: Line}', 'y = x']);
		expect(plotList[1]!.property.get('Data')).toBe('Gym log');
	});

	it('measures a field’s arrows against its strongest over its sliders’ ranges, so a slider that scales it shows', () => {
		const program = parsePlot('F(x, y) = (a y, -a x)\na = 1 {Slider: [0.5, 2]}');
		const item = program.itemList[0]!;
		const axis = [{ range: [-4, 4] as [number, number], count: 4 }, { range: [-4, 4] as [number, number], count: 4 }];
		const longest = (value: number): number => {
			const evaluated = evaluateProgram(program, new Map([['a', value]]), new Map());
			return Math.max(...gridArrowList(item, evaluated, axis, [], (placeList) => cachedSliderReference(item, evaluated, placeList)).arrowList.map((arrow) => arrow.strength));
		};
		// the strongest arrow is as strong as a is over its range: half at 1, all at 2
		expect(longest(2)).toBeCloseTo(1);
		expect(longest(1)).toBeCloseTo(0.5);
		// without sliders: against the longest in view, as before
		const plain = parsePlot('F(x, y) = (3 y, -3 x)');
		const plainEvaluated = evaluateProgram(plain, new Map(), new Map());
		expect(Math.max(...gridArrowList(plain.itemList[0]!, plainEvaluated, axis, [], (placeList) => cachedSliderReference(plain.itemList[0]!, plainEvaluated, placeList)).arrowList.map((arrow) => arrow.strength))).toBeCloseTo(1);
	});

	it('puts a field’s arrows on the plot’s own grid: they stay put and grow with a zoom, until more fill in', () => {
		const program = parsePlot('F(x, y) = (-y, x)');
		const evaluated = evaluateProgram(program, new Map(), new Map());
		const item = program.itemList[0]!;
		const wide = gridArrowList(item, evaluated, [{ range: [-8, 8], count: 8 }, { range: [-8, 8], count: 8 }]);
		const near = gridArrowList(item, evaluated, [{ range: [-3, 5], count: 8 }, { range: [-4, 4], count: 8 }]);
		// round steps of the plot's numbers, arrows at their multiples
		expect(wide.stepList).toEqual([2, 2]);
		expect(near.stepList).toEqual([1, 1]);
		expect(wide.arrowList.map((arrow) => arrow.at[0])).toContain(2);
		// zoomed in (half the span), a step halves: every arrow before is still where it was
		const key = (arrow: { at: number[] }): string => arrow.at.join(',');
		const nearSet = new Set(near.arrowList.map(key));
		expect(wide.arrowList.filter((arrow) => arrow.at[0]! >= -3 && arrow.at[0]! <= 5 && Math.abs(arrow.at[1]!) <= 4).every((arrow) => nearSet.has(key(arrow)))).toBe(true);
		// only what is in view, the step's multiples from end to end
		expect(wide.arrowList.every((arrow) => Math.abs(arrow.at[0]!) <= 8 && arrow.at[0]! % 2 === 0)).toBe(true);
		expect(new Set(wide.arrowList.map((arrow) => arrow.at[0])).size).toBe(9);
	});

	it('marks the block broken only for a real mistake (not while a line is typed)', async () => {
		const { root } = await mountPlot('Plot:\n\ty = x\n');
		(root.querySelector('.oi-plot-row[data-line="0"]') as HTMLElement).click();
		expect(root.querySelector('[data-oi-problem]')).toBeNull();
	});

	it('reads a table by its title, by bare column names, with units on the axes', async () => {
		const { root } = await mountPlot('Table {Title: Gym log, Column: {Weight: {Unit: kg}}}:\n\tDate,Weight\n\t2026-11-01,72\n\t2026-11-02,71\n\nPlot {Data: Gym log}:\n\t(Date, Weight) {Kind: Line}\n');
		for (let tries = 0; tries < 60 && root.querySelectorAll('.oi-plot-axis-name').length < 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		expect([...root.querySelectorAll('.oi-plot-axis-name')].map((element) => element.textContent)).toEqual(['Date', 'Weight (kg)']);
		expect(root.querySelector('.oi-plot-row')!.textContent).toContain('Weight by Date');
	});
});

describe('r: a polar curve, or a number of yours', () => {
	const kindList = (body: string, polar = true): string[] => parsePlot(body, undefined, polar).itemList.map((item) => `${item.kind}${item.name ? ` ${item.name}` : ''}`);
	it('r = … alone is a polar curve, as before', () => {
		expect(kindList('r = 2')).toEqual(['Polar']);
		expect(kindList('r = 1 + cos(θ)\ny = x')).toEqual(['Polar', 'Explicit y']);
	});
	it('read as a number elsewhere (y = r x(1 - x)), it is that number, with a slider', () => {
		const program = parsePlot('y = r x (1 - x)\nr = 3.2');
		expect(program.itemList.map((item) => item.kind)).toEqual(['Explicit', 'Define']);
		expect(program.itemList[1]!.slider).toBeDefined();
		expect(program.problemList).toEqual([]);
		const evaluated = evaluateProgram(program, new Map(), new Map());
		expect(evaluated.scope.variable.r).toBe(3.2);
	});
	it('with a slider of its own, it is a number; with θ, it stays a curve', () => {
		expect(kindList('r = 2 {Slider: [0, 4]}')).toEqual(['Define r']);
		expect(kindList('r = 1 + cos(θ)\ny = r x')).toEqual(['Polar', 'Explicit y']);
	});
	it('Polar: False: r and θ are names like any other', () => {
		expect(kindList('r = 2\nθ = 0.5\ny = r sin(θ x)', false)).toEqual(['Define r', 'Define θ', 'Explicit y']);
	});
	it('reads a line as Math writes it: \frac, \mu, \sum', () => {
		const program = parsePlot(String.raw`\mu = 2` + '\n' + String.raw`y = \frac{\mu x}{2} + \sum_{k=1}^{3} k`);
		expect(program.problemList).toEqual([]);
		expect(program.itemList.map((item) => item.kind)).toEqual(['Define', 'Explicit']);
		expect(program.itemList[0]!.name).toBe('μ');
		expect(toTex(program.itemList[1]!.right!)).toContain('\\sum_{k=1}^{3}');
	});
});

describe('the box', () => {
	it('reads a shape: 4:3 in 2D, 1:1:0.5 in 3D; nothing else', async () => {
		const { aspectRatioOf } = await import('../src/parse');
		expect(aspectRatioOf('4:3')).toEqual([4, 3]);
		expect(aspectRatioOf('1:1:0.5')).toEqual([1, 1, 0.5]);
		expect(aspectRatioOf('Equal')).toBeUndefined();
		expect(aspectRatioOf('0:1')).toBeUndefined();
	});
	it('a line typed in the list keeps its place in a folder', () => {
		expect(setLine('Folder: A\n\ty = x', 1, 'y = 2x')).toBe('Folder: A\n\ty = 2x');
		expect(setLineStyle('Folder: A\n\ty = x', 1, 'Hidden', true)).toBe('Folder: A\n\ty = x {Hidden: True}');
	});
	it('a line picked with more lines (a field and its point) keeps them all', () => {
		expect(setLine('y = x\n', 1, 'F(x, y) = (y, -x)\n(1, 0) {Flow: F}')).toBe('y = x\nF(x, y) = (y, -x)\n(1, 0) {Flow: F}');
		expect(setLine('Folder: A\n\t', 1, 'x_{n+1} = cos(x_n) {Cobweb}\nx_0 = 0.2')).toBe('Folder: A\n\tx_{n+1} = cos(x_n) {Cobweb}\n\tx_0 = 0.2');
	});
	it('a line dragged to another place, into a folder or out of one; a folder with its lines', () => {
		const body = 'y = x\nFolder: A\n\ty = 2x\n\ty = 3x\ny = 4x';
		// down past the folder, out of nothing into nothing
		expect(moveLines(body, 0, 1, 5, '')).toBe('Folder: A\n\ty = 2x\n\ty = 3x\ny = 4x\ny = x');
		// into the folder, at its end (dropped on its name)
		expect(moveLines(body, 4, 5, 4, '\t')).toBe('y = x\nFolder: A\n\ty = 2x\n\ty = 3x\n\ty = 4x');
		// out of the folder, to the top
		expect(moveLines(body, 2, 3, 0, '')).toBe('y = 2x\ny = x\nFolder: A\n\ty = 3x\ny = 4x');
		// the folder and its lines, below the last line
		expect(moveLines(body, 1, 4, 5, '')).toBe('y = x\ny = 4x\nFolder: A\n\ty = 2x\n\ty = 3x');
		// a folder into another: its lines go one step further in
		expect(moveLines('Folder: B\nFolder: A\n\ty = x', 1, 3, 1, '\t')).toBe('Folder: B\n\tFolder: A\n\t\ty = x');
		// where it was: nothing moves
		expect(moveLines(body, 0, 1, 1, '')).toBe(body);
		const program = parsePlot(moveLines(body, 4, 5, 4, '\t'));
		expect([...program.folderMap]).toEqual([[2, 1], [3, 1], [4, 1]]);
	});
});

describe('an equation let go on a plot', () => {
	it('is a line of it; other blocks stay blocks', () => {
		const join = plotModule.blockTypeList![0]!.join!;
		expect(join('y = x', { type: 'Math', body: 'y = x^2\n' })).toBe('y = x\ny = x^2');
		expect(join('', { type: 'Math', body: 'y = 1' })).toBe('y = 1');
		expect(join('y = x', { type: 'Text', body: 'y = x^2' })).toBeUndefined();
	});
});
