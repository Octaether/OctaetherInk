// One Board everywhere: a canvas, pages, and a Board in a document share the bar of tools. Typing, shapes and the arrows
// that follow them, any block from /, the pen, chemistry drawn in place, page layouts that keep every block, text that
// goes along an arrow, and blocks dragged onto a Board; each undone with Ctrl+Z.

import { expect, test, type Page } from '@playwright/test';
import { addSource, noError, openNote, sourceText, start, undo } from './helper';

/** A new empty note, its page layout chosen on its empty page. */
async function newNote(page: Page, layout?: 'Canvas' | 'Page'): Promise<void> {
	await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	if (!layout) return;
	await page.locator(`.layout-choice[data-action="${layout}"]`).click();
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	// (the pens' code comes right after the bar)
	await page.waitForTimeout(400);
}

async function drag(page: Page, list: readonly [number, number][]): Promise<void> {
	await page.mouse.move(list[0]![0], list[0]![1]);
	await page.mouse.down();
	for (const [x, y] of list.slice(1)) await page.mouse.move(x, y, { steps: 8 });
	await page.mouse.up();
	await page.waitForTimeout(250);
}

/** The note's blocks, without its header. */
const bodyOf = async (page: Page): Promise<string> => (await sourceText(page)).replace(/^---\n[\s\S]*?\n---\n+/, '').trim();
const frame = (page: Page, type: string) => page.locator(`#note > .oi-frame[data-oi-type="${type}"]`);

async function pageLayout(page: Page, title: string): Promise<void> {
	await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
	await page.keyboard.press('Control+p');
	await page.locator('.palette-input').fill(`Page layout: ${title}`);
	await page.waitForTimeout(150);
	await page.keyboard.press('Enter');
	await page.waitForTimeout(900);
}

test('a canvas: text where you double-click, shapes, the next one from a dot, arrows that follow, a label that goes along one', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	// the window is the canvas: it goes on every way, and nothing scrolls
	await expect(page.locator('#page')).toHaveAttribute('data-oi-canvas', '');
	await page.mouse.dblclick(420, 600);
	await page.keyboard.type('hello');
	await page.keyboard.press('Escape');
	await expect(frame(page, 'Text')).toHaveText('hello');
	await page.mouse.click(1250, 400);
	await page.keyboard.press('s');
	await drag(page, [[700, 250], [860, 330]]);
	await page.keyboard.type('Ready?');
	await page.keyboard.press('Escape');
	// Esc: the shape is picked, its dots around it; a click on one makes the next
	await page.locator('.oi-tool-connect[data-side="south"]').click();
	await page.keyboard.type('Go');
	await page.keyboard.press('Escape');
	await expect(frame(page, 'Shape')).toHaveCount(2);
	await expect(frame(page, 'Arrow')).toHaveCount(1);
	const line = page.locator('.oi-arrow-svg path').first();
	const before = (await line.boundingBox())!;
	const go = (await frame(page, 'Shape').nth(1).boundingBox())!;
	// dragged: the arrow follows before it is let go
	await page.mouse.move(go.x + 20, go.y + 20);
	await page.mouse.down();
	await page.mouse.move(go.x + 220, go.y + 120, { steps: 8 });
	await page.waitForTimeout(120);
	expect((await line.boundingBox())!.width).toBeGreaterThan(before.width + 60);
	await page.mouse.up();
	await page.waitForTimeout(250);
	// the word let go near the arrow goes along it, on the side it was let go
	await page.keyboard.press('Escape');
	const arrow = (await page.locator('.oi-arrow-svg').first().boundingBox())!;
	const word = (await frame(page, 'Text').boundingBox())!;
	await page.mouse.click(word.x + 10, word.y + 10);
	await drag(page, [[word.x + 10, word.y + 10], [arrow.x + 20, arrow.y + arrow.height / 2]]);
	const text = await bodyOf(page);
	expect(text).toMatch(/Arrow \{From: \^[a-z0-9]+\.south, To: \^[a-z0-9]+, Route: Elbow\}:\n\thello \{Side: (?:Above|Below)/);
	expect(text).not.toMatch(/hello \{[^}]*X:/);
	noError(errorList);
});

