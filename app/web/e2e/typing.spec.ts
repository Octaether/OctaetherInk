// Typing in the Edit view reaches what the Source view reads: a block's header line becomes the block
// when you leave it, Backspace right after brings the line back, properties that don't read are kept
// (with a fix), Backspace beside a table selects it instead of skipping it; a table of notes: its
// Source as chips, cells cleared in several notes as one Ctrl+Z, rows in an order of its own.
// Also: a .csv opens at its top, and a Markdown table's column is never squeezed to a letter a line.

import { expect, test, type Page } from '@playwright/test';
import { click, noError, openNote, start, undo } from './helper';

/** A new empty line at the end of the note, in its editor. */
async function newLine(page: Page): Promise<void> {
	await page.evaluate(() => {
		const box = document.querySelector('#viewContent')!;
		box.scrollTop = box.scrollHeight;
	});
	await page.waitForTimeout(200);
	const box = await page.locator('#note > .oi-frame').last().boundingBox();
	const viewport = page.viewportSize()!;
	await page.mouse.click(box!.x + 40, Math.min(box!.y + box!.height + 24, viewport.height - 40));
	await page.waitForTimeout(250);
	if ((await page.locator('textarea.oi-source').count()) === 0) throw new Error('no editor opened at the end');
}

const editorValue = (page: Page) => page.evaluate(() => document.querySelector<HTMLTextAreaElement>('textarea.oi-source')?.value);
const sourceText = async (page: Page): Promise<string> => {
	await click(page, '#modeSource');
	await page.waitForTimeout(400);
	const text = await page.evaluate(() => document.querySelector('#sourceHost')?.textContent ?? '');
	await click(page, '#modeEdit');
	await page.waitForTimeout(400);
	return text;
};
const chipList = (frame: import('@playwright/test').Locator) => frame.locator('.oi-source-chip').evaluateAll((list) => list.map((item) => (item as HTMLElement).dataset.oiSourcePart));
const tableCount = (page: Page) => page.locator('#note .oi-frame[data-oi-type="Table"]').count();

test('a header line typed in the Edit view: a block when you leave it, Backspace brings the line back', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	const before = await tableCount(page);
	await newLine(page);
	await page.keyboard.type('Table {Source: tag:Guide}:');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(500);
	expect(await tableCount(page)).toBe(before + 1);
	expect(await page.locator('#note .oi-frame[data-oi-type="Table"]').last().getAttribute('data-oi-selected')).not.toBeNull();
	// Backspace right after: the line again, and the next Backspace deletes a character, as in the Source view
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(400);
	expect(await tableCount(page)).toBe(before);
	expect(await editorValue(page)).toBe('Table {Source: tag:Guide}:');
	await page.keyboard.press('Backspace');
	expect(await editorValue(page)).toBe('Table {Source: tag:Guide}');
	await page.keyboard.type(':');
	// leaving by a click elsewhere makes it the block too
	await page.mouse.click(5, 450);
	await page.waitForTimeout(500);
	expect(await tableCount(page)).toBe(before + 1);
	const text = await sourceText(page);
	expect(text).toContain('Table {Source: tag:Guide}:');
	expect(text).not.toContain('\\Table');
	// its notes' folders and tags as chips
	expect(await chipList(page.locator('#note .oi-frame[data-oi-type="Table"]').last())).toEqual(['tag:Guide']);
	noError(errorList);
});

test('properties that don’t read are kept as typed, with Make it a list', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	await page.keyboard.type('Table {Source: tag:Guide, Basic}:');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(500);
	const frame = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await expect(frame.locator('.oi-property-problem')).toContainText('{Source: tag:Guide, Basic}');
	expect(await sourceText(page)).toContain('Table {Source: tag:Guide, Basic}:');
	await frame.locator('.oi-property-mend').click();
	await page.waitForTimeout(500);
	expect(await frame.locator('.oi-property-problem').count()).toBe(0);
	expect(await chipList(frame)).toEqual(['tag:Guide', 'Basic']);
	expect(await sourceText(page)).toContain('Table {Source: [tag:Guide, Basic]}:');
	noError(errorList);
});

