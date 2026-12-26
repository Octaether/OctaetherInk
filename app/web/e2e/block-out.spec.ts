// Blocks out of a table and into text: `Math: ` typed becomes the block at once; text that reads as a block,
// pasted on an empty line, becomes it; a table's cells dragged out (Alt) drop as a block, a table of them, or
// into a sentence; Ctrl+/ on a table being used; a row dropped where it was; every cell lit under the pointer.

import { expect, test, type Page } from '@playwright/test';
import { addSource, noError, openNote, sourceText, start, undo } from './helper';

const editor = '[data-oi-editing] .oi-source';
const editorValue = (page: Page) => page.evaluate((editor) => document.querySelector<HTMLTextAreaElement>(editor)?.value ?? '', editor);

/** A new empty paragraph at the end of the note, typed in. */
async function newLine(page: Page): Promise<void> {
	await page.evaluate(() => {
		const box = document.querySelector('#viewContent')!;
		box.scrollTop = box.scrollHeight;
	});
	await page.waitForTimeout(200);
	const box = (await page.locator('#note > .oi-frame').last().boundingBox())!;
	const viewport = page.viewportSize()!;
	await page.mouse.click(box.x + 40, Math.min(box.y + box.height + 24, viewport.height - 40));
	await page.locator(`${editor}.oi-source-live .cm-content`).waitFor();
}

test('Math: typed with a space is a Math block at once, Ctrl+Z gives the text back; Chem: H_2O pasted on an empty line is a Chem block', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	await page.keyboard.type('Math: ');
	await expect(page.locator('#note > .oi-frame[data-oi-type="Math"][data-oi-editing]')).toHaveCount(1);
	await page.keyboard.type('x^2');
	await page.keyboard.press('Escape');
	expect(await sourceText(page)).toMatch(/\nMath: x\^2\n?$/);
	// Code waits for Enter (what follows its colon is a language)
	await newLine(page);
	await page.keyboard.type('Code: ');
	await expect(page.locator('#note > .oi-frame[data-oi-type="Code"]')).toHaveCount(0);
	await page.keyboard.press('Escape');
	// pasted text that reads as a block, on an empty line: that block
	await newLine(page);
	await page.evaluate(() => navigator.clipboard.writeText('Chem: H_2O'));
	await page.keyboard.press('Control+v');
	await expect(page.locator('#note > .oi-frame[data-oi-type="Chem"]').last()).toBeVisible();
	expect(await sourceText(page)).toMatch(/\nChem: H_2O\n?$/);
	await undo(page);
	await expect(page.locator('#note > .oi-frame[data-oi-type="Chem"]')).toHaveCount(0);
	noError(errorList);
});

test('a Text cell that is a block (Chem: …) drops in a sentence as {Chem: …}; one ending in {Chem: …} drops as a paragraph that keeps it', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Salt is here.', '', 'Table:', '\tName', '\t"Benzene {Chem: &1 =30 -330 =270 -210 =150 -&1}"', '\tChem: -30 (<90 O) -330 -30'].join('\n'));
	await page.waitForTimeout(1200);
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	const middleOf = async (row: number) => {
		const box = (await table.locator(`tbody tr[data-row="${row}"] td[data-column="0"]`).boundingBox())!;
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	};
	const altDrag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
		await page.keyboard.down('Alt');
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(from.x + 20, from.y + 20, { steps: 3 });
		await page.mouse.move(to.x, to.y, { steps: 8 });
		await page.mouse.up();
		await page.keyboard.up('Alt');
	};
	// the Chem: cell into the sentence: {Chem: …} there, drawn
	const sentence = page.locator('#note > .oi-frame[data-oi-type="Text"]', { hasText: 'Salt is here.' });
	const word = await sentence.evaluate((frame) => {
		const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
			const at = node.data.indexOf('here');
			if (at < 0) continue;
			const range = document.createRange();
			range.setStart(node, at);
			range.setEnd(node, at + 1);
			const rect = range.getBoundingClientRect();
			return { x: rect.left + 1, y: rect.top + rect.height / 2 };
		}
		return undefined;
	});
	await altDrag(await middleOf(1), word!);
	await expect.poll(() => sourceText(page)).toContain('Salt is {Chem: -30 (<90 O) -330 -30} here.');
	// the Benzene cell below the table: a paragraph with its ring (written \{ so the braces aren't properties)
	await table.scrollIntoViewIfNeeded();
	const box = (await table.boundingBox())!;
	await altDrag(await middleOf(0), { x: box.x + box.width / 2, y: box.y + box.height - 6 });
	await expect.poll(() => sourceText(page)).toMatch(/\nBenzene \\\{Chem: &1 =30 -330 =270 -210 =150 -&1\}\n?$/);
	const dropped = page.locator('#note > .oi-frame[data-oi-type="Text"]').last();
	await expect(dropped).toContainText('Benzene');
	await expect(dropped.locator('svg')).toHaveCount(1);
	noError(errorList);
});