test('a canvas pans and zooms, a table from / is used in place, and Ctrl+Z takes each step back', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	await page.mouse.move(600, 300);
	await page.keyboard.press('/');
	await page.locator('.menu-search').fill('table');
	await page.waitForTimeout(150);
	await page.keyboard.press('Enter');
	// it goes where the next click is
	await page.mouse.click(600, 300);
	await expect(frame(page, 'Table')).toBeVisible();
	await page.waitForTimeout(400);
	// its cells are used right there: typed in
	await expect(frame(page, 'Table')).toHaveAttribute('data-oi-entered', '');
	await page.mouse.click(1250, 700);
	const before = (await frame(page, 'Table').boundingBox())!;
	await page.mouse.move(800, 600);
	await page.mouse.wheel(100, 60);
	await page.waitForTimeout(150);
	const panned = (await frame(page, 'Table').boundingBox())!;
	expect(panned.x - before.x).toBeCloseTo(-100, 0);
	expect(panned.y - before.y).toBeCloseTo(-60, 0);
	await page.keyboard.down('Control');
	await page.mouse.wheel(0, 200);
	await page.keyboard.up('Control');
	await page.waitForTimeout(150);
	expect((await frame(page, 'Table').boundingBox())!.width).toBeLessThan(before.width * 0.7);
	await page.locator('[data-zoom="Reset"]').click();
	expect((await frame(page, 'Table').boundingBox())!.width).toBeCloseTo(before.width, 0);
	await undo(page);
	await expect(frame(page, 'Table')).toHaveCount(0);
	noError(errorList);
});

test('pages: one more, a roll and back, ink on them; a click on a stroke picks it and never opens its numbers', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Page');
	const sheet = page.locator('#note > .oi-board-pages > .oi-board-page');
	await expect(sheet).toHaveCount(1);
	// blank, with no lines and nothing typed on it
	await expect(sheet).not.toHaveAttribute('data-oi-lines', /.+/);
	await expect(page.locator('#note .oi-frame')).toHaveCount(0);
	await page.keyboard.press('p');
	await drag(page, [[560, 420], [640, 450], [720, 420]]);
	await page.keyboard.press('v');
	await page.mouse.click(600, 435);
	await expect(page.locator('.oi-tool-box')).toBeVisible();
	await expect(page.locator('#note [data-oi-editing]')).toHaveCount(0);
	await page.keyboard.press('Escape');
	const add = page.locator('.oi-board-page-add');
	await add.scrollIntoViewIfNeeded();
	await add.click();
	await expect(sheet).toHaveCount(2);
	await page.locator('.oi-view-bar .oi-board-setup').click();
	await expect(page.locator('.oi-setup [data-size="A4"]')).toHaveAttribute('aria-pressed', 'true');
	await page.locator('.oi-setup [data-unit="px"]').click();
	await expect(page.locator('.oi-setup [data-side="width"]')).toHaveValue('794');
	// a roll: the same pages with nothing between them; one more makes it longer
	await page.locator('.oi-setup [data-roll="true"]').click();
	await page.keyboard.press('Escape');
	await expect(page.locator('.oi-setup')).toHaveCount(0);
	const gap = () => sheet.evaluateAll((list) => list.slice(1).map((item, index) => Math.round(item.getBoundingClientRect().top - list[index]!.getBoundingClientRect().bottom)));
	expect(await gap()).toEqual([0]);
	await add.scrollIntoViewIfNeeded();
	await add.click();
	expect(await gap()).toEqual([0, 0]);
	expect(await sourceText(page)).toContain('Layout: Board {Paper: Page, PageCount: 3, Roll: True}');
	noError(errorList);
});

test('a page layout changed keeps every block, and an empty one leaves nothing behind', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Page');
	await pageLayout(page, 'Flow');
	await expect(page.locator('.oi-board-pages, .oi-board-page-add, .oi-tool-bar')).toHaveCount(0);
	await expect(page.locator('#page')).not.toHaveAttribute('data-oi-canvas', '');
	await addSource(page, '# Title\n\n- one\n- two\n\nMath: E = mc^2\n\nEnd');
	const before = await sourceText(page);
	await pageLayout(page, 'Canvas');
	await expect(page.locator('#note > .oi-frame')).toHaveCount(4);
	const top = await page.locator('#note > .oi-frame').evaluateAll((list) => list.map((element) => element.getBoundingClientRect().top));
	expect([...top].sort((left, right) => left - right)).toEqual(top);
	await pageLayout(page, 'Page');
	await expect(page.locator('#note .oi-board-page')).toHaveCount(1);
	await pageLayout(page, 'Flow');
	const words = (text: string): string => text.replace(/\n+/g, '\n');
	expect(words(await sourceText(page))).toBe(words(before));
	noError(errorList);
});

