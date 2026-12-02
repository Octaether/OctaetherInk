// Ctrl+Home and Ctrl+End in the Edit view and the Source view; folding a heading's section in the Source view;
// a table's Text cell and a plot's line typed in the live editor.

import { expect, test, type Page } from '@playwright/test';
import { addSource, noError, openNote, start } from './helper';

const editor = '[data-oi-editing] .oi-source';
const editorValue = (page: Page) => page.evaluate((editor) => document.querySelector<HTMLTextAreaElement>(editor)?.value ?? '', editor);
const caret = (page: Page) => page.evaluate((editor) => document.querySelector<HTMLTextAreaElement>(editor)?.selectionStart ?? -1, editor);

test('Ctrl+End and Ctrl+Home: the block’s end, then the note’s last block; the note’s first; in the Source view too', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, Array.from({ length: 120 }, (_, index) => `Line ${index + 1} of a long note.`).join('\n\n'));
	await page.waitForTimeout(1200);
	await page.evaluate(() => (document.querySelector('#viewContent')!.scrollTop = 0));
	await page.locator('#note > .oi-frame[data-oi-type="Text"]').first().click();
	await page.locator(editor).waitFor();
	// the paragraph's end first, then the note's last block, in view
	await page.keyboard.press('Control+End');
	await expect.poll(() => caret(page)).toBe((await editorValue(page)).length);
	await page.keyboard.press('Control+End');
	await expect.poll(() => editorValue(page)).toBe('Line 120 of a long note.');
	expect(await caret(page)).toBe('Line 120 of a long note.'.length);
	await expect(page.locator('#note > .oi-frame').last()).toBeInViewport();
	await page.keyboard.press('Control+Home');
	await page.keyboard.press('Control+Home');
	// the note's first block: its Property block, which is picked (its fields take the keys), not typed in
	await expect(page.locator('#note > .oi-frame').first()).toBeInViewport();
	await expect(page.locator('#note > .oi-frame').first()).toHaveAttribute('data-oi-selected', '');
	// the Source view: the note's last line, then its first
	await page.keyboard.press('Escape');
	await page.locator('#modeSource').click();
	await page.locator('#sourceHost .cm-content').waitFor();
	await page.locator('#sourceHost .cm-line').nth(2).click();
	await page.keyboard.press('Control+End');
	await expect(page.locator('#sourceHost .cm-line', { hasText: 'Line 120 of a long note.' })).toBeInViewport();
	await page.keyboard.press('Control+Home');
	await expect(page.locator('#sourceHost .cm-line').first()).toBeInViewport();
	noError(errorList);
});

test('the Source view folds a heading’s section and a list item’s items, and a click on … opens it', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['## Folded part', '', 'Under it.', '', '- An item', '\t- Its item', '', '## Next part'].join('\n'));
	await page.waitForTimeout(1200);
	await page.locator('#modeSource').click();
	await page.locator('#sourceHost .cm-content').waitFor();
	const source = page.locator('#sourceHost .source-live');
	const lineOf = (text: string) => source.locator('.cm-line', { hasText: text });
	// only the lines in view are drawn: to the end, where these are
	await source.locator('.cm-line').nth(2).click();
	await page.keyboard.press('Control+End');
	await lineOf('## Folded part').waitFor();
	const marker = async (text: string) => {
		const box = (await lineOf(text).boundingBox())!;
		const gutter = (await source.locator('.source-fold-gutter').boundingBox())!;
		return { x: gutter.x + gutter.width / 2, y: box.y + 4 };
	};
	// the item's items
	let at = await marker('- An item');
	await page.mouse.click(at.x, at.y);
	await expect(lineOf('Its item')).toHaveCount(0);
	await expect(source.locator('.source-fold-mark')).toHaveCount(1);
	// the heading's section, down to the next heading as high
	at = await marker('## Folded part');
	await page.mouse.click(at.x, at.y);
	await expect(lineOf('Under it.')).toHaveCount(0);
	await expect(lineOf('## Next part')).toHaveCount(1);
	// … opens it again
	await source.locator('.source-fold-mark').first().click();
	await expect(lineOf('Under it.')).toHaveCount(1);
	noError(errorList);
});