test('a table: cells dragged out with Alt drop as a block, into a sentence, or as a table of them; Ctrl+/; a row dropped where it was; every cell lit', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Water is here.', '', 'Table {Column: {Formula: {Type: Chem}}}:', '\tItem,Formula', '\tWater,H_2O', '\tSalt,NaCl'].join('\n'));
	await page.waitForTimeout(1200);
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	const cell = (row: number, column: number) => table.locator(`tbody tr[data-row="${row}"] td[data-column="${column}"]`);
	const middle = async (locator: ReturnType<typeof cell>) => {
		const box = (await locator.boundingBox())!;
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	};
	// a cell not picked lights its letters under the pointer too
	const salt = await cell(1, 0).locator('.oi-table-text').boundingBox();
	await page.mouse.move(salt!.x + 3, salt!.y + salt!.height / 2);
	await expect(page.locator('.hover-character')).toBeVisible();
	// Ctrl + Alt + drag (a copy) a Chem cell into the sentence above: {Chem: H_2O} where it was let go
	const sentence = page.locator('#note > .oi-frame[data-oi-type="Text"]', { hasText: 'Water is here.' });
	const word = await sentence.evaluate((frame) => {
		const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
			const at = node.data.indexOf('here');
			if (at < 0) continue;
			const range = document.createRange();
			range.setStart(node, at);
			range.setEnd(node, at + 1);
			const rect = range.getBoundingClientRect();
			return { x: rect.left + 1, y: rect.top + rect.height / 2 };
		}
		return undefined;
	});
	let from = await middle(cell(0, 1));
	await page.keyboard.down('Control');
	await page.keyboard.down('Alt');
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 20, from.y - 20, { steps: 3 });
	await page.mouse.move(word!.x, word!.y, { steps: 8 });
	await page.mouse.up();
	await page.keyboard.up('Alt');
	await page.keyboard.up('Control');
	await expect.poll(() => sourceText(page)).toContain('Water is {Chem: H_2O} here.');
	await table.scrollIntoViewIfNeeded();
	// Ctrl + Alt + drag it below the table: a Chem block there; the table keeps the cell (a copy)
	from = await middle(cell(1, 1));
	const box = (await table.boundingBox())!;
	await page.keyboard.down('Control');
	await page.keyboard.down('Alt');
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 20, from.y + 20, { steps: 3 });
	await page.mouse.move(box.x + box.width / 2, box.y + box.height - 6, { steps: 8 });
	await page.mouse.up();
	await page.keyboard.up('Alt');
	await page.keyboard.up('Control');
	await expect.poll(() => sourceText(page)).toMatch(/\tSalt,NaCl\n+Chem: NaCl\n?$/);
	// two cells picked, Alt + dragged: a table of them, with the column's type
	await table.scrollIntoViewIfNeeded();
	await expect(cell(1, 1)).toBeVisible();
	await page.waitForTimeout(300);
	const first = await middle(cell(0, 1));
	await page.mouse.click(first.x, first.y);
	const second = await middle(cell(1, 1));
	await page.keyboard.down('Shift');
	await page.mouse.click(second.x, second.y);
	await page.keyboard.up('Shift');
	const end = (await page.locator('#note > .oi-frame').last().boundingBox())!;
	await page.keyboard.down('Control');
	await page.keyboard.down('Alt');
	await page.mouse.move(second.x, second.y);
	await page.mouse.down();
	await page.mouse.move(second.x + 20, second.y + 20, { steps: 3 });
	await page.mouse.move(end.x + end.width / 2, end.y + end.height - 4, { steps: 8 });
	await page.mouse.up();
	await page.keyboard.up('Alt');
	await page.keyboard.up('Control');
	await expect.poll(() => sourceText(page)).toMatch(/\n+Table \{Column: \{Formula: \{Type: Chem\}\}\}:\n\tFormula\n\tH_2O\n\tNaCl\n?$/);
	// a row dragged and let go where it was: drawn as before, not faded
	await table.scrollIntoViewIfNeeded();
	await table.locator('tbody tr[data-row="0"]').hover();
	const handle = (await table.locator('tbody tr[data-row="0"] .oi-table-row-handle').boundingBox())!;
	await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
	await page.mouse.down();
	await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 9, { steps: 4 });
	await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 2, { steps: 2 });
	await page.mouse.up();
	await expect(table.locator('.oi-table-row-lifted')).toHaveCount(0);
	// Ctrl+/ while a cell is picked: the table as text (the last table now: the one dropped)
	const pick = await middle(cell(0, 0));
	await page.mouse.click(pick.x + 30, pick.y);
	await page.keyboard.press('Control+/');
	await expect(page.locator('#note > .oi-frame[data-oi-type="Table"][data-oi-editing]')).toHaveCount(1);
	expect(await editorValue(page)).toContain('\tH_2O\n\tNaCl');
	noError(errorList);
});