test('chemistry is drawn right on the canvas: a bond over a bond doubles it, the structure turns and scales, its tools are the second row', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	await page.keyboard.press('c');
	const canvas = page.locator('.oi-draw-here .oi-draw-canvas');
	await expect(canvas).toBeVisible();
	await expect(page.locator('.oi-tool-option [data-group="Bond"]')).toBeVisible();
	await page.mouse.click(700, 400);
	await expect(canvas.locator('[data-bond]')).not.toHaveCount(0);
	await drag(page, [[700, 400], [733, 381]]);
	await drag(page, [[700, 400], [733, 381]]);
	// N on the atom under the pointer
	await page.mouse.move(700, 400);
	await page.keyboard.press('n');
	await page.waitForTimeout(200);
	await page.keyboard.press('Escape');
	await page.locator('.oi-tool-bar [data-tool="Select"]').click();
	await expect(frame(page, 'Chem')).toBeVisible();
	const box = (await frame(page, 'Chem').boundingBox())!;
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	const turn = (await page.locator('.oi-tool-handle[data-handle="Rotate"]').boundingBox())!;
	await page.waitForTimeout(500);
	// to its right: a quarter turn
	await drag(page, [[turn.x + 12, turn.y + 12], [box.x + box.width / 2 + 60, box.y + box.height / 2]]);
	const corner = (await page.locator('.oi-tool-handle[data-handle="SE"]').boundingBox())!;
	await drag(page, [[corner.x + 5, corner.y + 5], [corner.x + 45, corner.y + 35]]);
	const text = await bodyOf(page);
	expect(text).toMatch(/^Chem \{X: [-\d.]+, Y: [-\d.]+, Scale: [\d.]+\}: N #[\d.]+$/);
	expect(text).not.toMatch(/#30$/);
	noError(errorList);
});

test('a mechanism in a document: drawn anywhere beside it, nothing moves meanwhile, Ctrl+Z takes it back, its bottom edge makes it taller', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page);
	await addSource(page, 'Board:\n\tChem {X: 0, Y: 0}: -[:30]-[:-30]OH\n\tArrow {X: 130, Y: 20, Length: 70}:\n\n\nAfter it.');
	const board = frame(page, 'Board');
	const chem = board.locator('.oi-frame[data-oi-type="Chem"]');
	await board.hover();
	await board.locator('.oi-board-edit').click();
	await page.waitForTimeout(300);
	const placeOf = async () => (await chem.first().boundingBox())!;
	const before = await placeOf();
	await page.keyboard.press('c');
	await expect(page.locator('.oi-draw-here .oi-draw-canvas')).toBeVisible();
	await page.waitForTimeout(300);
	const area = (await board.locator('.oi-board-area').boundingBox())!;
	// the whole width of the column is the Board's: far to the right of what was on it
	await page.mouse.click(area.x + area.width - 60, area.y + 40);
	await expect(chem).toHaveCount(2);
	await page.mouse.click(area.x + 30, area.y + area.height - 20);
	await expect(chem).toHaveCount(3);
	await page.waitForTimeout(200);
	expect(await placeOf()).toEqual(before);
	// the focus is in the drawing: the keys work there too
	await page.keyboard.press('Control+z');
	await expect(chem).toHaveCount(2);
	await page.keyboard.press('Control+z');
	await expect(chem).toHaveCount(1);
	await page.keyboard.press('Control+Shift+z');
	await expect(chem).toHaveCount(2);
	// so do the bar's own buttons
	await page.locator('.oi-tool-bar [data-do="Undo"]').click();
	await expect(chem).toHaveCount(1);
	await page.locator('.oi-tool-bar [data-do="Redo"]').click();
	await expect(chem).toHaveCount(2);
	const edge = (await board.locator('.oi-board-resize').boundingBox())!;
	await drag(page, [[edge.x + edge.width / 2, edge.y + 7], [edge.x + edge.width / 2, edge.y + 107]]);
	expect(await sourceText(page)).toMatch(/Board \{Height: \d+\}:/);
	noError(errorList);
});

test('chemistry’s tools are there before any Board is; a click makes one with a bond on it', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page);
	await page.keyboard.press('Control+Alt+p');
	await page.locator('.oi-tool-bar [data-tool="Chem"]').click();
	await expect(page.locator('.oi-tool-option [data-group="Ring"]')).toBeVisible();
	await page.mouse.click(620, 460);
	await expect(page.locator('#note .oi-board-area .oi-frame[data-oi-type="Chem"]')).toHaveCount(1);
	noError(errorList);
});