test('a table’s Text cell is typed as a paragraph is: bold drawn, $x^2$ drawn; a plot’s line in the live editor', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table:', '\tName,Note', '\tWater,plain', '', 'Plot:', '\ty = x'].join('\n'));
	await page.waitForTimeout(1200);
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	const cell = table.locator('tbody tr[data-row="0"] td[data-column="1"]');
	await cell.click();
	await cell.click();
	const field = table.locator('[data-field="cell"].oi-source-live .cm-content');
	await field.waitFor();
	await page.keyboard.press('End');
	await page.keyboard.type(' and **bold** with $x^2$ here');
	await expect(table.locator('[data-field="cell"] .oi-live-strong')).toHaveText('bold');
	await expect(table.locator('[data-field="cell"] .oi-live-inline math')).toHaveCount(1);
	// a click elsewhere writes it (Enter on the last row opens the cell again, for a new row)
	await page.mouse.click(5, 450);
	await expect(table.locator('tbody tr[data-row="0"] td[data-column="1"] strong')).toHaveText('bold');
	await expect(table.locator('tbody tr[data-row="0"] td[data-column="1"] math')).toHaveCount(1);
	// a plot's line: the live editor, with its brackets colored
	const plot = page.locator('#note .oi-frame[data-oi-type="Plot"]').last();
	await plot.scrollIntoViewIfNeeded();
	// its pieces light under the pointer; a click on the x puts the caret after it (its right half)
	const x = plot.locator('.oi-plot-row[data-line="0"] .oi-plot-expression mi', { hasText: 'x' });
	const at = (await x.boundingBox())!;
	await page.mouse.move(at.x + at.width * 0.8, at.y + at.height / 2);
	await expect.poll(() => x.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
	await page.mouse.click(at.x + at.width * 0.8, at.y + at.height / 2);
	await plot.locator('[data-field="line"].oi-source-live .cm-content').waitFor();
	await expect.poll(() => plot.locator('[data-field="line"]').evaluate((element) => (element as HTMLInputElement).selectionStart)).toBe('y = x'.length);
	await page.keyboard.type(' + (x - 1)');
	await expect(plot.locator('[data-field="line"] .oi-bracket-1')).toHaveCount(2);
	await page.keyboard.press('Enter');
	await expect(plot.locator('.oi-plot-row[data-line="0"]')).toContainText('x−1');
	noError(errorList);
});

