// The drawing tool draws a Board exactly as the note does (bonds, wedges, hashes, dashes, double bonds,
// lone pairs, colors), and the leaving group's short curved arrow is an arc whose bend handle can be dragged.

import { expect, test, type Locator } from '@playwright/test';
import { addSource, noError, openNote, sourceText, start } from './helper';

/** A thing's box on screen, once it is there (a box asked for too early is null). */
async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
	await locator.waitFor();
	const box = await locator.boundingBox();
	if (!box) throw new Error('no box');
	return box;
}

interface Drawn {
	/** Bond lines and wedge corners, dot centres, and label places, in em (screen px ÷ px per em). */
	lineList: number[][];
	polygonList: number[][];
	dotList: number[][];
	textList: { at: number[]; text: string; fill: string }[];
}

/** What is drawn in the SVG groups of `root` that hold atoms and bonds, in em on screen. */
async function drawnIn(root: Locator, groupSelector: string): Promise<Drawn> {
	return root.evaluate((element, groupSelector) => {
		const result: Drawn = { lineList: [], polygonList: [], dotList: [], textList: [] };
		for (const group of element.querySelectorAll<SVGGraphicsElement>(groupSelector)) {
			for (const shape of group.querySelectorAll<SVGGraphicsElement>('.oi-chem-bond line, .oi-chem-bond polygon, .oi-chem-electron circle, text.oi-chem-atom')) {
				const matrix = shape.getScreenCTM()!;
				// px per em on screen: one SVG unit of the drawing is 1em
				const em = Math.hypot(matrix.a, matrix.b);
				const at = (x: number, y: number): number[] => {
					const point = new DOMPoint(x, y).matrixTransform(matrix);
					return [point.x / em, point.y / em];
				};
				const number = (name: string): number => Number(shape.getAttribute(name));
				if (shape.tagName === 'line') result.lineList.push([...at(number('x1'), number('y1')), ...at(number('x2'), number('y2'))]);
				else if (shape.tagName === 'polygon') result.polygonList.push(shape.getAttribute('points')!.trim().split(/\s+/).flatMap((pair) => at(...(pair.split(',').map(Number) as [number, number]))));
				else if (shape.tagName === 'circle') result.dotList.push(at(number('cx'), number('cy')));
				else result.textList.push({ at: at(number('x'), number('y')), text: shape.textContent ?? '', fill: getComputedStyle(shape).fill });
			}
		}
		return result;
	}, groupSelector);
}

/** Every item of one list has one in the other within `tolerance` em, once both are moved so that `origin` meets. */
function mismatch(name: string, page: number[][], editor: number[][], pageOrigin: number[], editorOrigin: number[], tolerance: number): string[] {
	const shift = (list: number[][], origin: number[]): number[][] => list.map((item) => item.map((value, index) => value - origin[index % 2]!));
	const left = shift(page, pageOrigin);
	const right = shift(editor, editorOrigin);
	const problem: string[] = [];
	if (left.length !== right.length) problem.push(`${name}: ${left.length} in the note, ${right.length} in the editor`);
	const close = (a: number[], b: number[]): boolean => a.length === b.length && a.every((value, index) => Math.abs(value - b[index]!) <= tolerance);
	for (const item of left) if (!right.some((other) => close(item, other))) problem.push(`${name} at ${item.map((value) => value.toFixed(2)).join(', ')} is not in the editor`);
	return problem;
}

test('the drawing tool draws a Board as the note does: trims, lines, dots, wedges, hashes, dashes, double bonds, colors', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(
		page,
		[
			'Board:',
			'\tChem {X: 0, Y: 30}: O@o^-:3',
			'\tChem {X: 90, Y: 0}: H >35 C@c (-0[Dashed] Br@br) (-100 H) <:250 H',
			'\tChem {X: 0, Y: 150}: C -0 C (=90 O) -0 N[Accent]',
			'\tChem {X: 200, Y: 130}: &1 =30 -330 =270 -210 =150 -&1',
			'\tArrow {From: o.lp, To: c}:',
		].join('\n'),
	);
	const board = page.locator('#note .oi-frame[data-oi-type="Board"]').last();
	await board.locator('.oi-chem-svg').first().waitFor();
	const note = await drawnIn(board, '.oi-chem-svg');
	await board.hover();
	await board.locator('.oi-board-edit').click();
	await page.locator('.oi-tool-bar [data-tool="Chem"]').click();
	const canvas = page.locator('.oi-draw-canvas');
	await canvas.locator('.oi-draw-molecule').waitFor();
	// the same scale as the note's, so 1px is the same on both
	const tool = await drawnIn(page.locator('.oi-draw-stage'), '.oi-draw-molecule');
	expect(note.lineList.length).toBeGreaterThan(10);
	expect(note.polygonList.length).toBeGreaterThanOrEqual(1);
	expect(note.dotList).toHaveLength(6);
	// both moved so the hydroxide's label meets; then everything else must meet too, within about 1px (1/16 em)
	const origin = (drawn: Drawn): number[] => drawn.textList.find((text) => text.text.startsWith('O'))!.at;
	const tolerance = 1 / 16;
	const problem = [
		...mismatch('bond line', note.lineList, tool.lineList, origin(note), origin(tool), tolerance),
		...mismatch('wedge', note.polygonList, tool.polygonList, origin(note), origin(tool), tolerance),
		...mismatch('dot', note.dotList, tool.dotList, origin(note), origin(tool), tolerance),
		...mismatch(
			'label',
			note.textList.map((text) => text.at),
			tool.textList.map((text) => text.at),
			origin(note),
			origin(tool),
			tolerance,
		),
	];
	expect(problem, problem.join('\n')).toEqual([]);
	// the theme's colors: each label the same color in both (the Accent nitrogen too)
	const colorOf = (drawn: Drawn): string[] => drawn.textList.map((text) => `${text.text} ${text.fill}`).sort();
	expect(colorOf(tool)).toEqual(colorOf(note));
	noError(errorList);
});