test('cells dragged move (the cells they leave cleared); dropped on a cell they fill it; a Chem block dropped on a cell goes in it, in one undo step', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table {Column: {Formula: {Type: Chem}}}:', '\tItem,Formula', '\tWater,H_2O', '\tSalt,'].join('\n'));
	await page.waitForTimeout(1200);
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	// (in the middle of the window: a drag begun near its edge scrolls the page, and the places measured move)
	const center = () => table.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
	await center();
	const middleOf = async (row: number, column: number) => {
		const box = (await table.locator(`tbody tr[data-row="${row}"] td[data-column="${column}"]`).boundingBox())!;
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	};
	const altDrag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
		await page.keyboard.down('Alt');
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(from.x + 12, from.y + 12, { steps: 3 });
		await page.mouse.move(to.x, to.y, { steps: 8 });
		await page.mouse.up();
		await page.keyboard.up('Alt');
	};
	// H_2O onto the empty cell below it: moved there
	await altDrag(await middleOf(0, 1), await middleOf(1, 1));
	await expect.poll(() => sourceText(page)).toContain('\tWater\n\tSalt,H_2O');
	// out below the table: a Chem block, the cell cleared
	await center();
	const box = (await table.boundingBox())!;
	await altDrag(await middleOf(1, 1), { x: box.x + box.width / 2, y: box.y + box.height - 6 });
	await expect.poll(() => sourceText(page)).toMatch(/\tWater\n\tSalt\n+Chem: H_2O\n?$/);
	// the Chem block dragged onto a cell: in it (its body, the column being Chem), the block gone
	await center();
	const block = page.locator('#note > .oi-frame[data-oi-type="Chem"]').last();
	const blockBox = (await block.boundingBox())!;
	await altDrag({ x: blockBox.x + 20, y: blockBox.y + blockBox.height / 2 }, await middleOf(0, 1));
	await expect.poll(() => sourceText(page)).toMatch(/\tWater,H_2O\n\tSalt\n?$/);
	// one Ctrl+Z: the block back, the cell empty
	await undo(page);
	await expect.poll(() => sourceText(page)).toMatch(/\tWater\n\tSalt\n+Chem: H_2O\n?$/);
	noError(errorList);
});