test('a table as a spreadsheet: a click picks, a second types where clicked (numbers and dates too), a drag selects in a cell then cells, Enter adds a row, Shift+Tab goes back', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table {Column: {Energy: {Unit: kcal}}}:', '\tName,Energy,Day', '\tapple pie,1200.5,2026-11-04', '\tbanana,90,2026-11-05'].join('\n'));
	await page.waitForTimeout(1200);
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	const cell = (row: number, column: number) => table.locator(`tbody tr[data-row="${row}"] td[data-column="${column}"]`);
	const field = table.locator('[data-field="cell"]');
	const fieldState = () => field.evaluate((element) => { const box = element as HTMLInputElement; return [box.value, box.selectionStart, box.selectionEnd]; });
	// where the character `index` of a cell's text is drawn, `fraction` across it
	const spot = (row: number, column: number, index: number, fraction = 0.3) =>
		cell(row, column).locator(':is(.oi-table-text, .oi-table-value, .oi-table-rich)').evaluate((element, [index, fraction]) => {
			const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
			let node = walker.nextNode() as Text;
			let at = index;
			while (at >= node.data.length) {
				at -= node.data.length;
				node = walker.nextNode() as Text;
			}
			const range = document.createRange();
			range.setStart(node, at);
			range.setEnd(node, at + 1);
			const rect = range.getBoundingClientRect();
			return { x: rect.left + rect.width * fraction, y: rect.top + rect.height / 2 };
		}, [index, fraction] as const);
	// a click beside a cell's text: the cell picked, nothing typed
	const pick = async (row: number, column: number) => {
		const box = (await cell(row, column).boundingBox())!;
		await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
		await expect(cell(row, column)).toHaveClass(/oi-table-active/);
	};
	// a first click on text only picks the cell, as in a spreadsheet
	await expect(cell(0, 1)).toHaveText('1,200.5 kcal');
	let at = await spot(0, 0, 2);
	await page.mouse.click(at.x, at.y);
	await expect(cell(0, 0)).toHaveClass(/oi-table-active/);
	await expect(field).toHaveCount(0);
	// a number shown its own way (1,200.5 kcal), picked: lit under the pointer; a click before its 2 is before the 2 written (1|200.5)
	await pick(0, 1);
	const width = (await cell(0, 1).boundingBox())!.width;
	at = await spot(0, 1, 2);
	await page.mouse.move(at.x, at.y);
	await expect(page.locator('.hover-character')).toBeVisible();
	await page.mouse.click(at.x, at.y);
	await expect.poll(fieldState).toEqual(['1200.5', 1, 1]);
	// typed in, the cell (and its column) keeps its width
	expect((await cell(0, 1).boundingBox())!.width).toBe(width);
	await page.keyboard.press('Escape');
	// a date (Nov 4, 2026): before its 4 is before the 4 written (2026-11-0|4); Nov lights whole, a click on its left half is before 11
	await pick(0, 2);
	at = await spot(0, 2, 4);
	await page.mouse.click(at.x, at.y);
	await expect.poll(fieldState).toEqual(['2026-11-04', 9, 9]);
	await page.keyboard.press('Escape');
	// (Escape leaves the cell picked)
	at = await spot(0, 2, 0, 0.2);
	await page.mouse.move(at.x, at.y);
	const month = (await cell(0, 2).locator('[data-oi-whole]').boundingBox())!;
	await expect.poll(async () => Math.round((await page.locator('.hover-character').boundingBox())?.width ?? 0)).toBe(Math.round(month.width));
	await page.mouse.click(at.x, at.y);
	await expect.poll(fieldState).toEqual(['2026-11-04', 5, 5]);
	// its calendar: a month in the theme's colors; a day picked is written and the cell closes
	await cell(0, 2).locator('.oi-table-date-pick').click();
	const calendar = page.locator('.oi-table-calendar');
	await expect(calendar.locator('[aria-pressed="true"]')).toHaveText('4');
	const [paper, popup] = await page.evaluate(() => [getComputedStyle(document.documentElement).getPropertyValue('--oi-color-background').trim(), getComputedStyle(document.querySelector('.oi-table-calendar')!).backgroundColor]);
	expect(popup).toBe(await page.evaluate((color) => { const probe = document.createElement('i'); probe.style.color = color; document.body.append(probe); const value = getComputedStyle(probe).color; probe.remove(); return value; }, paper));
	await calendar.locator('[data-day="2026-11-10"]').click();
	await expect(calendar).toHaveCount(0);
	await expect(cell(0, 2)).toHaveText('Nov 10, 2026');
	await expect(field).toHaveCount(0);
	// on the cell picked, a drag in its text selects in it; out of the cell, cells
	await pick(0, 0);
	at = await spot(0, 0, 0, 0.1);
	const to = await spot(0, 0, 6, 0.1);
	await page.mouse.move(at.x, at.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 4 });
	await page.mouse.up();
	await expect.poll(fieldState).toEqual(['apple pie', 0, 6]);
	await page.keyboard.press('Escape');
	// (still picked: a press on its text types, and a drag out of it picks cells)
	at = await spot(0, 0, 2);
	await page.mouse.move(at.x, at.y);
	await page.mouse.down();
	const next = (await cell(1, 1).boundingBox())!;
	await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2, { steps: 6 });
	await page.mouse.up();
	await expect(field).toHaveCount(0);
	await expect(table.locator('td.oi-table-selected')).toHaveCount(4);
	// a click outside the table: nothing in it stays picked
	await page.mouse.click(5, 450);
	await expect(table.locator('td.oi-table-selected')).toHaveCount(0);
	// Shift+Tab: the cell before, picked alone
	await page.keyboard.press('Escape');
	const beside = (await cell(1, 2).boundingBox())!;
	await page.mouse.click(beside.x + beside.width - 6, beside.y + beside.height / 2);
	await expect(field).toHaveCount(0);
	await page.keyboard.press('Shift+Tab');
	await expect(table.locator('td.oi-table-selected')).toHaveCount(1);
	await expect(cell(1, 1)).toHaveClass(/oi-table-active/);
	// Enter on the last row: a new row, typed in; Enter on it with nothing typed takes it out again
	await pick(1, 0);
	at = await spot(1, 0, 2);
	await page.mouse.click(at.x, at.y);
	await field.waitFor();
	await page.keyboard.press('End');
	await page.keyboard.type(' split');
	await page.keyboard.press('Enter');
	await expect(table.locator('tbody tr[data-row]')).toHaveCount(3);
	await expect(cell(2, 0).locator('[data-field="cell"]')).toHaveCount(1);
	await expect(cell(1, 0)).toHaveText('banana split');
	await page.keyboard.press('Enter');
	await expect(table.locator('tbody tr[data-row]')).toHaveCount(2);
	await expect(field).toHaveCount(0);
	noError(errorList);
});