/** The arrow whose end (or start) is nearest `near` (the leaving group's ends at the Br): its start, middle, and end on screen. */
async function arrowNear(root: Locator, selector: string, near: { x: number; y: number }, which: 'Start' | 'End' = 'End'): Promise<{ start: { x: number; y: number }; middle: { x: number; y: number }; end: { x: number; y: number } }> {
	return root.evaluate(
		(element, { selector, near, which }) => {
			const at = (path: SVGPathElement, length: number): { x: number; y: number } => {
				const point = path.getPointAtLength(length).matrixTransform(path.getScreenCTM()!);
				return { x: point.x, y: point.y };
			};
			const away = (path: SVGPathElement): number => {
				const end = at(path, which === 'End' ? path.getTotalLength() : 0);
				return Math.hypot(end.x - near.x, end.y - near.y);
			};
			const path = [...element.querySelectorAll<SVGPathElement>(selector)].sort((left, right) => away(left) - away(right))[0]!;
			const total = path.getTotalLength();
			return { start: at(path, 0), middle: at(path, total / 2), end: at(path, total) };
		},
		{ selector, near, which },
	);
}

test('on the page, an arrow follows a block Alt-dragged on its Board before it is let go', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Chemistry.oi');
	// the mechanism's Board (the one with the hydroxide)
	const board = page.locator('#note .oi-frame[data-oi-type="Board"]').filter({ has: page.locator('text.oi-chem-atom', { hasText: /^OH/ }) }).first();
	await board.locator('.oi-arrow-svg path').first().waitFor({ state: 'attached' });
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	await page.waitForTimeout(300);
	await board.scrollIntoViewIfNeeded();
	await page.waitForTimeout(200);
	// the hydroxide's block, and the arrow from its lone pair
	const hydroxide = board.locator('text.oi-chem-atom', { hasText: /^OH/ }).first();
	const box = (await boxOf(hydroxide));
	const grab = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	const before = await arrowNear(board, '.oi-arrow-svg path', grab, 'Start');
	await page.keyboard.down('Alt');
	await page.mouse.move(grab.x, grab.y);
	await page.mouse.down();
	await page.mouse.move(grab.x + 6, grab.y + 2, { steps: 2 });
	// at every step: the block under the pointer (no twitch), and the arrow's start with it
	let during = before;
	for (const [dx, dy] of [[14, 5], [26, 10], [40, 16], [33, 22], [40, 16]] as const) {
		await page.mouse.move(grab.x + dx, grab.y + dy, { steps: 3 });
		await page.waitForTimeout(80);
		const held = await boxOf(hydroxide);
		expect(Math.abs(held.x + held.width / 2 - (grab.x + dx)), `block at ${dx}, ${dy}`).toBeLessThan(2);
		expect(Math.abs(held.y + held.height / 2 - (grab.y + dy)), `block at ${dx}, ${dy}`).toBeLessThan(2);
		during = await arrowNear(board, '.oi-arrow-svg path', { x: before.start.x + dx, y: before.start.y + dy }, 'Start');
		expect(Math.abs(during.start.x - before.start.x - dx), `arrow at ${dx}, ${dy}`).toBeLessThan(4);
		expect(Math.abs(during.start.y - before.start.y - dy), `arrow at ${dx}, ${dy}`).toBeLessThan(4);
	}
	// well out past the Board's left edge (to grow it): still a move on the Board, not a drop between blocks
	const area = (await boxOf(board.locator('.oi-board-area').first()));
	const outside = { x: area.x - 150, y: grab.y + 16 };
	await page.mouse.move(outside.x, outside.y, { steps: 8 });
	await page.waitForTimeout(80);
	expect(await page.evaluate(() => document.getElementById('dropLine')!.hidden)).toBe(true);
	const out = await boxOf(hydroxide);
	expect(Math.abs(out.x + out.width / 2 - outside.x)).toBeLessThan(2);
	// and back
	await page.mouse.move(grab.x + 40, grab.y + 16, { steps: 8 });
	await page.waitForTimeout(80);
	await page.mouse.up();
	await page.keyboard.up('Alt');
	await page.waitForTimeout(300);
	const after = await arrowNear(board, '.oi-arrow-svg path', { x: before.start.x + 40, y: before.start.y + 16 }, 'Start');
	expect(Math.abs(after.start.x - during.start.x)).toBeLessThan(4);
	noError(errorList);
});