test('a block declared on a canvas stays where it was typed, one left empty too, its name shown; a stray double-click leaves nothing', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	await page.mouse.dblclick(900, 400);
	await page.keyboard.type('Math: ');
	await page.waitForTimeout(400);
	await page.keyboard.type('x^2');
	await page.keyboard.press('Escape');
	await page.mouse.click(1250, 300);
	const text = await bodyOf(page);
	expect(text).toMatch(/^Math \{X: [\d.]+, Y: -?[\d.]+\}: x\^2$/);
	await page.mouse.dblclick(600, 500);
	await page.waitForTimeout(300);
	await page.mouse.click(1250, 300);
	expect(await bodyOf(page)).toBe(text);
	await page.mouse.dblclick(600, 600);
	await page.keyboard.type('Math: ');
	await page.waitForTimeout(400);
	await page.mouse.click(1250, 300);
	await page.waitForTimeout(200);
	expect(await bodyOf(page)).toMatch(/\n\nMath \{X: -?[\d.]+, Y: -?[\d.]+\}:$/);
	// it is there to see and to drag
	const empty = page.locator('#note > .oi-frame[data-oi-empty="Math:"]');
	const at = (await empty.boundingBox())!;
	expect(at.height).toBeGreaterThan(24);
	await drag(page, [[at.x + 20, at.y + at.height / 2], [at.x + 120, at.y + at.height / 2 - 60]]);
	expect((await empty.boundingBox())!.x - at.x).toBeCloseTo(100, -1);
	// words taken out of a text that was there: it stays, named
	await page.mouse.dblclick(600, 300);
	await page.keyboard.type('here');
	await page.mouse.click(1250, 300);
	const words = (await frame(page, 'Text').boundingBox())!;
	await page.mouse.dblclick(words.x + 10, words.y + 10);
	await page.waitForTimeout(300);
	await page.keyboard.press('Control+a');
	await page.keyboard.press('Delete');
	await page.mouse.click(1250, 300);
	await page.waitForTimeout(200);
	await expect(page.locator('#note > .oi-frame[data-oi-empty="Text:"]')).toHaveCount(1);
	noError(errorList);
});

test('shapes one after another with the same tool, corners rounded by a dot, arrows with sharp corners and open heads, turned in steps', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	await page.keyboard.press('s');
	await drag(page, [[400, 300], [540, 370]]);
	await page.keyboard.type('one');
	await drag(page, [[700, 420], [840, 490]]);
	await page.keyboard.type('two');
	await page.keyboard.press('Escape');
	await expect(page.locator('.oi-tool-turn')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(frame(page, 'Shape')).toHaveCount(2);
	await expect(page.locator('html')).toHaveAttribute('data-oi-tool', 'Shape');
	await page.keyboard.press('a');
	for (const look of ['[data-route="Sharp"]', '[data-tip="Open"]', '[data-dash="Dashed"]']) await page.locator(`.oi-tool-option ${look}`).click();
	await drag(page, [[470, 335], [770, 455]]);
	expect(await bodyOf(page)).toMatch(/Arrow \{From: \^\w+, To: \^\w+, Route: Elbow, Radius: 0, Tip: Open, Dash: Dashed\}:/);
	await page.keyboard.press('v');
	await page.mouse.click(430, 320);
	const dot = (await page.locator('[data-handle="Radius"]').boundingBox())!;
	await drag(page, [[dot.x + 5, dot.y + 5], [dot.x + 90, dot.y + 5]]);
	const turn = (await page.locator('.oi-tool-turn').boundingBox())!;
	await page.mouse.move(turn.x + 12, turn.y + 12);
	await page.mouse.down();
	await page.mouse.move(530, 290, { steps: 8 });
	await expect(page.locator('.oi-tool-angle')).toHaveText('60°');
	await page.keyboard.down('Control');
	await page.mouse.move(531, 290);
	await expect(page.locator('.oi-tool-angle')).not.toHaveText(/0°|5°/);
	await page.keyboard.up('Control');
	await page.mouse.move(530, 290);
	await page.mouse.up();
	await page.waitForTimeout(300);
	expect(await bodyOf(page)).toMatch(/Shape \^\w+ \{[^}]*Radius: Full, Rotate: 60\}: one/);
	noError(errorList);
});

test('the bar is where the theme puts it, goes to the side it is dragged to and stays there, clear of the Dock theme’s own bar', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Dock' } });
	await newNote(page, 'Canvas');
	const bar = page.locator('.oi-tool-bar');
	// the Dock theme has it at the bottom, over its own bar, as every theme does
	await expect(bar).toHaveAttribute('data-dock', 'Bottom');
	expect((await page.locator('.oi-tool-row').boundingBox())!.y + 30).toBeLessThan((await page.locator('.ribbon').boundingBox())!.y);
	await page.keyboard.press('p');
	const grip = (await page.locator('.oi-tool-grip').boundingBox())!;
	await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
	await page.mouse.down();
	await page.mouse.move(500, 450, { steps: 10 });
	// the four places it can go show while it is held
	await expect(page.locator('.oi-tool-dock')).toHaveCount(4);
	await page.mouse.move(20, 450, { steps: 6 });
	await expect(bar).toHaveAttribute('data-dock', 'Left');
	await page.mouse.up();
	await expect(page.locator('.oi-tool-dock')).toHaveCount(0);
	// standing, its second row beside it, the colors one under another
	const left = (await page.locator('.oi-tool-row').boundingBox())!;
	expect(left.x).toBeLessThan(40);
	expect(left.height).toBeGreaterThan(left.width * 4);
	const strip = (await page.locator('.oi-tool-color').boundingBox())!;
	expect(strip.height).toBeGreaterThan(strip.width * 3);
	await page.reload();
	await page.waitForTimeout(800);
	await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="Sample"]')?.click());
	await page.waitForTimeout(800);
	await newNote(page, 'Canvas');
	await expect(bar).toHaveAttribute('data-dock', 'Left');
	noError(errorList);
});