test('Alt over a table cell, cells picked together, or a plot entry: the strong box around that part, as around a block', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table:', '\tItem,Count', '\tWater,1', '\tSalt,2', '', 'Plot {X: [-6, 6]}:', '\ty = x^2', '\ty = x'].join('\n'));
	await page.waitForTimeout(1200);
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	const box = page.locator('.hover-box');
	const near = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
		Math.abs(a.x - b.x) < 4 && Math.abs(a.y - b.y) < 4 && Math.abs(a.width - b.width) < 6 && Math.abs(a.height - b.height) < 6;
	// one cell: its box, tagged Cell
	const cell = table.locator('tbody tr[data-row="0"] td[data-column="0"]');
	const cellBox = (await cell.boundingBox())!;
	await page.mouse.move(cellBox.x + cellBox.width / 2, cellBox.y + cellBox.height / 2);
	await page.keyboard.down('Alt');
	await expect(box).toBeVisible();
	await expect(box.locator('.hover-box-tag')).toHaveText('Cell');
	expect(near((await box.boundingBox())!, cellBox)).toBe(true);
	await page.keyboard.up('Alt');
	// two cells picked: one box around both, tagged Cells
	await page.mouse.click(cellBox.x + cellBox.width / 2, cellBox.y + cellBox.height / 2);
	const below = (await table.locator('tbody tr[data-row="1"] td[data-column="0"]').boundingBox())!;
	await page.keyboard.down('Shift');
	await page.mouse.click(below.x + below.width / 2, below.y + below.height / 2);
	await page.keyboard.up('Shift');
	await page.keyboard.down('Alt');
	await page.mouse.move(below.x + below.width / 2 + 2, below.y + below.height / 2);
	await expect(box.locator('.hover-box-tag')).toHaveText('Cells');
	expect(near((await box.boundingBox())!, { x: cellBox.x, y: cellBox.y, width: cellBox.width, height: below.y + below.height - cellBox.y })).toBe(true);
	// a plot's entry: its row, tagged Entry
	const plot = page.locator('#note .oi-frame[data-oi-type="Plot"]').last();
	await plot.scrollIntoViewIfNeeded();
	await page.waitForTimeout(300);
	const row = (await plot.locator('.oi-plot-row[data-line="1"]').boundingBox())!;
	await page.mouse.move(row.x + row.width / 2, row.y + row.height / 2);
	await expect(box.locator('.hover-box-tag')).toHaveText('Entry');
	await expect.poll(async () => { const shown = await box.boundingBox(); return shown !== null && near(shown, row); }).toBe(true);
	// elsewhere on the plot: the plot, as a block
	const plotBox = (await plot.boundingBox())!;
	await page.mouse.move(plotBox.x + plotBox.width / 2, plotBox.y + 40);
	await expect(box.locator('.hover-box-tag')).toHaveText('Plot');
	await page.keyboard.up('Alt');
	noError(errorList);
});

test('an Event outside a Calendar draws its card (its code loads the first time one is drawn)', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, 'Event {Start: 2026-11-04 09:00, End: 10:30}: Lab meeting');
	const card = page.locator('#note > .oi-frame[data-oi-type="Event"] .oi-event-card').last();
	await expect(card).toContainText('Lab meeting');
	await expect(card.locator('.oi-event-card-when')).toContainText('09:00');
	noError(errorList);
});

test('a click on an empty part of a table picks the table as a block: Ctrl+/ shows its text, a cell picked lets go of it, Delete removes it', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table:', '\tItem,Count', '\tWater,1', '\tSalt,2'].join('\n'));
	await page.waitForTimeout(1200);
	const table = page.locator('#note > .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	// the bar's empty middle, measured at each click (a look at the Source view draws the note again, and the bar
	// may not be where it was)
	const onBar = async () => {
		const bar = (await table.locator('.oi-table-bar-space').boundingBox())!;
		await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2);
	};
	// the bar's empty middle: the table picked; Ctrl+/ shows it as text
	await onBar();
	await expect(table).toHaveAttribute('data-oi-selected', '');
	await page.keyboard.press('Control+/');
	await expect(table).toHaveAttribute('data-oi-editing', '');
	expect(await editorValue(page)).toContain('\tWater,1');
	await page.keyboard.press('Escape');
	await expect(table).not.toHaveAttribute('data-oi-editing', '');
	// picked again, then a cell: the table lets go, and Delete empties the cell (not the table)
	await onBar();
	await expect(table).toHaveAttribute('data-oi-selected', '');
	const cell = (await table.locator('tbody tr[data-row="0"] td[data-column="1"]').boundingBox())!;
	await page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2);
	await expect(table).not.toHaveAttribute('data-oi-selected', '');
	await page.keyboard.press('Delete');
	await expect.poll(() => sourceText(page)).toContain('\tWater\n\tSalt,2');
	// picked as a block: Delete removes it, Ctrl+Z brings it back
	await table.scrollIntoViewIfNeeded();
	await onBar();
	await expect(table).toHaveAttribute('data-oi-selected', '');
	const count = await page.locator('#note > .oi-frame[data-oi-type="Table"]').count();
	await page.keyboard.press('Delete');
	await expect(page.locator('#note > .oi-frame[data-oi-type="Table"]')).toHaveCount(count - 1);
	await undo(page);
	await expect(page.locator('#note > .oi-frame[data-oi-type="Table"]')).toHaveCount(count);
	noError(errorList);
});