test('Backspace on the line below a table selects it, a second deletes it, Ctrl+Z brings it back', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	await page.keyboard.type('Table {Source: tag:Guide}:');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(500);
	const count = await tableCount(page);
	await newLine(page);
	await page.keyboard.type('x');
	await page.keyboard.press('Backspace');
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(300);
	// the table is selected, not skipped: no text above it took the line
	expect(await page.locator('#note .oi-frame[data-oi-type="Table"]').last().getAttribute('data-oi-selected')).not.toBeNull();
	expect(await page.locator('textarea.oi-source').count()).toBe(0);
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(300);
	expect(await tableCount(page)).toBe(count - 1);
	await undo(page);
	expect(await tableCount(page)).toBe(count);
	noError(errorList);
});

test('a table of notes: cells cleared in several notes are one Ctrl+Z; a dragged row keeps its place', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	await page.keyboard.type('Table {Source: tag:Basic}:');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(800);
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	const names = () => table.locator('tbody tr[data-row] td:nth-child(2)').allTextContents();
	const first = await names();
	expect(first.length).toBeGreaterThan(2);
	// clear the Tag cells of the first two rows: both notes leave the table, and one Ctrl+Z brings both back
	const tagColumn = await table.locator('thead th[data-column]').evaluateAll((list) => list.findIndex((item) => item.textContent?.trim().startsWith('Tag')));
	expect(tagColumn).toBeGreaterThan(0);
	await table.locator(`tbody tr[data-row="0"] td[data-column="${tagColumn}"]`).click();
	await table.locator(`tbody tr[data-row="1"] td[data-column="${tagColumn}"]`).click({ modifiers: ['Shift'] });
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(800);
	await expect(page.locator('.toast')).toContainText('Cleared 2 values in 2 notes');
	expect((await names()).length).toBe(first.length - 2);
	await undo(page);
	await page.waitForTimeout(600);
	expect(await names()).toEqual(first);
	// drag the first row below the third: the table keeps that order (the notes stay as they are)
	const handle = table.locator('tbody tr[data-row="0"] .oi-table-row-handle');
	const target = await table.locator('tbody tr[data-row="2"]').boundingBox();
	const from = await handle.boundingBox();
	await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
	await page.mouse.down();
	await page.mouse.move(from!.x + from!.width / 2, target!.y + target!.height - 2, { steps: 8 });
	await page.mouse.up();
	await page.waitForTimeout(600);
	const moved = await names();
	expect(moved[0]).toBe(first[1]);
	expect(moved.indexOf(first[0]!)).toBeGreaterThan(0);
	expect(await sourceText(page)).toMatch(/Order: \[/);
	noError(errorList);
});

test('a .csv opens at its top after a note scrolled down; a Markdown table’s column holds whole words', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Plot.oi');
	await page.evaluate(() => document.querySelector('#viewContent')!.scrollTo(0, 3000));
	await page.waitForTimeout(300);
	expect(await page.evaluate(() => document.querySelector('#viewContent')!.scrollTop)).toBeGreaterThan(500);
	await page.mouse.click(700, 400);
	await openNote(page, 'Example/Expense.csv');
	await page.waitForTimeout(600);
	expect(await page.evaluate(() => document.querySelector('#viewContent')!.scrollTop)).toBe(0);
	await openNote(page, 'Basic/Theme.oi');
	const width = await page.evaluate(() => {
		const cell = [...document.querySelectorAll<HTMLElement>('#note .oi-text td')].find((item) => item.textContent?.trim() === 'Layout');
		const word = document.createElement('span');
		word.style.fontWeight = '700';
		word.textContent = 'Layout';
		cell!.append(word);
		const need = word.getBoundingClientRect().width;
		word.remove();
		return { cell: cell!.clientWidth, need };
	});
	expect(width.cell).toBeGreaterThan(width.need);
	noError(errorList);
});