test('a mouse’s wheel zooms where it points, a small map shows where everything is, and dots are there in every theme', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Glass' } });
	await newNote(page, 'Canvas');
	expect(await page.locator('.oi-canvas-paper').evaluate((element) => getComputedStyle(element).backgroundImage)).toContain('radial-gradient');
	await page.mouse.dblclick(700, 400);
	await page.keyboard.type('here');
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	const before = (await frame(page, 'Text').boundingBox())!;
	await page.mouse.move(before.x, before.y);
	// (as a notch or two of a wheel: the browser gives it in 120s)
	await page.mouse.wheel(0, -200);
	await page.waitForTimeout(200);
	const after = (await frame(page, 'Text').boundingBox())!;
	expect(after.width).toBeGreaterThan(before.width * 1.3);
	expect(after.x).toBeCloseTo(before.x, 0);
	expect(after.y).toBeCloseTo(before.y, 0);
	const map = page.locator('.oi-canvas-map');
	await expect(map).toBeVisible();
	const box = (await map.boundingBox())!;
	await page.mouse.click(box.x + 20, box.y + 20);
	await page.waitForTimeout(200);
	expect((await frame(page, 'Text').boundingBox())!.x).toBeGreaterThan(after.x + 100);
	await page.locator('[data-zoom="Map"]').click();
	await expect(map).toBeHidden();
	noError(errorList);
});

test('a page: what is put on it fits the paper, and one more page leaves the view where it was', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Page');
	const sheet = (await page.locator('.oi-board-page').boundingBox())!;
	// in the middle of the window, as the title's column is
	const around = (await page.locator('#viewContent').boundingBox())!;
	expect(Math.abs(sheet.x + sheet.width / 2 - around.x - around.width / 2)).toBeLessThan(10);
	await page.mouse.move(sheet.x + sheet.width - 60, sheet.y + 120);
	await page.keyboard.press('/');
	await page.locator('.menu-search').fill('calendar');
	await page.waitForTimeout(150);
	await page.keyboard.press('Enter');
	await page.mouse.click(sheet.x + sheet.width - 60, sheet.y + 120);
	await expect(frame(page, 'Calendar')).toBeVisible();
	await page.waitForTimeout(500);
	const calendar = (await frame(page, 'Calendar').boundingBox())!;
	expect(calendar.x).toBeGreaterThan(sheet.x);
	expect(calendar.x + calendar.width).toBeLessThan(sheet.x + sheet.width);
	// text on paper is as big as in a document, about
	const text = await page.locator('#note').evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
	expect(text).toBe(16);
	await page.locator('.oi-board-page-add').scrollIntoViewIfNeeded();
	const at = async () => (await page.locator('.oi-board-page').first().boundingBox())!.y;
	const before = await at();
	expect(before).toBeLessThan(-100);
	await page.locator('.oi-board-page-add').click();
	await expect(page.locator('.oi-board-page')).toHaveCount(2);
	expect(await at()).toBeCloseTo(before, 0);
	noError(errorList);
});

test('in a document: text Alt-dragged off an arrow and back goes along it again; a block dragged onto a Board comes back with one Ctrl+Z', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page);
	await addSource(page, 'Board:\n\tText {X: 0, Y: 0}: left\n\tText {X: 320, Y: 140}: right\n\tArrow {From: [50, 22], To: [310, 150]}:\n\t\tlabel {Side: Above}\n\nMath: E = mc^2');
	const before = await sourceText(page);
	const label = page.locator('#note .oi-board-area .oi-frame[data-oi-type="Text"]', { hasText: 'label' });
	let box = (await label.boundingBox())!;
	await page.keyboard.down('Alt');
	await drag(page, [[box.x + 10, box.y + 8], [box.x + 160, box.y - 20]]);
	await page.keyboard.up('Alt');
	await page.waitForTimeout(300);
	expect(await sourceText(page)).toMatch(/\n\tlabel \{X: [-\d.]+, Y: [-\d.]+\}/);
	box = (await label.boundingBox())!;
	const arrow = (await page.locator('#note .oi-arrow-svg').boundingBox())!;
	await page.keyboard.down('Alt');
	await drag(page, [[box.x + 10, box.y + 8], [arrow.x + arrow.width / 2 + 16, arrow.y + arrow.height / 2 - 6]]);
	await page.keyboard.up('Alt');
	await page.waitForTimeout(300);
	expect((await sourceText(page)).replace(/\n{2,}/g, '\n\n')).toBe(before.replace(/\n{2,}/g, '\n\n'));
	box = (await frame(page, 'Math').boundingBox())!;
	await page.keyboard.down('Alt');
	await drag(page, [[box.x + box.width / 2, box.y + 8], [arrow.x + 40, arrow.y + arrow.height - 30]]);
	await page.keyboard.up('Alt');
	await page.waitForTimeout(300);
	expect(await sourceText(page)).toMatch(/\n\tMath \{X: [\d.]+, Y: [\d.]+\}: E = mc\^2/);
	await undo(page);
	expect((await sourceText(page)).replace(/\n{2,}/g, '\n\n')).toBe(before.replace(/\n{2,}/g, '\n\n'));
	noError(errorList);
});