test('a table: a paste goes to the top left of the cells picked; a Chem cell pastes in a sentence as {Chem: …}; the Filter chip typed in; Analyze floats', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table {Column: {Amount: {Unit: $}, Formula: {Type: Chem}}}:', '\tItem,Category,Amount,Formula', '\tGroceries,Food,54.20,H2O', '\tBus pass,Transport,30,', '\tCoffee,Food,4.50,', '\tBook,Other,18,'].join('\n'));
	await page.waitForTimeout(1200);
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	const cell = (row: number, column: number) => table.locator(`tbody tr[data-row="${row}"] td[data-column="${column}"]`);
	const beside = async (row: number, column: number) => {
		const box = (await cell(row, column).boundingBox())!;
		return { x: box.x + box.width - 4, y: box.y + box.height / 2 };
	};
	// two by two, picked from its bottom right up to its top left, copied; then pasted on two by two picked the same way
	let at = await beside(1, 1);
	await page.mouse.click(at.x, at.y);
	at = await beside(0, 0);
	await page.keyboard.down('Shift');
	await page.mouse.click(at.x, at.y);
	await page.keyboard.up('Shift');
	await page.keyboard.press('Control+c');
	at = await beside(3, 1);
	await page.mouse.click(at.x, at.y);
	at = await beside(2, 0);
	await page.keyboard.down('Shift');
	await page.mouse.click(at.x, at.y);
	await page.keyboard.up('Shift');
	await page.keyboard.press('Control+v');
	await expect(cell(2, 0)).toHaveText('Groceries');
	await expect(cell(3, 1)).toHaveText('Transport');
	await expect(cell(2, 2)).toHaveText('$4.50');
	// a Chem cell copied, pasted in a sentence: {Chem: H2O}, drawn
	at = await beside(0, 3);
	await page.mouse.click(at.x, at.y);
	await page.keyboard.press('Control+c');
	await page.evaluate(() => (document.querySelector('#viewContent')!.scrollTop = 0));
	await page.locator('#note > .oi-frame[data-oi-type="Text"]').first().click();
	await page.locator('[data-oi-editing] .oi-source').waitFor();
	await page.keyboard.press('Control+End');
	await page.keyboard.type(' Water is ');
	await page.keyboard.press('Control+v');
	await expect.poll(() => page.evaluate(() => document.querySelector<HTMLTextAreaElement>('[data-oi-editing] .oi-source')?.value ?? '')).toMatch(/Water is \{Chem: H2O\}$/);
	await page.keyboard.press('Escape');
	// the Filter chip: typed in where it is, said at once when it doesn't read
	await table.scrollIntoViewIfNeeded();
	// a header's first click picks its column, a second opens its menu
	await table.locator('th .oi-table-head').nth(2).click();
	await table.locator('th .oi-table-head').nth(2).click();
	await page.locator('.menu [role="menuitem"]', { hasText: 'Filter' }).click();
	const filter = table.locator('[data-field="filter"]');
	await expect(filter).toBeFocused();
	await filter.fill('Amount > (');
	await expect(table.locator('.oi-table-chip-problem')).not.toBeEmpty();
	await filter.fill('Amount > 20');
	await expect(table.locator('.oi-table-chip-problem')).toBeEmpty();
	await page.keyboard.press('Enter');
	await expect(table.locator('tbody tr[data-row]')).toHaveCount(2);
	// Analyze: a window over the page, moved by its head
	// a header's first click picks its column, a second opens its menu
	await table.locator('th .oi-table-head').nth(2).click();
	await table.locator('th .oi-table-head').nth(2).click();
	await page.locator('.menu [role="menuitem"]', { hasText: 'Analyze' }).click();
	const panel = page.locator('body > .oi-table-float');
	await expect(panel.locator('.oi-table-histogram-bar')).toHaveCount(3);
	const before = (await panel.boundingBox())!;
	const head = (await panel.locator('.oi-table-panel-head b').boundingBox())!;
	await page.mouse.move(head.x + 5, head.y + 5);
	await page.mouse.down();
	await page.mouse.move(head.x - 95, head.y - 35, { steps: 5 });
	await page.mouse.up();
	const after = (await panel.boundingBox())!;
	expect([Math.round(after.x - before.x), Math.round(after.y - before.y)]).toEqual([-100, -40]);
	await page.keyboard.press('Escape');
	await expect(panel).toHaveCount(0);
	noError(errorList);
});