/** The first Br's label box and the arrow ending nearest it, read at one moment (so a scroll between can't split them). */
async function leavingGroup(root: Locator, pathSelector: string): Promise<{ box: { x: number; y: number; width: number; height: number }; start: { x: number; y: number }; middle: { x: number; y: number }; end: { x: number; y: number } }> {
	return root.evaluate((element, pathSelector) => {
		const bromine = [...element.querySelectorAll<SVGTextElement>('text.oi-chem-atom')].find((text) => text.textContent === 'Br')!;
		const rect = bromine.getBoundingClientRect();
		const near = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
		const at = (path: SVGPathElement, length: number): { x: number; y: number } => {
			const point = path.getPointAtLength(length).matrixTransform(path.getScreenCTM()!);
			return { x: point.x, y: point.y };
		};
		const away = (path: SVGPathElement): number => {
			const end = at(path, path.getTotalLength());
			return Math.hypot(end.x - near.x, end.y - near.y);
		};
		const path = [...element.querySelectorAll<SVGPathElement>(pathSelector)].sort((left, right) => away(left) - away(right))[0]!;
		return { box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, start: at(path, 0), middle: at(path, path.getTotalLength() / 2), end: at(path, path.getTotalLength()) };
	}, pathSelector);
}

test('the leaving group arrow arcs up from the bond and comes down onto Br, and its bend handle drags its Curve', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Chemistry.oi');
	// the mechanism's Board (the one with the hydroxide)
	const board = page.locator('#note .oi-frame[data-oi-type="Board"]').filter({ has: page.locator('text.oi-chem-atom', { hasText: /^OH/ }) }).first();
	// (a straight arrow's path has no height, so it counts as hidden: wait for it to be there)
	await board.locator('.oi-arrow-svg path').first().waitFor({ state: 'attached' });
	// fonts in, and the Board laid out again for them
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	await page.waitForTimeout(300);
	// on the page: the head comes down onto the Br's label, from above
	await board.scrollIntoViewIfNeeded();
	const { box: brBox, ...pageArrow } = await leavingGroup(board, '.oi-arrow-svg path');
	expect(pageArrow.end.x).toBeGreaterThan(brBox.x + brBox.width * 0.3);
	expect(pageArrow.end.y).toBeLessThan(brBox.y + brBox.height / 2);
	expect(pageArrow.start.x).toBeLessThan(brBox.x);

	await board.hover();
	await board.locator('.oi-board-edit').click();
	await page.locator('.oi-tool-bar [data-tool="Chem"]').click();
	const canvas = page.locator('.oi-draw-canvas');
	await canvas.locator('.oi-draw-molecule').waitFor();
	await page.waitForTimeout(300);
	// drawn in place: the same landing, where the note has it
	const { box: toolBox, ...toolArrow } = await leavingGroup(page.locator('.oi-draw-stage'), '.oi-arrow-shape path');
	const center = (box: { x: number; y: number; width: number; height: number }): { x: number; y: number } => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
	expect(toolArrow.end.x).toBeGreaterThan(toolBox.x + toolBox.width * 0.3);
	expect(toolArrow.end.y).toBeLessThan(toolBox.y + toolBox.height / 2);

	// pick the arrow (the bar's Select, a click on its curve), then drag its bend handle outward
	await page.keyboard.press('v');
	await page.waitForTimeout(400);
	const middle = (await leavingGroup(board, '.oi-arrow-svg path')).middle;
	await page.mouse.click(middle.x, middle.y);
	const handle = page.locator('.oi-tool-box [data-handle="Bend"]');
	await handle.waitFor();
	const handleBox = (await boxOf(handle));
	const from = page.locator('.oi-tool-box [data-handle="From"]');
	const to = page.locator('.oi-tool-box [data-handle="To"]');
	const at = center(handleBox);
	// the handle is clear of both ends
	for (const end of [from, to]) {
		const point = center((await boxOf(end)));
		expect(Math.hypot(point.x - at.x, point.y - at.y)).toBeGreaterThanOrEqual(13);
	}
	const arrowLine = (source: string): string => source.split('\n').find((line) => line.includes('From: cb'))!;
	await page.mouse.move(at.x, at.y);
	await page.mouse.down();
	await page.mouse.move(at.x, at.y + 10, { steps: 4 });
	await page.mouse.move(at.x, at.y + 24, { steps: 4 });
	await page.mouse.up();
	await page.waitForTimeout(200);
	const after = arrowLine(await sourceText(page));
	expect(after).toContain('From: cb');
	expect(after).toContain('To: br');
	expect(after).not.toContain('Curve: 70');
	expect(after).toMatch(/Curve: -?\d+/);
	noError(errorList);
});