test('a Board wider than its column scrolls at its own size, and the bar’s tools work on a Board opened with Edit board', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, 'Board:\n\tText {X: 0, Y: 0}: one\n\tText {X: 1500, Y: 0}: far');
	const board = page.locator('#note > .oi-frame[data-oi-type="Board"]').last();
	await board.scrollIntoViewIfNeeded();
	await expect(board).toHaveClass(/oi-board-scroll/);
	expect(await board.locator('.oi-board-area').evaluate((element) => (element as HTMLElement).style.zoom)).toBe('');
	await board.hover();
	await board.locator('.oi-board-edit').click();
	// (waited for, not timed: a slow machine is still opening the tools)
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	await page.keyboard.press('t');
	await expect(page.locator('.oi-tool-bar [data-tool="Text"]')).toHaveAttribute('aria-pressed', 'true');
	// (on the Board as it is now, nothing over it)
	await board.click({ position: { x: 200, y: 12 } });
	await page.keyboard.type('typed here');
	await page.keyboard.press('Escape');
	await expect.poll(() => sourceText(page)).toMatch(/\n\ttyped here \{X: [\d.]+, Y: -?[\d.]+\}/);
	noError(errorList);
});

test('on a document every tool draws over the page: a shape over a paragraph stays with it, and the page under the tool is not typed in', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page);
	await addSource(page, 'First paragraph, to draw over.\n\nSecond paragraph.');
	await page.locator('#modeEdit').click();
	await page.waitForTimeout(500);
	const first = (await page.locator('#note > .oi-frame', { hasText: 'First paragraph' }).boundingBox())!;
	await page.keyboard.press('Control+Alt+p');
	await page.waitForTimeout(400);
	await page.keyboard.press('s');
	// before the press: where it would go is lit
	await page.mouse.move(first.x + 200, first.y + 10);
	await expect(page.locator('.oi-tool-where[data-kind="Block"]')).toBeVisible();
	await drag(page, [[first.x + 200, first.y + 4], [first.x + 320, first.y + 54]]);
	await expect(page.locator('#note > .oi-frame[data-oi-editing]')).toHaveCount(0);
	await page.keyboard.type('Note');
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	const body = await bodyOf(page);
	expect(body).toMatch(/^First paragraph, to draw over\. \^(\w{4})\n\nBoard \{On: \^\1\}:\n\tShape \{X: 200, Y: -?[\d.]+, Width: 120, Height: 50\}: Note\n\nSecond paragraph\.$/);
	// a line before it: the shape goes down with it
	const before = (await page.locator('.oi-frame[data-oi-type="Shape"]').boundingBox())!;
	await page.keyboard.press('Escape');
	await expect(page.locator('.oi-tool-bar')).toBeHidden();
	await page.locator('#note > .oi-frame', { hasText: 'First paragraph' }).click({ position: { x: 2, y: 8 } });
	await page.keyboard.press('Home');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Escape');
	const shape = page.locator('.oi-frame[data-oi-type="Shape"]');
	await expect.poll(async () => (await shape.boundingBox())!.y - before.y).toBeGreaterThan(20);
	expect(Math.abs((await shape.boundingBox())!.x - before.x)).toBeLessThan(2);
	noError(errorList);
});

