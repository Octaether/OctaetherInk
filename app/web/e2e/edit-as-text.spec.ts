// Edit as text (Ctrl+/, or the block menu): any block's own text in place, its drawing kept beside it, as
// one Ctrl+Z; a block holding blocks as all its lines; a paragraph between its live look and its Markdown.

import { expect, test, type Page } from '@playwright/test';
import { addSource, noError, openNote, start, undo, sourceText } from './helper';

const editor = '[data-oi-editing] .oi-source';
const editorValue = (page: Page) => page.evaluate((editor) => document.querySelector<HTMLTextAreaElement>(editor)?.value ?? '', editor);

test('a table from the block menu: its lines in place, the grid kept and following, one Ctrl+Z', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table:', '\tName,Mass', '\tWater,18'].join('\n'));
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	await table.click({ button: 'right', position: { x: 8, y: 8 } });
	await page.locator('.menu-item', { hasText: 'Edit as text' }).click();
	await page.locator(`${editor}.oi-source-full`).waitFor();
	expect(await editorValue(page)).toBe('Table:\n\tName,Mass\n\tWater,18');
	// the grid stays, under the text
	await expect(table.locator('.oi-content')).toBeVisible();
	await page.keyboard.press('Control+End');
	await page.keyboard.press('Enter');
	await page.keyboard.type('Salt,58');
	await expect(table.locator('.oi-content')).toContainText('Salt');
	// Ctrl+/ again: back to the grid, selected
	await page.keyboard.press('Control+/');
	await expect(page.locator(editor)).toHaveCount(0);
	expect(await table.getAttribute('data-oi-selected')).not.toBeNull();
	expect(await sourceText(page)).toContain('\tWater,18\n\tSalt,58');
	await undo(page);
	expect(await sourceText(page)).not.toContain('Salt');
	noError(errorList);
});

test('Ctrl+/ on a grid of columns: all its lines; what they read as takes its place when it closes', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Grid:', '\tColumn:', '\t\tLeft.', '\tColumn:', '\t\tRight.'].join('\n'));
	const grid = page.locator('#note > .oi-frame[data-oi-type="Grid"]').last();
	await grid.scrollIntoViewIfNeeded();
	// Esc goes out a block at a time: from the text to its column, then to the grid
	await grid.getByText('Right.').click();
	for (let step = 0; step < 4 && (await grid.getAttribute('data-oi-selected')) === null; step++) await page.keyboard.press('Escape');
	await expect(grid).toHaveAttribute('data-oi-selected', '');
	await page.keyboard.press('Control+/');
	await page.locator(`${editor}.oi-source-full`).waitFor();
	expect(await editorValue(page)).toBe('Grid:\n\tColumn:\n\t\tLeft.\n\tColumn:\n\t\tRight.');
	await page.keyboard.press('Control+End');
	await page.keyboard.type(' And more.');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect(await sourceText(page)).toContain('\tColumn:\n\t\tRight. And more.');
	await expect(page.locator('#note > .oi-frame[data-oi-type="Grid"]').last()).toContainText('Right. And more.');
	await undo(page);
	expect(await sourceText(page)).not.toContain('And more.');
	noError(errorList);
});

test('a paragraph: Ctrl+/ shows its Markdown plainly, the caret kept; again, its live look', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.evaluate(() => {
		const box = document.querySelector('#viewContent')!;
		box.scrollTop = box.scrollHeight;
	});
	const box = (await page.locator('#note > .oi-frame').last().boundingBox())!;
	await page.mouse.click(box.x + 40, Math.min(box.y + box.height + 24, 860));
	await page.locator(`${editor}.oi-source-live .cm-content`).waitFor();
	await page.keyboard.type('A **bold** word');
	await page.keyboard.press('Control+/');
	// the same editor, its marks shown as typed: nothing drawn
	await expect(page.locator(`${editor} .oi-live-strong`)).toHaveCount(0);
	await expect(page.locator(`${editor} .cm-content`)).toHaveText('A **bold** word');
	expect(await editorValue(page)).toBe('A **bold** word');
	expect(await page.evaluate((editor) => document.querySelector<HTMLTextAreaElement>(editor)!.selectionStart, editor)).toBe('A **bold** word'.length);
	await page.keyboard.type('s');
	await page.keyboard.press('Control+/');
	await page.locator(`${editor}.oi-source-live .cm-content`).waitFor();
	expect(await editorValue(page)).toBe('A **bold** words');
	await expect(page.locator(`${editor} .oi-live-strong`)).toHaveText('bold');
	noError(errorList);
});