test('a canvas’s paper in one panel: a pattern, its spacing typed, its color; the note’s properties under its name, to drag while still empty', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	await page.locator('.oi-view-bar .oi-board-setup').click();
	await expect(page.locator('.oi-setup')).toBeVisible();
	await page.locator('.oi-setup [data-line="Triangle"]').click();
	await page.locator('.oi-setup [data-gap]').fill('30');
	await page.keyboard.press('Enter');
	await page.locator('.oi-setup [data-tint="#0057b8"]').click();
	await expect(page.locator('.oi-canvas-paper')).toHaveAttribute('data-oi-lines', 'Triangle');
	// a press elsewhere puts it away
	await page.mouse.click(300, 160);
	await expect(page.locator('.oi-setup')).toHaveCount(0);
	expect(await sourceText(page)).toContain('Layout: Board {Paper: Infinite, Lines: Triangle, LineGap: 30, LineColor: #0057b8}');
	// properties: a block of the canvas, put where it is seen under the name; cancelled, it waits there, empty
	await page.getByText('Add property').first().click();
	await page.waitForTimeout(400);
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect(await bodyOf(page)).toMatch(/^Property \{X: -?[\d.]+, Y: -?[\d.]+(?:, Width: \d+)?\}:$/);
	const property = page.locator('.oi-frame[data-oi-empty="Property:"]');
	const from = (await property.boundingBox())!;
	await drag(page, [[from.x + 20, from.y + from.height / 2], [from.x + 220, from.y + from.height / 2 + 120]]);
	expect((await property.boundingBox())!.x - from.x).toBeCloseTo(200, -1);
	await undo(page);
	await page.getByText('Add property').last().click();
	await page.keyboard.type('Course');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(300);
	const head = (await page.locator('.note-head').boundingBox())!;
	const block = (await page.locator('.oi-frame[data-oi-type="Property"]').boundingBox())!;
	expect(Math.abs(block.x - head.x)).toBeLessThan(40);
	expect(block.y).toBeGreaterThan(head.y + head.height);
	expect(block.y - (head.y + head.height)).toBeLessThan(140);
	expect(await sourceText(page)).toMatch(/Property \{X: -?[\d.]+, Y: -?[\d.]+/);
	noError(errorList);
});

test('pages zoom and go aside; let go they are as wide as the window, or in its middle, the list beside them', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Page');
	const place = () =>
		page.evaluate(() => {
			const port = document.querySelector('#viewContent')!;
			const rect = port.getBoundingClientRect();
			const paper = document.querySelector('#note .oi-board-page')!.getBoundingClientRect();
			return { left: Math.round(paper.left - rect.left) || 0, right: Math.round(rect.left + port.clientWidth - paper.right) || 0, width: Math.round(paper.width) };
		});
	const wheel = async (count: number, by: number): Promise<void> => {
		await page.mouse.move(760, 460);
		await page.keyboard.down('Control');
		for (let turn = 0; turn < count; turn++) {
			await page.mouse.wheel(0, by);
			await page.waitForTimeout(40);
		}
		await page.keyboard.up('Control');
		await page.waitForTimeout(700);
	};
	const first = await place();
	expect(Math.abs(first.left - first.right)).toBeLessThanOrEqual(1);
	await page.locator('.oi-view-bar [data-zoom="Fit"]').click();
	await page.waitForTimeout(400);
	expect(await place()).toMatchObject({ left: 0, right: 0 });
	// a little smaller: it holds at the window's width; much smaller: in the middle
	await wheel(1, 14);
	expect(await place()).toMatchObject({ left: 0, right: 0 });
	await wheel(8, 100);
	const small = await place();
	expect(small.width).toBeLessThan(first.width);
	expect(Math.abs(small.left - small.right)).toBeLessThanOrEqual(1);
	// aside by hand, it stays there
	await page.mouse.move(760, 460);
	await page.mouse.down({ button: 'middle' });
	await page.mouse.move(960, 460, { steps: 5 });
	await page.mouse.up({ button: 'middle' });
	await page.waitForTimeout(500);
	expect((await place()).left).toBe(small.left + 200);
	// the list takes its part of the window
	await page.locator('.oi-view-bar [data-zoom="Fit"]').click();
	await page.waitForTimeout(400);
	await page.locator('.oi-view-bar [data-zoom="Fit"]').click();
	await page.waitForTimeout(400);
	await page.locator('.oi-view-bar [data-zoom="List"]').click();
	await page.waitForTimeout(400);
	const list = (await page.locator('.oi-page-list').boundingBox())!;
	const paper = (await page.locator('#note .oi-board-page').first().boundingBox())!;
	expect(paper.x + paper.width).toBeLessThanOrEqual(list.x);
	noError(errorList);
});

test('the list of pages: one copied, turned, moved, deleted, each with what is on it', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Page');
	await page.mouse.dblclick(620, 420);
	await page.keyboard.type('here');
	await page.keyboard.press('Escape');
	await page.locator('.oi-view-bar [data-zoom="List"]').click();
	const item = page.locator('.oi-page-item');
	await expect(item).toHaveCount(1);
	await expect(item.first().locator('.oi-page-thumb')).toContainText('here');
	await item.first().hover();
	await item.first().locator('[data-do="Duplicate"]').click();
	await expect(item).toHaveCount(2);
	await page.locator('.oi-page-more').click();
	await expect(item).toHaveCount(3);
	await item.nth(2).hover();
	await item.nth(2).locator('[data-do="Turn"]').click();
	expect(await sourceText(page)).toContain('PageCount: 3, Sideways: [3]');
	// the last one first
	const from = (await item.nth(2).locator('.oi-page-thumb').boundingBox())!;
	const to = (await item.first().boundingBox())!;
	await page.mouse.move(from.x + 40, from.y + 30);
	await page.mouse.down();
	await page.mouse.move(from.x + 40, from.y - 20, { steps: 4 });
	await page.mouse.move(to.x + 60, to.y + 10, { steps: 8 });
	await expect(page.locator('.oi-drag-ghost')).toHaveCount(1);
	await page.mouse.up();
	await page.waitForTimeout(500);
	expect(await sourceText(page)).toContain('PageCount: 3, Sideways: [1]');
	expect((await bodyOf(page)).match(/Page: [23]/g)).toEqual(['Page: 2', 'Page: 3']);
	await item.nth(1).hover();
	await item.nth(1).locator('[data-do="Delete"]').click();
	await expect(item).toHaveCount(2);
	expect((await bodyOf(page)).match(/here/g)).toHaveLength(1);
	noError(errorList);
});

test('a menu goes with a press on a canvas, and with a second press on its button', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	const menu = page.locator('.menu');
	await page.locator('#moreButton').click();
	await expect(menu).toHaveCount(1);
	await page.keyboard.press('Escape');
	await page.keyboard.press('p');
	await page.locator('#moreButton').click();
	await page.mouse.click(600, 500);
	await expect(menu).toHaveCount(0);
	// the press drew nothing
	await expect(page.locator('#note .oi-frame')).toHaveCount(0);
	await page.locator('#moreButton').click();
	await expect(menu).toHaveCount(1);
	await page.locator('#moreButton').click();
	await expect(menu).toHaveCount(0);
	noError(errorList);
});

test('the second row’s keys come first, Esc goes back; Ctrl+Alt+P puts the tools away whatever tool is in use; the eraser takes a bond', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	await page.keyboard.press('s');
	await page.keyboard.press('2');
	await drag(page, [[420, 420], [540, 500]]);
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	expect(await bodyOf(page)).toContain('Kind: Diamond');
	// a structure on it, then the bar's own eraser over one of its bonds
	await newNote(page);
	await addSource(page, 'Board:\n\tChem {X: 20, Y: 20}: -30 -330 -30 -330');
	await page.locator('#note .oi-chem-svg').first().waitFor();
	await page.keyboard.press('Escape');
	await page.keyboard.press('Control+Alt+p');
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	await page.keyboard.press('e');
	await page.waitForTimeout(600);
	const bond = (await page.locator('#note .oi-chem-svg line, #note .oi-chem-svg polyline, #note .oi-chem-svg path').first().boundingBox())!;
	await page.mouse.click(bond.x + bond.width / 2, bond.y + bond.height / 2);
	await page.waitForTimeout(400);
	const after = await bodyOf(page);
	expect(after).toContain('Chem');
	expect(after).not.toContain('-30 -330 -30 -330');
	// (the Source view put the tools away: out again, with another tool than the pen)
	if ((await page.locator('.oi-tool-bar').count()) === 0) await page.keyboard.press('Control+Alt+p');
	await page.waitForTimeout(400);
	await page.keyboard.press('s');
	await page.keyboard.press('Control+Alt+p');
	await expect(page.locator('.oi-tool-bar')).toHaveCount(0);
	noError(errorList);
});

test('C over a corner of a skeleton writes the carbon out, as any element; C again makes it a corner', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'Canvas');
	await page.locator('.oi-tool-bar [data-tool="Chem"]').click();
	await page.locator('.oi-tool-option [data-element="O"]').click();
	await page.mouse.click(600, 400);
	await page.keyboard.press('1');
	await page.mouse.click(600, 400);
	await expect(page.locator('.oi-board-area .oi-chem-bond line')).toHaveCount(1);
	// the far end of the bond: a corner, a carbon not written
	const end = await page.evaluate(() => {
		const line = document.querySelector<SVGLineElement>('.oi-board-area .oi-chem-bond line')!;
		const matrix = line.getScreenCTM()!;
		const point = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(matrix);
		const list = [point(line.x1.baseVal.value, line.y1.baseVal.value), point(line.x2.baseVal.value, line.y2.baseVal.value)];
		const far = list.sort((a, b) => Math.hypot(b.x - 600, b.y - 400) - Math.hypot(a.x - 600, a.y - 400))[0]!;
		return { x: far.x, y: far.y };
	});
	const press = async (): Promise<void> => {
		await page.mouse.move(end.x + 2, end.y);
		await page.mouse.move(end.x, end.y);
		await page.keyboard.press('c');
	};
	await press();
	await expect(page.locator('.oi-board-area text.oi-chem-atom', { hasText: 'CH' })).toHaveCount(1);
	await press();
	await expect(page.locator('.oi-board-area text.oi-chem-atom', { hasText: 'CH' })).toHaveCount(0);
	await press();
	expect((await sourceText(page)).trim().split('\n').at(-1)).toMatch(/: O -30 C$/);
	noError(errorList);
});
